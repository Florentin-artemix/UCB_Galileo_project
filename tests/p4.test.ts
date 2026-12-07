import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-p4-test-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'P4-isolated-fixture-secret';
process.env.AI_ENCRYPTION_KEY = 'P4-isolated-fixture-encryption';
process.env.DEEPGRAM_API_KEY = 'fake-test-only';
process.env.OPENAI_API_KEY = 'fake-test-only';
const { db, initDatabase } = await import('../src/server/db.js');
const { createAuthToken, loadUserById } = await import('../src/server/auth.js');
const {
  reserveAiMessage, getAiMessagesUsedToday, reserveVoiceCharacters, getVoiceUsage, VOICE_DAILY_LIMIT,
} = await import('../src/server/dailyUsage.js');
const { synthesizeFrenchSpeech, splitIntoTtsChunks } = await import('../src/server/voiceService.js');
initDatabase();

const day = new Date().toISOString().slice(0, 10);
const alice = 'user-aline';
const premium = 'user-jb';
const realFetch = globalThis.fetch;
let sent: string[] = [];
function mockDeepgram(handler: (text: string, index: number) => Response | Promise<Response>) {
  sent = [];
  globalThis.fetch = (async (url: URL | Request | string, init?: RequestInit) => {
    assert.match(String(url), /^https:\/\/api\.deepgram\.com\/v[12]\/speak\?/);
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Token fake-test-only');
    const body = JSON.parse(String(init?.body)) as { text: string };
    sent.push(body.text);
    return handler(body.text, sent.length);
  }) as typeof fetch;
}
const audio = () => new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': 'audio/mpeg' } });
const synthesize = (rawText: string, userId = alice, planCode: 'STANDARD' | 'PREMIUM' = 'STANDARD') =>
  synthesizeFrenchSpeech({ rawText, userId, planCode });

test('migration idempotente et quota IA durable malgré suppression', () => {
  // Simulate a user message from a legacy database, created today.
  db.prepare("UPDATE messages SET created_at=? WHERE id='msg-demo-1'").run(day + 'T00:00:01.000Z');
  initDatabase();
  const before = getAiMessagesUsedToday(alice);
  assert.equal(before, 1);
  assert.ok(reserveAiMessage(alice, before + 1));
  assert.equal(reserveAiMessage(alice, before + 1), false);
  db.prepare("DELETE FROM conversations WHERE id='conv-demo-1'").run();
  initDatabase();
  assert.equal(getAiMessagesUsedToday(alice), before + 1);
  assert.equal(loadUserById(alice)?.aiMessagesUsedToday, before + 1);
  assert.equal(getAiMessagesUsedToday(alice, '1900-01-01'), 0);
});

test('normalisation réellement envoyée, taille exacte, cache et isolation utilisateur', async () => {
  mockDeepgram(audio);
  const before = getVoiceUsage(alice);
  const a = await synthesize('Le nombre 123');
  assert.match(sent[0], /cent vingt-trois/);
  assert.equal(getVoiceUsage(alice), before + Array.from(sent[0]).length);
  assert.equal(a.audioBuffer.length, 4);
  assert.equal(a.cacheStatus, 'MISS');
  const hit = await synthesize('Le nombre 123');
  assert.equal(hit.cacheStatus, 'HIT');
  assert.equal(sent.length, 1);
  const different = await synthesize('Le nombre 123', premium, 'PREMIUM');
  assert.equal(different.cacheStatus, 'MISS');
  assert.equal(sent.length, 2);
});

test('plafonds de plan et réservation atomique sans dépassement', async () => {
  assert.deepEqual(VOICE_DAILY_LIMIT, { STANDARD: 20000, PREMIUM: 200000 });
  db.prepare('DELETE FROM voice_usage').run();
  assert.equal(reserveVoiceCharacters(alice, day, 19999, 20000), true);
  assert.equal(reserveVoiceCharacters(alice, day, 2, 20000), false);
  assert.equal(getVoiceUsage(alice), 19999);
  // A cache hit remains free even at a nearly exhausted quota.
  assert.equal((await synthesize('Le nombre 123')).cacheStatus, 'HIT');
  await assert.rejects(synthesize('Dernière lecture de quota'), { code: 'VOICE_DAILY_QUOTA_EXCEEDED' });
  assert.equal(reserveVoiceCharacters(premium, day, 199999, 200000), true);
  assert.equal(reserveVoiceCharacters(premium, day, 1, 200000), true);
  assert.equal(reserveVoiceCharacters(premium, day, 1, 200000), false);
  db.prepare('DELETE FROM voice_usage').run();
});

