// Offline PDF storage is separate from the service worker's public app-shell cache.
// The exact last server-validated token is bound to the account by a SHA-256 fingerprint.
export const AUTH_TOKEN_STORAGE_KEY = 'galileo_auth_token';
const SESSION_KEY = 'galileo_offline_session_v1';
const DATABASE = 'galileo_offline_pdfs_v1';
const STORE = 'documents';
export const OFFLINE_CHANGED = 'galileo-offline-changed';
export const OFFLINE_LIMIT = 100 * 1024 * 1024;
const SINGLE_FILE_LIMIT = 25 * 1024 * 1024;

interface OfflineSession { owner: string; fingerprint: string; expiryMs: number }
export interface OfflineDocument {
  id: string;
  title: string;
  fileId: string;
  owner: string;
  fingerprint: string;
  size: number;
  savedAt: number;
  pdf: Blob;
}
type OfflineMetadata = Omit<OfflineDocument, 'pdf'>;

const announce = () => window.dispatchEvent(new Event(OFFLINE_CHANGED));
const currentToken = () => localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);

function tokenPayload(token: string): { sub: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(base)) as {sub?: unknown; exp?: unknown};
    return typeof decoded.sub === 'string' && typeof decoded.exp === 'number'
      ? { sub: decoded.sub, exp: decoded.exp } : null;
  } catch { return null; }
}

async function fingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

let pendingPurge: Promise<void> = Promise.resolve();

/** Revoke UI access synchronously before asynchronous disk cleanup, even in a different tab. */
export function purgeOfflineDocuments(): void {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* unavailable */ }
  try { announce(); } catch { /* server runtime */ }
  pendingPurge = pendingPurge.catch(() => {}).then(async () => {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const finished = done(tx);
      tx.objectStore(STORE).clear();
      await finished;
    } finally { db.close(); }
  }).catch(() => {
    // Revocation of the session marker above remains effective if disk is inaccessible.
  });
}

export async function rememberOfflineSession(owner: string, token: string | null): Promise<void> {
  if (!token) return;
  try {
    const payload = tokenPayload(token);
    if (!payload || payload.sub !== owner || payload.exp * 1000 <= Date.now()) return;
    const key = await fingerprint(token);
    if (currentToken() !== token) return;
    const old = readMarker();
    if (old && (old.owner !== owner || old.fingerprint !== key)) purgeOfflineDocuments();
    await pendingPurge;
    if (currentToken() !== token) return;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ owner, fingerprint: key, expiryMs: payload.exp * 1000 }));
    announce();
  } catch { /* unsupported/insecure browser: offline remains disabled */ }
}

function readMarker(): OfflineSession | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as OfflineSession | null; }
  catch { return null; }
}

async function session(): Promise<OfflineSession | null> {
  try {
    const token = currentToken();
    const marker = readMarker();
    if (!token || !marker || marker.expiryMs <= Date.now()) return null;
    const payload = tokenPayload(token);
    if (!payload || payload.sub !== marker.owner || payload.exp * 1000 !== marker.expiryMs) return null;
    const key = await fingerprint(token);
    if (key !== marker.fingerprint || currentToken() !== token ||
        readMarker()?.fingerprint !== key || marker.expiryMs <= Date.now()) return null;
    return marker;
  } catch { return null; }
}

export async function offlineSessionAvailable(): Promise<boolean> { return Boolean(await session()); }

function stillValid(marker: OfflineSession, token: string | null): boolean {
  const live = readMarker();
  return Boolean(token && currentToken() === token && live && live.owner === marker.owner &&
    live.fingerprint === marker.fingerprint && live.expiryMs > Date.now());
}

export async function listOfflineDocuments(): Promise<OfflineMetadata[]> {
  const marker = await session();
  if (!marker) return [];
  const token = currentToken();
  await pendingPurge;
  const db = await openDb();
  try {
    const docs = await requestResult<OfflineDocument[]>(db.transaction(STORE, 'readonly').objectStore(STORE).getAll());
    if (!stillValid(marker, token)) return [];
    return docs.filter(doc => doc.owner === marker.owner && doc.fingerprint === marker.fingerprint)
      .map(({pdf: _pdf, ...metadata}) => metadata).sort((a,b) => b.savedAt - a.savedAt);
  } finally { db.close(); }
}

