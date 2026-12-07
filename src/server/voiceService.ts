import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prepareTextForFrenchSpeech } from './frenchNumberToWords.js';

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
function splitIntoTtsChunks(text: string, maxLen = 1800): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  const sentences = text.split(/(?<=[.!?])\s+/);
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = '';
      }
      // Hard-split very long sentence on whitespace
      const words = sentence.split(/\s+/);
      let part = '';
      for (const word of words) {
        if ((part + ' ' + word).trim().length > maxLen) {
          if (part.trim()) chunks.push(part.trim());
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part.trim()) chunks.push(part.trim());
      continue;
    }

    if ((current + ' ' + sentence).trim().length > maxLen) {
      if (current.trim()) chunks.push(current.trim());
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks.length > 0 ? chunks : [text.slice(0, maxLen)];
}

async function fetchDeepgramTtsChunk(
  chunkText: string,
  model: AllowedTtsModel,
  apiKey: string
): Promise<Buffer> {
  const isFluxVoice = model.startsWith('flux-');
  const primaryUrl = isFluxVoice
    ? `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(model)}&encoding=mp3`
    : `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;

  const callEndpoint = async (url: string) =>
    fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({ text: chunkText }),
      signal: AbortSignal.timeout(30_000),
    });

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
}): Promise<{
  audioBuffer: Buffer;
  cacheStatus: 'HIT' | 'MISS';
  model: AllowedTtsModel;
  normalizedText: string;
}> {
  const model = resolveAllowedTtsModel(params.model);
  const normalizedText = prepareTextForFrenchSpeech(params.rawText);

  if (!normalizedText) {
    throw new Error('Le texte à synthétiser est vide après préparation.');
  }

  const cacheHash = crypto
    .createHash('sha256')
    .update(`${model}:${normalizedText}`)
    .digest('hex');

  const cached = getCachedAudio(cacheHash);
  if (cached) {
    return {
      audioBuffer: cached,
      cacheStatus: 'HIT',
      model,
      normalizedText,
    };
  }

  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'La synthèse vocale n’est pas encore configurée (variable serveur DEEPGRAM_API_KEY manquante).'
    );
    (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
    (err as Error & { statusCode?: number; code?: string }).code = 'VOICE_NOT_CONFIGURED';
    throw err;
  }

  const chunks = splitIntoTtsChunks(normalizedText, 1800);
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const buf = await fetchDeepgramTtsChunk(chunk, model, apiKey);
    buffers.push(buf);
  }

  const combined = buffers.length === 1 ? buffers[0] : Buffer.concat(buffers);
  saveCachedAudio(cacheHash, combined);

  return {
    audioBuffer: combined,
    cacheStatus: 'MISS',
    model,
    normalizedText,
  };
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
