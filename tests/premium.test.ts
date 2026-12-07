import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';

test('Choix Premium : autorisation active, modèle transmis, historique, quota et configuration globale', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-premium-'));
  const callsPath = path.join(dir, 'calls.jsonl');
  const preload = path.join(dir, 'mock.mjs');
  fs.writeFileSync(preload, `
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    globalThis.fetch = async (url, opts) => {
      assert.equal(String(url), 'https://api.openai.com/v1/responses');
      assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer fake-premium-local');
      const body = JSON.parse(opts.body);
      assert.equal(body.store, false);
      assert.equal(body.text.format.strict, true);
      fs.appendFileSync(${JSON.stringify(callsPath)}, JSON.stringify({ model: body.model }) + '\\n');
      const result = { replyText: 'Réponse fictive : extraits insuffisants.', selectedSourceIndices: [], recommendedPublicationIds: [] };
      return new Response(JSON.stringify({ status: 'completed', model: body.model, output: [{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}],usage:{input_tokens:10,output_tokens:5,total_tokens:15} }), {status:200,headers:{'content-type':'application/json'}});
    };
  `);
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as net.AddressInfo).port;
  probe.close(); await once(probe, 'close');
  const child = spawn(process.execPath, ['--import', preload, '--import', 'tsx', 'server.ts'], {
    env: { ...process.env, NODE_ENV:'development', DATA_DIR:dir, PORT:String(port), DEMO_MODE:'true',
      OPENAI_API_KEY:'fake-premium-local', AI_MODEL_DEFAULT:'gpt-6-luna', DEEPGRAM_API_KEY:'',
      R2_ACCOUNT_ID:'', CLOUDFLARE_ACCOUNT_ID:'', R2_ACCESS_KEY_ID:'', R2_SECRET_ACCESS_KEY:'', CLOUDFLARE_R2_SECRET_ACCESS_KEY:'' },
    stdio: ['ignore','pipe','pipe'],
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const base = 'http://127.0.0.1:' + port + '/api/v1';
  const request = async (url: string, token?: string, body?: object) => {
    const r = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type':'application/json', ...(token ? {Authorization:'Bearer '+token} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) });
    return { status:r.status, data:await r.json() as any };
  };
  let db: Database.Database | undefined;
  try {
    let ready = false;
    for (let i=0;i<150;i++) {
      try { if ((await fetch(base + '/health')).ok) { ready=true; break; } } catch {}
      if (child.exitCode !== null) break;
      await new Promise(r=>setTimeout(r,100));
    }
    assert.ok(ready,logs);
    db = new Database(path.join(dir,'galileo.db'));
    const login = async (id: string) => {
      const r = await request('/auth/demo-switch',undefined,{demoUserId:id});
      assert.equal(r.status,200); return r.data.token as string;
    };
    const standard = await login('user-aline'), premium = await login('user-jb');
    const registration = await request('/auth/register',undefined,{
      email:'enseignant-fictif@example.invalid', password:'FakeTest2026!', firstName:'Test', lastName:'Fictif', accountType:'TEACHER'
    });
    assert.equal(registration.status,201,JSON.stringify(registration.data));
    assert.equal(registration.data.user.status,'PENDING');
    assert.equal(registration.data.user.maxAttachedDocs,0);
    assert.equal(registration.data.user.dailyAiMessages,0);
    const admin = await login('user-admin');
    const activated = await request('/admin/users/'+registration.data.user.id+'/activate',admin,{});
    assert.equal(activated.status,200,JSON.stringify(activated.data));
    assert.equal(activated.data.user.status,'ACTIVE');
    assert.equal(activated.data.user.maxAttachedDocs,2);
    assert.equal(activated.data.user.dailyAiMessages,30);

    const conversation = async (token: string) => {
      const r = await request('/conversations',token,{ title:'Test fictif Premium' });
      assert.equal(r.status,201,JSON.stringify(r.data)); return r.data.conversation.id as string;
    };
    const sid = await conversation(standard), pid = await conversation(premium);
    const send = (id:string,token:string,choice?:unknown) => request('/conversations/'+id+'/messages',token,{ content:'Question fictive', modelChoice:choice });
    const used = (id:string) => (db!.prepare('SELECT COALESCE(SUM(message_count),0) n FROM ai_message_usage WHERE user_id=?').get(id) as {n:number}).n;
    const initialStandard = used('user-aline'), initialPremium = used('user-jb');
    const callCount = () => fs.existsSync(callsPath) ? fs.readFileSync(callsPath,'utf8').trim().split('\n').length : 0;
    for (const choice of ['SOL','TERRA']) {
      const r = await send(sid,standard,choice); assert.equal(r.status,403); assert.equal(r.data.code,'PREMIUM_REQUIRED');
    }
    for (const choice of ['gpt-6.2-sol','ASTRA',null,{},42]) {
      const r = await send(pid,premium,choice); assert.equal(r.status,400); assert.equal(r.data.code,'INVALID_MODEL_CHOICE');
    }
    assert.equal(used('user-aline'),initialStandard); assert.equal(used('user-jb'),initialPremium); assert.equal(callCount(),0);
    const check = async (id:string,token:string,choice:unknown,model:string) => {
      const r = await send(id,token,choice);
      assert.equal(r.status,201,JSON.stringify(r.data));
      assert.equal(r.data.modelUsed,model);
      assert.equal(r.data.conversation.messages.at(-1).model_used,model);
      return r;
    };
    await check(sid,standard,undefined,'gpt-6-luna');
    await check(pid,premium,'DEFAULT','gpt-6-luna');
    await check(pid,premium,'SOL','gpt-6.2-sol');
    await check(pid,premium,'TERRA','gpt-6.1-terra');
    await check(pid,premium,'DEFAULT','gpt-6-luna');
    assert.equal(used('user-jb'),initialPremium+4); assert.equal(used('user-aline'),initialStandard+1); assert.equal(callCount(),5);
    const history = await request('/conversations/'+pid,premium);
    assert.deepEqual(history.data.conversation.messages.filter((m:any)=>m.role==='assistant').map((m:any)=>m.model_used),['gpt-6-luna','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']);
    assert.equal((await request('/config')).data.aiModel,'gpt-6-luna');
    // Expiry and cancellation must take effect even with an already issued auth token.
    for (const sql of [
      "UPDATE subscriptions SET ends_at='2000-01-01T00:00:00.000Z' WHERE user_id='user-jb'",
      "UPDATE subscriptions SET ends_at=NULL, status='CANCELLED' WHERE user_id='user-jb'",
      "UPDATE subscriptions SET status='ACTIVE', starts_at='2999-01-01T00:00:00.000Z' WHERE user_id='user-jb'",
    ]) {
      db.exec(sql);
      const r = await send(pid,premium,'SOL'); assert.equal(r.status,403); assert.equal(r.data.code,'PREMIUM_REQUIRED');
    }
    db.exec("UPDATE subscriptions SET starts_at='2000-01-01T00:00:00.000Z' WHERE user_id='user-jb'");
    db.exec("UPDATE ai_settings SET provider_code='ANTHROPIC' WHERE is_active=1");
    const wrongProvider = await send(pid,premium,'TERRA');
    assert.equal(wrongProvider.status,409); assert.equal(wrongProvider.data.code,'MODEL_UNAVAILABLE');
    assert.equal(used('user-jb'),initialPremium+4); assert.equal(callCount(),5);
    db.exec("UPDATE ai_settings SET provider_code='OPENAI' WHERE is_active=1");
    db.prepare("UPDATE subscriptions SET daily_ai_messages=? WHERE user_id='user-jb'").run(initialPremium+4);
    const quota = await send(pid,premium,'SOL'); assert.equal(quota.status,403); assert.equal(quota.data.code,'DAILY_QUOTA_EXCEEDED');
    assert.equal(callCount(),5);
    assert.deepEqual(fs.readFileSync(callsPath,'utf8').trim().split('\n').map(line=>JSON.parse(line).model),['gpt-6-luna','gpt-6-luna','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']);
  } finally {
    db?.close();
    if (child.exitCode === null) { child.kill(); await once(child,'exit'); }
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
