import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { buildRealPdfBuffer } from '../src/server/pdfGenerator.js';

test('P5 : décisions, autorisations, notifications, resoumission du même dépôt et badge scan', { timeout: 60000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-p5-'));
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as net.AddressInfo).port; probe.close(); await once(probe, 'close');
  const env = { ...process.env, NODE_ENV: 'development', DATA_DIR: dataDir, PORT: String(port),
    DEMO_MODE: 'true', OPENAI_API_KEY: '', R2_ACCOUNT_ID: '', CLOUDFLARE_ACCOUNT_ID: '', R2_ACCESS_KEY_ID: '',
    R2_SECRET_ACCESS_KEY: '', CLOUDFLARE_R2_SECRET_ACCESS_KEY: '', DEEPGRAM_API_KEY: '' };
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLogs = '';
  child.stdout.on('data', data => { serverLogs += data; });
  child.stderr.on('data', data => { serverLogs += data; });
  const base = 'http://127.0.0.1:' + port + '/api/v1';
  const req = async (url: string, token?: string, method = 'GET', body?: object | FormData) => {
    const headers: Record<string, string> = token ? { Authorization: 'Bearer ' + token } : {};
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + url, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
    const content = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.arrayBuffer();
    return { status: response.status, data: content as any };
  };
  const switchUser = async (id: string) => {
    const r = await req('/auth/demo-switch', undefined, 'POST', { demoUserId: id });
    assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.token as string;
  };
  const bodyFor = (pdf: Buffer, title?: string) => {
    const body = new FormData(); body.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'test-fictif.pdf');
    if (title) body.append('title', title); return body;
  };
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(base + '/health')).ok) { ready = true; break; } } catch { /* retry */ }
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, serverLogs);
    const owner = await switchUser('user-aline'), other = await switchUser('user-jb'), admin = await switchUser('user-admin');
    const sparse = buildRealPdfBuffer([{ pageNumber: 1, sectionLabel: 'Test', lines: ['Texte bref.'] }]);
    const rich = buildRealPdfBuffer([{ pageNumber: 1, sectionLabel: 'Test corrigé', lines: ['Document fictif : observations de laboratoire. Cette page contient une analyse détaillée de la méthode expérimentale et des résultats.'] }]);
    const blank = buildRealPdfBuffer([{ pageNumber: 1, sectionLabel: '', lines: [] }]);
    const blankPreview = await req('/publications/extract-preview', owner, 'POST', bodyFor(blank));
    assert.equal(blankPreview.status, 200, JSON.stringify(blankPreview.data));
    assert.equal(blankPreview.data.probablyScanned, true);
    const blankCreated = await req('/publications', owner, 'POST', bodyFor(blank,'PDF blanc fictif'));
    assert.equal(blankCreated.status, 201, JSON.stringify(blankCreated.data));
    const blankDetail = await req('/publications/' + blankCreated.data.publication.id, owner);
    assert.equal(blankDetail.data.pages.length, 1);
    assert.equal(blankDetail.data.pages[0].content.trim(), '');
    const preview = await req('/publications/extract-preview', owner, 'POST', bodyFor(sparse));
    assert.equal(preview.status, 200);
    assert.equal(preview.data.probablyScanned, true);
    const created = await req('/publications', owner, 'POST', bodyFor(sparse, 'P5-test-fictif'));
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const original = created.data.publication;
    assert.equal(original.status, 'en_attente_validation');
    assert.equal(original.probably_scanned, 1);
    const id = original.id;
    const decision = '/admin/publications/' + id + '/request-corrections';
    const approve = '/admin/publications/' + id + '/approve';
    const resubmit = '/publications/' + id + '/resubmit';
    const history = '/publications/' + id + '/decisions';
    assert.equal((await req('/publications/' + id)).status, 403);
    assert.equal((await req(decision, other, 'POST', { reason: 'Motif test' })).status, 403);
    assert.equal((await req(decision, admin, 'POST', { reason: ' ' })).status, 400);
    assert.equal((await req(resubmit, owner, 'POST', bodyFor(rich))).status, 409);
    const requested = await req(decision, admin, 'POST', { reason: 'Merci de remplacer le PDF.' });
    assert.equal(requested.status, 200);
    assert.equal(requested.data.publication.status, 'corrections_demandees');
    assert.equal(requested.data.publication.rejection_reason, 'Merci de remplacer le PDF.');
    const notifications = await req('/me/notifications', owner);
    assert.ok(notifications.data.items.some((n: any) => n.title === 'Corrections demandées' && n.body.includes('Merci de remplacer le PDF.')));
    assert.equal((await req(history, other)).status, 403);
    assert.equal((await req(resubmit, other, 'POST', bodyFor(rich))).status, 403);
    assert.equal((await req(approve, admin, 'POST')).status, 409);
    assert.equal((await req(resubmit, owner, 'POST', bodyFor(Buffer.from('pas un PDF')))).status, 400);
    const revised = await req(resubmit, owner, 'POST', bodyFor(rich));
    assert.equal(revised.status, 200, JSON.stringify(revised.data));
    assert.equal(revised.data.publication.id, id);
    assert.notEqual(revised.data.publication.file_id, original.file_id);
    assert.equal(revised.data.publication.status, 'en_attente_validation');
    assert.equal(revised.data.publication.probably_scanned, 0);
    assert.equal(revised.data.publication.rejection_reason, null);
    assert.equal((await req('/publications/' + id, other)).status, 403);
    const detail = await req('/publications/' + id, owner);
    assert.ok(detail.data.pages.some((p: any) => p.content.includes('observations de laboratoire')));
    const file = await req('/publications/' + id + '/file', owner);
    assert.equal(file.status, 200);
    assert.deepEqual(Buffer.from(file.data), rich);
    const visibleBefore = await req('/publications?q=P5-test-fictif');
    assert.equal(visibleBefore.data.items.length, 0);
    assert.equal((await req(approve, admin, 'POST')).status, 200);
    assert.equal((await req(resubmit, owner, 'POST', bodyFor(sparse))).status, 409);
    const visible = await req('/publications?q=P5-test-fictif');
    assert.equal(visible.data.items.length, 1);
    const decisions = await req(history, owner);
    assert.deepEqual(decisions.data.items.map((i: any) => i.action), ['SUBMITTED', 'CORRECTIONS_REQUESTED', 'RESUBMITTED', 'APPROVED']);
    assert.deepEqual((await req(history, admin)).data.items, decisions.data.items);
  } finally {
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