export async function openOfflineDocument(id: string): Promise<Blob | null> {
  const marker = await session();
  if (!marker) return null;
  const token = currentToken();
  await pendingPurge;
  const db = await openDb();
  try {
    const doc = await requestResult<OfflineDocument | undefined>(db.transaction(STORE).objectStore(STORE).get(id));
    return stillValid(marker, token) && doc?.owner === marker.owner && doc.fingerprint === marker.fingerprint ? doc.pdf : null;
  } finally { db.close(); }
}

export async function removeOfflineDocument(id: string): Promise<void> {
  const marker = await session();
  if (!marker) return;
  const token = currentToken();
  await pendingPurge;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const finished = done(tx);
    if (!stillValid(marker, token)) { await finished; return; }
    const store = tx.objectStore(STORE);
    const doc = await requestResult<OfflineDocument | undefined>(store.get(id));
    if (stillValid(marker, token) && doc?.owner === marker.owner && doc.fingerprint === marker.fingerprint) store.delete(id);
    await finished;
    announce();
  } finally { db.close(); }
}

export async function saveOfflineDocument(input: {id: string; title: string; fileId: string}): Promise<number> {
  const marker = await session();
  const token = currentToken();
  if (!marker || !token) throw new Error('Connectez-vous en ligne avant de préparer une lecture hors ligne.');
  // Fetch with Authorization header (never put the credential into an offline URL/cache key).
  const res = await fetch(`/api/v1/publications/${encodeURIComponent(input.id)}/file`, {
    headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error',
  });
  if (res.status !== 200 || !res.headers.get('Content-Type')?.startsWith('application/pdf') || !res.body) {
    throw new Error('PDF non disponible ou non autorisé.');
  }
  const headerLength = res.headers.get('Content-Length');
  const expected = headerLength === null ? NaN : Number(headerLength);
  if (!Number.isSafeInteger(expected) || expected <= 0 || expected > SINGLE_FILE_LIMIT) {
    await res.body.cancel();
    throw new Error('Le PDF dépasse la limite hors ligne (25 Mio) ou sa taille est inconnue.');
  }
  // Stream the response and refuse an unexpectedly larger object, rather than trusting
  // only a remote header. The total local library ceiling is checked in one write transaction.
  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > expected || !stillValid(marker, token)) throw new Error('Téléchargement interrompu ou session modifiée.');
      chunks.push(new Uint8Array(item.value));
    }
  } catch (e) { await reader.cancel().catch(() => {}); throw e; }
  finally { reader.releaseLock(); }
  if (size !== expected || !stillValid(marker, token)) throw new Error('Téléchargement incomplet ou session modifiée.');
  const pdf = new Blob(chunks, { type: 'application/pdf' });
  await pendingPurge;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const finished = done(tx);
    const store = tx.objectStore(STORE);
    const all = await requestResult<OfflineDocument[]>(store.getAll());
    if (!stillValid(marker, token)) { await finished; throw new Error('Session modifiée.'); }
    const used = all.filter(d => d.id !== input.id && d.owner === marker.owner && d.fingerprint === marker.fingerprint)
      .reduce((total, d) => total + d.size, 0);
    if (used + size > OFFLINE_LIMIT) { await finished; throw new Error('Stockage hors ligne plein (100 Mio). Supprimez un PDF.'); }
    store.put({...input, owner: marker.owner, fingerprint: marker.fingerprint, size, savedAt: Date.now(), pdf } satisfies OfflineDocument);
    await finished;
    if (!stillValid(marker, token)) throw new Error('Session modifiée.');
    announce();
    return size;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new Error('Espace de stockage du navigateur insuffisant.');
    throw e;
  } finally { db.close(); }
}
