import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prepareTextForFrenchSpeech } from './frenchNumberToWords.js';
import {
  VOICE_DAILY_LIMIT, VoicePlan, getVoiceUsage, reserveVoiceCharacters, refundUnsentVoiceCharacters,
} from './dailyUsage.js';

export type AllowedTtsModel = 'aura-2-agathe-fr' | 'flux-camille-fr';

const ALLOWED_TTS_MODELS = new Set<AllowedTtsModel>([
  'aura-2-agathe-fr',
  'flux-camille-fr',
]);

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const VOICE_CACHE_DIR = path.resolve(DATA_DIR, 'voice-cache');

if (!fs.existsSync(VOICE_CACHE_DIR)) {
  fs.mkdirSync(VOICE_CACHE_DIR, { recursive: true });
}

// Fast in-memory LRU cache layered over persistent disk cache
const MEMORY_CACHE_LIMIT = 60;
const memoryAudioCache = new Map<string, Buffer>();

// Lightweight sliding-window rate limiter per client IP
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 40;
const rateBuckets = new Map<string, number[]>();

export function checkVoiceRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateBuckets.get(clientKey) || []).filter((t) => t > windowStart);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateBuckets.set(clientKey, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(clientKey, timestamps);
  return true;
}

export function resolveAllowedTtsModel(requestedModel?: unknown): AllowedTtsModel {
  if (typeof requestedModel === 'string' && ALLOWED_TTS_MODELS.has(requestedModel as AllowedTtsModel)) {
    return requestedModel as AllowedTtsModel;
  }
  return 'aura-2-agathe-fr';
}

function getSafeCachePath(cacheHash: string): string {
  // cacheHash is strictly SHA-256 hex ([a-f0-9]{64})
  if (!/^[a-f0-9]{64}$/.test(cacheHash)) {
    throw new Error('Invalid cache key');
  }
  const resolved = path.resolve(VOICE_CACHE_DIR, `${cacheHash}.mp3`);
  if (!resolved.startsWith(VOICE_CACHE_DIR + path.sep)) {
    throw new Error('Cache path escapes cache directory');
  }
  return resolved;
}

function getCachedAudio(cacheHash: string): Buffer | null {
  const memHit = memoryAudioCache.get(cacheHash);
  if (memHit) {
    // Refresh LRU order
    memoryAudioCache.delete(cacheHash);
    memoryAudioCache.set(cacheHash, memHit);
    return memHit;
  }

  const diskPath = getSafeCachePath(cacheHash);
  if (fs.existsSync(diskPath)) {
    try {
      const buf = fs.readFileSync(diskPath);
      if (buf.length > 0) {
        setMemoryCache(cacheHash, buf);
        return buf;
      }
    } catch {
      // Ignore corrupt cache read and regenerate
    }
  }
  return null;
}

function setMemoryCache(cacheHash: string, buffer: Buffer): void {
  if (memoryAudioCache.size >= MEMORY_CACHE_LIMIT) {
    const oldestKey = memoryAudioCache.keys().next().value;
    if (oldestKey) memoryAudioCache.delete(oldestKey);
  }
  memoryAudioCache.set(cacheHash, buffer);
}

function saveCachedAudio(cacheHash: string, buffer: Buffer): void {
  setMemoryCache(cacheHash, buffer);
  try {
    const diskPath = getSafeCachePath(cacheHash);
    fs.writeFileSync(diskPath, buffer);
  } catch {
    // Non-fatal: in-memory cache still holds the audio
  }
}

/**
 * Splits long text cleanly along sentence boundaries so each Deepgram TTS call stays under 1800 chars.
 */
export function splitIntoTtsChunks(text: string, maxLen = 1800): string[] {
  // Cut at sentence or word boundaries when possible; an unbroken token is
  // still bounded. Keep Unicode code points intact.
  const rest = Array.from(text);
  const chunks: string[] = [];
  let offset = 0;
  while (offset < rest.length) {
    let end = Math.min(rest.length, offset + maxLen);
    if (end < rest.length) {
      let sentenceCut = -1;
      let wordCut = -1;
      for (let i = end - 1; i > offset; i--) {
        if (/\s/.test(rest[i])) {
          if (wordCut < 0) wordCut = i;
          if (/[.!?]/.test(rest[i - 1])) {
            sentenceCut = i;
            break;
          }
        }
      }
      // Avoid pathological tiny chunks when hard splitting a long word.
      if (sentenceCut > offset + maxLen / 4) end = sentenceCut;
      else if (wordCut > offset + maxLen / 4) end = wordCut;
    }
    const chunk = rest.slice(offset, end).join('').trim();
    if (chunk) chunks.push(chunk);
    offset = end;
  }
  return chunks;
}

function voiceError(code: string, statusCode: number, message: string) {
  return Object.assign(new Error(message), { code, statusCode });
}

const inFlight = new Map<string, Promise<Buffer>>();
const activeByUser = new Map<string, number>();
const MAX_ACTIVE_GLOBAL = 12;
const MAX_ACTIVE_PER_USER = 2;