test('segmentation borne les mots longs et compte seulement les tentatives réellement envoyées en cas d’échec', async () => {
  assert.ok(splitIntoTtsChunks('x'.repeat(4100)).every((chunk) => Array.from(chunk).length <= 1800));
  mockDeepgram((_text, index) => index === 2 ? new Response('fixture error', { status: 502 }) : audio());
  await assert.rejects(synthesize('lettre '.repeat(900)));
  assert.equal(sent.length, 2);
  assert.equal(getVoiceUsage(alice), sent.reduce((sum, text) => sum + Array.from(text).length, 0));
  db.prepare('DELETE FROM voice_usage').run();
});

test('concurrence: déduplication de la même génération et limite de 2 travaux par compte', async () => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  mockDeepgram(async () => { await hold; return audio(); });
  const a = synthesize('Première requête simultanée.');
  const same = synthesize('Première requête simultanée.');
  const b = synthesize('Deuxième requête simultanée.');
  try {
    await assert.rejects(synthesize('Troisième requête simultanée.'), { code: 'VOICE_BUSY' });
    assert.equal(sent.length, 2);
    assert.equal(getVoiceUsage(alice), sent.reduce((sum, text) => sum + Array.from(text).length, 0));
  } finally {
    release();
    const results = await Promise.all([a, same, b]);
    assert.deepEqual(results.map((r) => r.cacheStatus), ['MISS', 'HIT', 'MISS']);
  }
  db.prepare('DELETE FROM voice_usage').run();
});

test('repli Flux compte chaque tentative, quoique la première route ait échoué', async () => {
  mockDeepgram((_text, index) => index === 1 ? new Response('not supported', { status: 404 }) : audio());
  await synthesizeFrenchSpeech({ rawText: 'Voix Flux en simulation.', model: 'flux-camille-fr', userId: alice, planCode: 'STANDARD' });
  assert.equal(sent.length, 2);
  assert.equal(getVoiceUsage(alice), sent.reduce((sum, text) => sum + Array.from(text).length, 0));
});

