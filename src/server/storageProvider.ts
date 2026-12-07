import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'node:stream';
import type { ByteRange } from './pdfRange.js';
import { db, UPLOADS_DIR, encryptApiKey, decryptApiKey, maskApiKey } from './db.js';

export interface StorageSettingsConfig {
  provider: 'CLOUDFLARE_R2' | 'LOCAL';
  accountId: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicDomain: string;
  isConfigured: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export function initStorageSettingsTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS storage_settings (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'CLOUDFLARE_R2',
      account_id TEXT,
      bucket_name TEXT NOT NULL DEFAULT 'galileo-academic-pdfs',
      access_key_id TEXT,
      secret_access_key_encrypted TEXT,
      public_domain TEXT,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  const existing = db.prepare('SELECT id FROM storage_settings WHERE id = ?').get('storage-default');
  if (!existing) {
    const now = new Date().toISOString();
    const envSecret = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
    db.prepare(
      `INSERT INTO storage_settings (
        id, provider, account_id, bucket_name, access_key_id, secret_access_key_encrypted, public_domain, updated_by, updated_at
      ) VALUES ('storage-default', 'CLOUDFLARE_R2', ?, ?, ?, ?, ?, 'Système (Initialisation)', ?)`
    ).run(
      process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || '',
      process.env.R2_BUCKET_NAME || 'galileo-academic-pdfs',
      process.env.R2_ACCESS_KEY_ID || '',
      envSecret ? encryptApiKey(envSecret) : '',
      process.env.R2_PUBLIC_URL || '',
      now
    );
  }
}

export function getStorageConfig(): StorageSettingsConfig {
  initStorageSettingsTable();
  const row = db
    .prepare('SELECT * FROM storage_settings WHERE id = ?')
    .get('storage-default') as
    | {
        provider: 'CLOUDFLARE_R2' | 'LOCAL';
        account_id: string | null;
        bucket_name: string | null;
        access_key_id: string | null;
        secret_access_key_encrypted: string | null;
        public_domain: string | null;
        updated_by: string | null;
        updated_at: string;
      }
    | undefined;

  const accountId =
    row?.account_id?.trim() ||
    process.env.R2_ACCOUNT_ID ||
    process.env.CLOUDFLARE_ACCOUNT_ID ||
    '';
  const bucketName =
    row?.bucket_name?.trim() || process.env.R2_BUCKET_NAME || 'galileo-academic-pdfs';
  const accessKeyId =
    row?.access_key_id?.trim() || process.env.R2_ACCESS_KEY_ID || '';
  const secretAccessKey =
    (row?.secret_access_key_encrypted ? decryptApiKey(row.secret_access_key_encrypted) : '') ||
    process.env.R2_SECRET_ACCESS_KEY ||
    '';
  const publicDomain =
    row?.public_domain?.trim() || process.env.R2_PUBLIC_URL || '';

  const isConfigured = Boolean(accountId && bucketName && accessKeyId && secretAccessKey);

  return {
    provider: row?.provider || 'CLOUDFLARE_R2',
    accountId,
    bucketName,
    accessKeyId,
    secretAccessKey,
    publicDomain,
    isConfigured,
    updatedBy: row?.updated_by || null,
    updatedAt: row?.updated_at || new Date().toISOString(),
  };
}

export function getMaskedStorageSettingsView() {
  const cfg = getStorageConfig();
  return {
    provider: cfg.provider,
    accountId: cfg.accountId,
    bucketName: cfg.bucketName,
    accessKeyId: cfg.accessKeyId,
    maskedSecretKey: cfg.secretAccessKey ? maskApiKey(cfg.secretAccessKey) : 'Non configurée (Repli local actif)',
    publicDomain: cfg.publicDomain,
    isConfigured: cfg.isConfigured,
    activeBackend: cfg.isConfigured && cfg.provider === 'CLOUDFLARE_R2' ? 'CLOUDFLARE_R2' : 'LOCAL_CACHE_FALLBACK',
    updatedBy: cfg.updatedBy,
    updatedAt: cfg.updatedAt,
  };
}

// AWS Signature V4 helper for Cloudflare R2 (region = 'auto', service = 's3')
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signR2Request(params: {
  method: 'PUT' | 'GET' | 'HEAD';
  accountId: string;
  bucketName: string;
  objectKey: string;
  accessKeyId: string;
  secretAccessKey: string;
  payload: Buffer;
  contentType?: string;
  range?: string;
}) {
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(params.bucketName)}/${encodeURIComponent(params.objectKey)}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const payloadHash = sha256Hex(params.payload);

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headers['content-type'] = params.contentType;
  }

  if (params.range) headers.range = params.range;

  const sortedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `https://${host}${canonicalUri}`,
    headers: {
      ...headers,
      Authorization: authorization,
    },
  };
}

/**
 * Saves a PDF file to Cloudflare R2 (when configured) and keeps a local mirror in UPLOADS_DIR.
 */
