import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parsePdfByteRange} from '../src/server/pdfRange';
import {Readable} from 'node:stream';

const dir = mkdtempSync(path.join(os.tmpdir(), 'galileo-p6-test-'));
process.env.DATA_DIR = dir;
const {db, UPLOADS_DIR, encryptApiKey} = await import('../src/server/db');
const {initStorageSettingsTable, openPdfStorage} = await import('../src/server/storageProvider');
initStorageSettingsTable();
const actualFetch = globalThis.fetch;
async function body(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await(const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

test('Range: fermé, ouvert, suffixe, bornage et rejet', () => {
  assert.deepEqual(parsePdfByteRange('bytes=0-9',100), {start:0,end:9});
  assert.deepEqual(parsePdfByteRange('bytes=97-',100), {start:97,end:99});
  assert.deepEqual(parsePdfByteRange('bytes=-12',100), {start:88,end:99});
  assert.deepEqual(parsePdfByteRange('bytes=95-500',100), {start:95,end:99});
  assert.deepEqual(parsePdfByteRange('bytes=-500',100), {start:0,end:99});
  assert.equal(parsePdfByteRange(undefined,100),null);
  for (const value of ['bytes=1-0','bytes=100-','items=0-1','bytes=-0','bytes=0-1,2-3','bytes=-','bytes=9007199254740992-']) {
    assert.throws(() => parsePdfByteRange(value,100), RangeError);
  }
  assert.throws(() => parsePdfByteRange('bytes=0-',0), RangeError);
});
test('local: stream réduit et taille effective (pas de lecture intégrale)', async () => {
  const data = Buffer.from('ABCDEFGHIJ');
  writeFileSync(path.join(UPLOADS_DIR,'fixture.pdf'),data);
  const reader = await openPdfStorage('fixture.pdf'); assert.ok(reader);
  assert.equal(reader.size, data.length);
  assert.deepEqual(await body(await reader.stream({start:2,end:6})), data.subarray(2,7));
  await reader.close();
  await assert.rejects(openPdfStorage('../fixture.pdf'));
});
test('R2 simulé: HEAD + GET signé Range; refuse réponse intégrale', async () => {
  db.prepare("UPDATE storage_settings SET account_id='fake-account', bucket_name='fake-bucket', access_key_id='fake-key', secret_access_key_encrypted=? WHERE id='storage-default'").run(encryptApiKey('fake-test-only'));
  const calls: string[] = [];
  let ignoreRange = false;
  globalThis.fetch = (async (url: string | URL | Request, opts?: RequestInit) => {
    assert.match(String(url), /^https:\/\/fake-account\.r2\.cloudflarestorage\.com\/fake-bucket\/remote.pdf$/);
    const headers = new Headers(opts?.headers);
    calls.push(opts?.method + ':' + (headers.get('range') || ''));
    if(opts?.method === 'HEAD') return new Response(null,{status:200, headers:{'content-length':'100'}});
    assert.match(headers.get('authorization') || '', /SignedHeaders=[^,]*range/);
    assert.equal(headers.get('range'),'bytes=11-20');
    return ignoreRange ? new Response(new Uint8Array(100),{status:200,headers:{'content-length':'100'}}) :
      new Response(new Uint8Array(10).fill(15),{status:206,headers:{'content-length':'10','content-range':'bytes 11-20/100'}});
  }) as typeof fetch;
  const reader = await openPdfStorage('remote.pdf'); assert.ok(reader);
  assert.equal(reader.size,100);
  assert.deepEqual(await body(await reader.stream({start:11,end:20})), Buffer.alloc(10,15));
  assert.deepEqual(calls,['HEAD:','GET:bytes=11-20']);
  ignoreRange=true;
  await assert.rejects(reader.stream({start:11,end:20}));
  await reader.close();
});
test.after(() => {globalThis.fetch = actualFetch; db.close(); rmSync(dir,{recursive:true,force:true});});