async function fetchDeepgramTtsChunk(
  chunkText: string,
  model: AllowedTtsModel,
  apiKey: string,
  beforeAttempt: () => void
): Promise<Buffer> {
  const isFluxVoice = model.startsWith('flux-');
  const primaryUrl = isFluxVoice
    ? `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(model)}&encoding=mp3`
    : `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;

  const callEndpoint = async (url: string) => {
    beforeAttempt();
    return fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({ text: chunkText }),
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    });
  };

  let response = await callEndpoint(primaryUrl);

  // If a Flux TTS model is served on v1/speak on an older Deepgram endpoint or vice-versa, try fallback once
  if (!response.ok && isFluxVoice && (response.status === 404 || response.status === 400)) {
    const fallbackUrl = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;
    const fallbackResp = await callEndpoint(fallbackUrl);
    if (fallbackResp.ok) {
      response = fallbackResp;
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Deepgram TTS (${model}) a renvoyé le statut ${response.status}${errText ? ` : ${errText.slice(0, 180)}` : ''}`
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function synthesizeFrenchSpeech(params: {
  rawText: string;
  model?: unknown;
  userId: string;
  planCode: VoicePlan;
}): Promise<{
  audioBuffer: Buffer;
  cacheStatus: 'HIT' | 'MISS';
  model: AllowedTtsModel;
  normalizedText: string;
}> {
  const model = resolveAllowedTtsModel(params.model);
  const normalizedText = prepareTextForFrenchSpeech(params.rawText);
  if (!normalizedText) {
    throw voiceError('VOICE_EMPTY_TEXT', 400, 'Le texte à synthétiser est vide après préparation.');
  }

  // Account-scoped cache prevents inference about other accounts' audio.
  const cacheHash = crypto.createHash('sha256')
    .update(JSON.stringify([params.userId, model, normalizedText])).digest('hex');
  const cached = getCachedAudio(cacheHash);
  if (cached) return { audioBuffer: cached, cacheStatus: 'HIT', model, normalizedText };
  const pending = inFlight.get(cacheHash);
  if (pending) return { audioBuffer: await pending, cacheStatus: 'HIT', model, normalizedText };

  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
  if (!apiKey) {
    throw voiceError('VOICE_NOT_CONFIGURED', 503,
      'La synthèse vocale n’est pas encore configurée (variable serveur DEEPGRAM_API_KEY manquante).');
  }
  const active = activeByUser.get(params.userId) || 0;
  if (active >= MAX_ACTIVE_PER_USER || inFlight.size >= MAX_ACTIVE_GLOBAL) {
    throw voiceError('VOICE_BUSY', 429, 'Trop de lectures audio simultanées. Réessayez dans quelques instants.');
  }
  const day = new Date().toISOString().slice(0, 10);
  const limit = VOICE_DAILY_LIMIT[params.planCode];
  const quotaError = () => voiceError('VOICE_DAILY_QUOTA_EXCEEDED', 429,
    `Quota vocal quotidien de ${limit.toLocaleString('fr-FR')} caractères atteint ou insuffisant (${getVoiceUsage(params.userId, day).toLocaleString('fr-FR')} utilisés ou réservés). Réinitialisation à minuit UTC.`);
  const chunks = splitIntoTtsChunks(normalizedText);
  const count = chunks.reduce((sum, chunk) => sum + Array.from(chunk).length, 0);
  if (!reserveVoiceCharacters(params.userId, day, count, limit)) throw quotaError();

  activeByUser.set(params.userId, active + 1);
  // The reservation covers one attempt per chunk. Refund only chunks never
  // attempted, conservatively counting ambiguous provider failures as consumed.
  let unsent = count;
  const generation = (async () => {
    try {
      const buffers: Buffer[] = [];
      for (const chunk of chunks) {
        let firstAttempt = true;
        const chars = Array.from(chunk).length;
        const buffer = await fetchDeepgramTtsChunk(chunk, model, apiKey, () => {
          if (firstAttempt) {
            firstAttempt = false;
            unsent -= chars;
          } else if (!reserveVoiceCharacters(params.userId, day, chars, limit)) {
            throw quotaError();
          }
        });
        if (!buffer.length) throw voiceError('VOICE_EMPTY_AUDIO', 502, 'La synthèse vocale a renvoyé un fichier vide.');
        buffers.push(buffer);
      }
      const combined = buffers.length === 1 ? buffers[0] : Buffer.concat(buffers);
      saveCachedAudio(cacheHash, combined);
      return combined;
    } finally {
      refundUnsentVoiceCharacters(params.userId, day, unsent);
    }
  })();
  inFlight.set(cacheHash, generation);
  try {
    return { audioBuffer: await generation, cacheStatus: 'MISS', model, normalizedText };
  } finally {
    inFlight.delete(cacheHash);
    const remaining = (activeByUser.get(params.userId) || 1) - 1;
    if (remaining > 0) activeByUser.set(params.userId, remaining);
    else activeByUser.delete(params.userId);
  }
}

export async function createDeepgramTemporaryToken(): Promise<{
  accessToken: string;
  expiresIn: number;
  wsUrl: string;
  model: string;
  language: string;
}> {
  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'La dictée vocale n’est pas encore configurée (variable serveur DEEPGRAM_API_KEY manquante).'
    );
    (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
    (err as Error & { statusCode?: number; code?: string }).code = 'VOICE_NOT_CONFIGURED';
    throw err;
  }

  const response = await fetch('https://api.deepgram.com/v1/auth/grant', {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ttl_seconds: 60 }),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Impossible de générer un jeton vocal temporaire Deepgram (${response.status})${errText ? ` : ${errText.slice(0, 160)}` : ''}`
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error('Réponse Deepgram incomplète : jeton temporaire absent.');
  }

  return {
    accessToken: data.access_token,
    expiresIn: typeof data.expires_in === 'number' ? data.expires_in : 60,
    wsUrl:
      'wss://api.deepgram.com/v2/listen?model=flux-general-multi&encoding=linear16&sample_rate=16000&language_hint=fr',
    model: 'flux-general-multi',
    language: 'fr',
  };
}