export async function savePdfToStorage(
  storageKey: string,
  buffer: Buffer
): Promise<{ storageProvider: 'CLOUDFLARE_R2' | 'LOCAL'; r2Uploaded: boolean }> {
  // Always write to local disk mirror so preview & offline dev work immediately
  const localPath = path.join(UPLOADS_DIR, storageKey);
  fs.writeFileSync(localPath, buffer);

  const cfg = getStorageConfig();
  if (cfg.provider === 'CLOUDFLARE_R2' && cfg.isConfigured) {
    try {
      const signed = signR2Request({
        method: 'PUT',
        accountId: cfg.accountId,
        bucketName: cfg.bucketName,
        objectKey: storageKey,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payload: buffer,
        contentType: 'application/pdf',
      });

      const res = await fetch(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: new Uint8Array(buffer),
        signal: AbortSignal.timeout(30000),
      });

      if (res.ok) {
        return { storageProvider: 'CLOUDFLARE_R2', r2Uploaded: true };
      }
    } catch {
      // Fallback to local mirror transparently if R2 network call fails
    }
  }

  return { storageProvider: 'LOCAL', r2Uploaded: false };
}

/**
 * Opens local or R2 PDF storage without buffering the entire object. R2 uses HEAD
 * to determine the authoritative byte size, and a signed Range GET for partial reads.
 */
export interface PdfStorageReader {
  size: number;
  stream(range: ByteRange | null): Promise<Readable>;
  close(): Promise<void>;
}

export async function openPdfStorage(storageKey: string): Promise<PdfStorageReader | null> {
  // Storage keys are generated by Galileo, never accepted directly from the URL.
  const localPath = path.resolve(UPLOADS_DIR, storageKey);
  if (!localPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) throw new Error('Clé de stockage invalide.');
  try {
    const file = await fs.promises.open(localPath, 'r');
    try {
      const stat = await file.stat();
      if (!stat.isFile()) throw new Error('Fichier PDF invalide.');
      return {
        size: stat.size,
        async stream(range) {
          return file.createReadStream(range ? { start: range.start, end: range.end } : {});
        },
        async close() { await file.close(); },
      };
    } catch (err) {
      await file.close();
      throw err;
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  const cfg = getStorageConfig();
  if (!cfg.isConfigured) return null;
  const sign = (method: 'GET' | 'HEAD', range?: string) => signR2Request({
    method, accountId: cfg.accountId, bucketName: cfg.bucketName, objectKey: storageKey,
    accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey,
    payload: Buffer.alloc(0), range,
  });
  const head = sign('HEAD');
  const meta = await fetch(head.url, {
    method: 'HEAD', headers: head.headers, signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  if (meta.status === 404) return null;
  const length = meta.headers.get('content-length');
  const size = length === null ? NaN : Number(length);
  if (!meta.ok || !Number.isSafeInteger(size) || size < 0) throw new Error('Métadonnées R2 indisponibles.');
  return {
    size,
    async stream(range) {
      const signed = sign('GET', range ? `bytes=${range.start}-${range.end}` : undefined);
      const res = await fetch(signed.url, {
        method: 'GET', headers: signed.headers, signal: AbortSignal.timeout(120000), redirect: 'error',
      });
      const expectedLength = range ? range.end - range.start + 1 : size;
      const validRange = !range || res.headers.get('content-range') === `bytes ${range.start}-${range.end}/${size}`;
      if (res.status !== (range ? 206 : 200) || !res.body || !validRange ||
          res.headers.get('content-length') !== String(expectedLength)) {
        // Never silently fetch a complete object in response to a small range.
        await res.body?.cancel();
        throw new Error('Réponse du stockage R2 incohérente.');
      }
      return Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
    },
    async close() {},
  };
}

/**
 * Tests the Cloudflare R2 connection from the Admin Center.
 */
export async function testCloudflareR2Connection(): Promise<{
  ok: boolean;
  provider: string;
  message: string;
  latencyMs: number;
}> {
  const start = Date.now();
  const cfg = getStorageConfig();
  if (!cfg.isConfigured) {
    return {
      ok: true,
      provider: 'LOCAL_CACHE_FALLBACK',
      message:
        'Identifiants Cloudflare R2 non renseignés : le stockage local de secours (./data/uploads) est actif et fonctionnel. Renseignez votre Account ID, Bucket et clés R2 pour activer la réplication Cloudflare R2.',
      latencyMs: Date.now() - start,
    };
  }

  try {
    const probeKey = '_galileo_r2_healthcheck.txt';
    const payload = Buffer.from(`GALILEO R2 Probe ${new Date().toISOString()}`, 'utf8');
    const signed = signR2Request({
      method: 'PUT',
      accountId: cfg.accountId,
      bucketName: cfg.bucketName,
      objectKey: probeKey,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      payload,
      contentType: 'text/plain',
    });

    const res = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(payload),
      signal: AbortSignal.timeout(15000),
    });

    const latencyMs = Date.now() - start;
    if (res.ok) {
      return {
        ok: true,
        provider: 'CLOUDFLARE_R2',
        message: `Connexion Cloudflare R2 validée sur le bucket "${cfg.bucketName}" (${latencyMs} ms).`,
        latencyMs,
      };
    }

    const errText = await res.text();
    return {
      ok: false,
      provider: 'CLOUDFLARE_R2',
      message: `Échec Cloudflare R2 (HTTP ${res.status}) : vérifiez le nom du bucket "${cfg.bucketName}" et vos clés R2. (${errText.slice(0, 120)})`,
      latencyMs,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      provider: 'CLOUDFLARE_R2',
      message:
        err instanceof Error
          ? `Erreur réseau Cloudflare R2 : ${err.message}`
          : 'Impossible de joindre le point de terminaison Cloudflare R2.',
      latencyMs: Date.now() - start,
    };
  }
}