test('routes réelles, authentification et réponse audio/token simulées (aucun appel Internet)', async () => {
  const reservation = net.createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const address = reservation.address() as net.AddressInfo;
  await new Promise<void>((resolve) => reservation.close(() => resolve()));
  const mockPath = path.join(dir, 'voice-mock.mjs');
  fs.writeFileSync(mockPath, `
globalThis.fetch = async (url, init) => {
  if (/^https:\\/\\/api\\.deepgram\\.com\\/v[12]\\/speak\\?/.test(String(url))) {
    return new Response(new Uint8Array([1, 2, 3, 4, 5]));
  }
  if (String(url) === 'https://api.deepgram.com/v1/auth/grant') {
    return Response.json({ access_token: 'mock-grant', expires_in: 60 });
  }
  if (String(url) === 'https://api.openai.com/v1/responses') {
    return Response.json({ status:'completed', model:'gpt-6-luna', output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({replyText:'Réponse fictive.',selectedSourceIndices:[],recommendedPublicationIds:[]})}]}] });
  }
  throw new Error('External network disabled during P4 test: '+String(url));
};`);
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', mockPath, 'server.ts'], {
    cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'development', PORT: String(address.port), DEMO_MODE: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (buf) => { logs += String(buf); });
  child.stderr.on('data', (buf) => { logs += String(buf); });
  const base = 'http://127.0.0.1:' + address.port;
  const request = (route: string, userId?: string, body?: unknown, method = 'POST') =>
    realFetch(base + route, { method, headers: { ...(userId ? { Authorization: 'Bearer ' + createAuthToken(userId) } : {}), 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    for (let i = 0; i < 100 && !logs.includes('GALILEO Full-Stack Server running'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.match(logs, /GALILEO Full-Stack Server running/, logs);
    assert.equal((await request('/api/v1/voice/speak', undefined, { text: 'bonjour' })).status, 401);
    assert.equal((await request('/api/v1/voice/token')).status, 401);
    db.prepare("UPDATE users SET status='PENDING' WHERE id=?").run(premium);
    try {
      assert.equal((await request('/api/v1/voice/speak', premium, { text: 'bonjour' })).status, 403);
      assert.equal((await request('/api/v1/voice/token', premium)).status, 403);
    } finally { db.prepare("UPDATE users SET status='ACTIVE' WHERE id=?").run(premium); }
    const voice = await request('/api/v1/voice/speak', alice, { text: 'Phrase audio HTTP fictive.' });
    assert.equal(voice.status, 200);
    assert.equal(voice.headers.get('content-length'), '5');
    assert.equal(voice.headers.get('x-voice-bytes'), '5');
    assert.equal((await voice.arrayBuffer()).byteLength, 5);
    const grant = await request('/api/v1/voice/token', alice);
    assert.equal(grant.status, 200);
    assert.equal((await grant.json()).accessToken, 'mock-grant');
    // End-to-end proof: exhausting quota and deleting chat does not restore it.
    const used = getAiMessagesUsedToday(alice);
    db.prepare('UPDATE subscriptions SET daily_ai_messages=? WHERE user_id=?').run(used + 1, alice);
    const create = await request('/api/v1/conversations', alice, { title: 'Test P4' });
    assert.equal(create.status, 201);
    const { conversation } = await create.json();
    const post = await request('/api/v1/conversations/' + conversation.id + '/messages', alice, { content: 'Question de quota simulée.' });
    assert.equal(post.status, 201, await post.clone().text());
    assert.equal(getAiMessagesUsedToday(alice), used + 1);
    assert.equal((await request('/api/v1/conversations/' + conversation.id, alice, undefined, 'DELETE')).status, 200);
    const next = await request('/api/v1/conversations', alice, { title: 'Nouvelle P4' });
    assert.equal(next.status, 201);
    const nextConv = (await next.json()).conversation;
    const blocked = await request('/api/v1/conversations/' + nextConv.id + '/messages', alice, { content: 'Tentative après suppression.' });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'DAILY_QUOTA_EXCEEDED');
  } finally {
    child.kill();
    await once(child, 'exit').catch(() => {});
  }
});


test('repli vocal local : voix française locale uniquement et poids exact', async () => {
  const { startOfflineFrenchSpeech, stopOfflineFrenchSpeech, formatAudioSize } = await import('../src/services/voiceClient.js');
  assert.equal(formatAudioSize(5), '5 octets');
  let voices = [{ lang: 'fr-FR', localService: false }];
  let spoken: any = null;
  let stopped = false;
  const g = globalThis as any;
  const oldWindow = g.window;
  const oldUtterance = g.SpeechSynthesisUtterance;
  g.window = { speechSynthesis: { getVoices: () => voices, speak: (v: any) => { spoken = v; }, cancel: () => { stopped = true; } } };
  g.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
  try {
    assert.equal(startOfflineFrenchSpeech('Texte fictif', () => {}, () => {}), null);
    assert.equal(spoken, null);
    voices = [{ lang: 'fr-FR', localService: true }];
    const utterance = startOfflineFrenchSpeech('Texte fictif', () => {}, () => {});
    assert.ok(utterance);
    assert.equal(utterance.voice?.localService, true);
    assert.equal(utterance.lang, 'fr-FR');
    stopOfflineFrenchSpeech(utterance);
    assert.equal(stopped, true);
  } finally {
    if (oldWindow === undefined) delete g.window; else g.window = oldWindow;
    if (oldUtterance === undefined) delete g.SpeechSynthesisUtterance; else g.SpeechSynthesisUtterance = oldUtterance;
  }
});

test('annulation du microphone pendant les promesses en attente', async () => {
  const { FluxSpeechRecognizer } = await import('../src/services/voiceClient.js');
  const { api } = await import('../src/services/api.js');
  const g = globalThis as any;
  const oldNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  const oldSocket = g.WebSocket, oldToken = api.voiceToken;
  let resolveMic!: (s: any) => void, resolveToken!: (s: any) => void;
  let stopped = 0, tokenCalls = 0, socketCalls = 0;
  const stream = { getTracks: () => [{ stop: () => stopped++ }] };
  Object.defineProperty(g, 'navigator', {configurable:true, value:{onLine:true,mediaDevices:{getUserMedia: () => new Promise(resolve => {resolveMic=resolve;})}}});
  g.WebSocket = class { constructor(){socketCalls++;} };
  api.voiceToken = (() => { tokenCalls++; return new Promise(resolve => {resolveToken=resolve;}); }) as typeof api.voiceToken;
  try {
    const r = new FluxSpeechRecognizer({onEndOfTurn:()=>{throw new Error('annulation ignorée');}});
    const start1 = r.start(); r.stop(false); resolveMic(stream); await start1;
    assert.equal(stopped,1); assert.equal(tokenCalls,0); assert.equal(socketCalls,0);
    const start2 = r.start(); resolveMic(stream); await Promise.resolve();
    assert.equal(tokenCalls,1); r.stop(false); assert.equal(stopped,2);
    resolveToken({accessToken:'fictif',wsUrl:'wss://example.invalid'}); await start2;
    assert.equal(socketCalls,0); assert.equal(r.isActive,false);
  } finally {
    if(oldNavigator) Object.defineProperty(g,'navigator',oldNavigator); else delete g.navigator;
    g.WebSocket=oldSocket; api.voiceToken=oldToken;
  }
});

test.after(() => {
  globalThis.fetch = realFetch;
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
