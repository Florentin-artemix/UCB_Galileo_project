/*
 * Contrôle indépendant P4-P7 et D3/D4.
 * Lancer après npm ci et npm run build à la racine du projet final :
 * node output/livraison/test-integration-lots.mjs
 * Dépendances navigateur hors projet dans BROWSER_DEPS (défaut /tmp/m1-browser/node_modules).
 * Une base et un stockage entièrement fictifs sont créés dans un dossier temporaire.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes, scryptSync } from 'node:crypto';
const require = createRequire(import.meta.url);
const dep = process.env.BROWSER_DEPS || '/tmp/m1-browser/node_modules';
const chromium = require(resolve(dep,'@sparticuz/chromium/build/index.js')).default;
const { chromium: pw }=require(resolve(dep,'playwright-core'));
const Database=require('better-sqlite3');
const out=resolve('output/livraison');
const data=mkdtempSync(join(tmpdir(),'galileo-integrated-'));
const port=process.env.AUDIT_PORT||'4399', base='http://127.0.0.1:'+port;
const env={...process.env,NODE_ENV:'production',PORT:port,DATA_DIR:data,DEMO_MODE:'false',OPENAI_API_KEY:'',DEEPGRAM_API_KEY:'fake-local-audit-deepgram',AI_CUSTOM_BASE_URL:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:'',JWT_SECRET:'isolated-audit-only-not-a-secret-123',AI_ENCRYPTION_KEY:'isolated-audit-only-encryption-key-456'};
const child=spawn(process.execPath,['--import',join(out,'mock-fournisseurs-integration.mjs'),'--import','tsx','server.ts'],{env,stdio:['ignore','pipe','pipe']});
let log='';
child.stdout.on('data',v=>log+=v); child.stderr.on('data',v=>log+=v);
const result=[], errors=[], blocked=[];
let db,browser,member,other,admin,fullPdf;
const fixturePassword=randomBytes(32).toString('hex');
const fixturePasswordHash=scryptSync(fixturePassword,'galileo_academic_salt_2026',64).toString('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const date=()=>new Date().toISOString().slice(0,10);
const record=(name,status,extra={})=>{result.push({name,status,...extra});console.log(status,name,extra)};
const selected = (process.env.AUDIT_CHECKS||'P4,P5,P6,P7,D3,D4').split(',');
async function check(name,fn){ if(!selected.some(x=>name.startsWith(x))) { record(name,'NOT_RUN',{reason:'lot non sélectionné'}); return; } try {await fn(); record(name,'PASS')}catch(e){record(name,'FAIL',{error:String(e)});} }
async function request(path,{method='GET',token,body,headers={}}={}){
 const h=new Headers(headers); if(token) h.set('authorization','Bearer '+token);
 if(body&&!(body instanceof FormData)) {h.set('content-type','application/json');body=JSON.stringify(body);}
 return fetch(base+'/api/v1'+path,{method,headers:h,body,redirect:'error'});
}
async function responseJson(r,status){const body=await r.json();assert.equal(r.status,status,JSON.stringify(body));return body}
async function login(email){const body=await responseJson(await request('/auth/login',{method:'POST',body:{email,password:fixturePassword}}),200);return body.token}
async function capture(p,name){await p.screenshot({path:join(out,name+'.png')});}
function multipart(pdf,title,filename){const f=new FormData();f.set('file',new Blob([pdf],{type:'application/pdf'}),filename);f.set('title',title);f.set('workType','TFC');f.set('authorName','Auteur fictif audit');f.set('domain','Informatique');f.set('rightsConfirmed','true');return f}
async function browserLogin(p,email){
 await p.goto(base,{waitUntil:'domcontentloaded'});
 await p.getByRole('button',{name:'Se connecter',exact:true}).first().click();
 await p.getByPlaceholder('Saisir adresse e-mail…').fill(email);
 await p.getByPlaceholder('Saisir mot de passe…').fill(fixturePassword);
 await p.getByRole('button',{name:'Se connecter',exact:true}).last().click();
 await p.getByRole('button',{name:/Mon Espace/}).first().waitFor();
 // Wait for the authenticated navigation and session marker to settle.
 await p.waitForFunction(()=>!!localStorage.getItem('galileo_auth_token'));
 await delay(350);
}
try{
 for(let i=0;i<80;i++){
  try{if((await request('/health')).ok)break;}catch{}
  if(i===79)throw new Error('Serveur local indisponible: '+log);
  await delay(250);
 }
 db=new Database(join(data,'galileo.db'));
 db.prepare('UPDATE users SET password_hash=? WHERE is_demo=1').run(fixturePasswordHash);
 // The production fixture accounts are intentionally not allowed to log in.
 // Clone their role/subscription configuration into distinct ordinary dummy accounts
 // in this newly allocated temporary database ONLY.
 const accounts=[['user-aline','audit-member','audit.member@example.invalid'],['user-jb','audit-other','audit.other@example.invalid'],['user-admin','audit-admin','audit.admin@example.invalid']];
 db.transaction(()=>{
  for(const [template,id,email] of accounts) {
   db.prepare(`INSERT INTO users (id,email,password_hash,first_name,last_name,institution,faculty,status,is_demo,created_at,updated_at)
      SELECT ?,?,password_hash,'Test fictif',?,institution,faculty,'ACTIVE',0,created_at,updated_at FROM users WHERE id=?`).run(id,email,id,template);
   db.prepare('INSERT INTO user_roles (user_id,role_id) SELECT ?,role_id FROM user_roles WHERE user_id=?').run(id,template);
   db.prepare(`INSERT INTO subscriptions(id,user_id,plan_code,status,max_attached_docs,daily_ai_messages,starts_at)
     SELECT ?,?,plan_code,status,max_attached_docs,daily_ai_messages,starts_at FROM subscriptions WHERE user_id=?`).run('sub-'+id,id,template);
  }
 })();
 const demoEmail=db.prepare('SELECT email FROM users WHERE id=?').get('user-aline').email;
 assert.equal((await request('/auth/login',{method:'POST',body:{email:demoEmail,password:fixturePassword}})).status,401,'Demo fixture login must be rejected in production');
 member=await login('audit.member@example.invalid'); other=await login('audit.other@example.invalid'); admin=await login('audit.admin@example.invalid');
 const filePath='/publications/pub-dist-sys/file';
 fullPdf=Buffer.from(await (await request(filePath,{token:member})).arrayBuffer());
 assert.equal(fullPdf.subarray(0,5).toString(),'%PDF-');
 await check('P4 — auth anonyme et compte inactif',async()=>{
   for(const action of ['speak','token']){
    const r=await request('/voice/'+action,{method:'POST',body:{text:'Fiction uniquement'}});assert.equal(r.status,401);
   }
   const original=db.prepare('SELECT status FROM users WHERE id=?').get('audit-other').status;
   try{
    db.prepare("UPDATE users SET status='PENDING' WHERE id=?").run('audit-other');
    for(const action of ['speak','token']){
      assert.equal((await request('/voice/'+action,{method:'POST',token:other,body:{text:'Fiction'}})).status,403);
    }
   }finally{db.prepare('UPDATE users SET status=? WHERE id=?').run(original,'audit-other');}
 });
 await check('P4 — synthèse simulée, débit normalisé, cache sans doublon, quota et jeton',async()=>{
   const getUsage=()=>db.prepare('SELECT characters FROM voice_usage WHERE user_id=? AND usage_day=?').get('audit-member',date())?.characters||0;
   const speech={method:'POST',token:member,body:{text:'Audit voix : 21 pages.',model:'aura-2-agathe-fr'}};
   const before=getUsage();
   let r=await request('/voice/speak',speech);assert.equal(r.status,200,await r.clone().text());assert.equal(r.headers.get('x-voice-cache'),'MISS');
   const bytes=(await r.arrayBuffer()).byteLength;assert.equal(bytes,8);assert.equal(Number(r.headers.get('x-voice-bytes')),8);assert.equal(Number(r.headers.get('content-length')),8);
   const normalized=JSON.parse(log.split('\n').filter(l=>l.startsWith('[AUDIT-DEEPGRAM-MOCK]')).at(-1).slice('[AUDIT-DEEPGRAM-MOCK] '.length)).normalizedCharacters;
   assert.equal(getUsage()-before,normalized);
   r=await request('/voice/speak',speech);assert.equal(r.status,200);assert.equal(r.headers.get('x-voice-cache'),'HIT');assert.equal(getUsage(),before+normalized);
   db.prepare('UPDATE voice_usage SET characters=20000 WHERE user_id=? AND usage_day=?').run('audit-member',date());
   const rejected=await responseJson(await request('/voice/speak',{method:'POST',token:member,body:{text:'Nouveau contenu hors quota fictif'}}),429);
   assert.equal(rejected.code,'VOICE_DAILY_QUOTA_EXCEEDED');
   assert.equal(getUsage(),20000);
   const grant=await responseJson(await request('/voice/token',{method:'POST',token:member}),200);
   assert.equal(grant.accessToken,'mock-local-grant');assert.equal(grant.expiresIn,60);
 });
 await check('P5 — dépôt, corrections, resoumission, approbation, droits et historique',async()=>{
   const original=Buffer.from(await (await request('/publications/sample-pdf')).arrayBuffer());
   assert.equal(original.subarray(0,5).toString(),'%PDF-');
   const first=await responseJson(await request('/publications',{method:'POST',token:member,body:multipart(original,'Audit dépôt fictif','audit-original.pdf')}),201);
   const id=first.publication.id, fileId=first.publication.file_id;
   assert.equal(first.publication.status,'en_attente_validation');
   assert.equal((await request('/publications/'+id)).status,403);
   const corr='/admin/publications/'+id+'/request-corrections';
   assert.equal((await request(corr,{method:'POST',token:member,body:{reason:'Non autorisé'}})).status,403);
   assert.equal((await request(corr,{method:'POST',token:admin,body:{reason:' '}})).status,400);
   const reason='Audit fictif : compléter la méthodologie';
   let correction=await responseJson(await request(corr,{method:'POST',token:admin,body:{reason}}),200);
   assert.equal(correction.publication.status,'corrections_demandees');
   assert.equal((await request('/admin/publications/'+id+'/approve',{method:'POST',token:admin})).status,409);
   const notifications=await responseJson(await request('/me/notifications',{token:member}),200);
   assert.ok(JSON.stringify(notifications).includes(reason));
   const resubmit='/publications/'+id+'/resubmit';
   assert.equal((await request(resubmit,{method:'POST',token:other,body:multipart(fullPdf,'Audit dépôt fictif','audit-revise.pdf')})).status,403);
   const revised=await request(resubmit,{method:'POST',token:member,body:multipart(fullPdf,'Audit dépôt fictif','audit-revise.pdf')});
   assert.ok([200,201].includes(revised.status),await revised.clone().text());
   const changed=await revised.json();
   assert.equal(changed.publication.id,id);assert.notEqual(changed.publication.file_id,fileId);
   assert.equal(changed.publication.status,'en_attente_validation');
   const fetched=Buffer.from(await (await request('/publications/'+id+'/file',{token:member})).arrayBuffer());
   assert.deepEqual(fetched,fullPdf);
   assert.equal((await request('/publications/'+id)).status,403);
   const accepted=await responseJson(await request('/admin/publications/'+id+'/approve',{method:'POST',token:admin}),200);
   assert.equal(accepted.publication.status,'publié');
   const publicMeta=await responseJson(await request('/publications/'+id),200);assert.equal(publicMeta.pages.length,0);
   const decisions=await responseJson(await request('/publications/'+id+'/decisions',{token:member}),200);
   assert.ok(decisions.items.length>=3,JSON.stringify(decisions));
   assert.ok(decisions.items.some(i=>i.reason===reason));
   assert.equal((await request('/publications/'+id+'/decisions',{token:other})).status,403);
 });
 await check('P6 — Range PDF exact, suffixe, plage ouverte, HEAD, refus',async()=>{
   const n=fullPdf.length;
   for(const [range,lo,hi] of [['bytes=0-9',0,9],['bytes=-10',n-10,n-1],['bytes=10-',10,n-1]]){
     const r=await request(filePath,{token:member,headers:{Range:range}});
     assert.equal(r.status,206);assert.equal(r.headers.get('accept-ranges'),'bytes');
     assert.equal(r.headers.get('content-range'),`bytes ${lo}-${hi}/${n}`);
     assert.equal(Number(r.headers.get('content-length')),hi-lo+1);
     assert.deepEqual(Buffer.from(await r.arrayBuffer()),fullPdf.subarray(lo,hi+1));
   }
   const bad=await request(filePath,{token:member,headers:{Range:`bytes=${n}-`}});
   assert.equal(bad.status,416);assert.equal(bad.headers.get('content-range'),`bytes */${n}`);
   const head=await request(filePath,{method:'HEAD',token:member,headers:{Range:'bytes=0-9'}});
   assert.equal(head.status,206);assert.equal(head.headers.get('content-length'),'10');assert.equal((await head.arrayBuffer()).byteLength,0);
   assert.equal((await request(filePath,{headers:{Range:'bytes=0-9'}})).status,401);
   const privateId=db.prepare("SELECT id FROM publications WHERE status='en_attente_validation' AND submitted_by NOT IN ('audit-member') LIMIT 1").get()?.id;
   assert.ok(privateId);
   assert.equal((await request('/publications/'+privateId+'/file',{token:member,headers:{Range:'bytes=0-9'}})).status,403);
 });
 await check('D4 — recherche insensible aux accents et pagination stable',async()=>{
   const accented=await responseJson(await request('/publications?q=méthodologie'),200);
   const unaccented=await responseJson(await request('/publications?q=METHODOLOGIE'),200);
   assert.ok(accented.items.length>0);
   assert.deepEqual(unaccented.items.map(x=>x.id),accented.items.map(x=>x.id));
   // New pagination contract limit/page, historical unpaginated route preserved.
   const one=await responseJson(await request('/publications?limit=2&page=1&sort=title'),200);
   const two=await responseJson(await request('/publications?limit=2&page=2&sort=title'),200);
   assert.equal(one.page,1);assert.equal(two.page,2);assert.equal(one.limit,2);assert.ok(one.pages>=2);
   assert.equal(one.items.length,2);assert.equal(two.items.length,2);assert.equal(one.total,two.total);assert.ok(one.total>=4);
   assert.ok(!one.items.some(x=>two.items.some(y=>x.id===y.id)));
 });
 if(selected.some(x=>['D3','P7'].includes(x))){
   browser=await pw.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
   const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,serviceWorkers:'allow'});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));
   await context.route('**/*',route=>{const u=route.request().url();if(u.startsWith(base+'/')||u.startsWith('data:')||u.startsWith('blob:'))return route.continue();blocked.push(u);return route.abort('blockedbyclient')});
   await browserLogin(page,'audit.member@example.invalid');
   await check('D3 — reprise depuis tableau de bord à la page enregistrée',async()=>{
     await responseJson(await request('/me/reading-history',{method:'POST',token:member,body:{publicationId:'pub-dist-sys',lastPage:3}}),200);
     // Navigate away and back to refresh dashboard state.
     await page.getByRole('button',{name:'Bibliothèque',exact:true}).first().click();
     await page.getByPlaceholder('Titre, auteur ou sujet').waitFor();
     await page.getByRole('button',{name:'Mon Espace',exact:true}).click();
     await page.getByText('MON ESPACE PERSONNEL',{exact:true}).waitFor();
     await delay(500);
     assert.ok((await (await request('/me/reading-history',{token:member})).json()).items.some(p=>p.id==='pub-dist-sys'&&p.last_page===3));
     const resume=page.getByRole('region',{name:'Reprendre votre dernière lecture'});
     await resume.getByText('Dernière page lue : 3').waitFor();
     await capture(page,'07-dashboard-reprise');
     await resume.getByRole('button',{name:'Reprendre',exact:true}).click();
     await page.getByText(/Page 3 sur 4/).first().waitFor();
     assert.equal(new URL(page.url()).pathname,'/doc/pub-dist-sys/lire');assert.equal(new URL(page.url()).searchParams.get('page'),'3');
     await capture(page,'08-dashboard-lecteur');
   });
   await check('P7 — enregistrer PDF, hors ligne avec rechargement, lire, purge et autre compte',async()=>{
     await page.goto(base+'/doc/pub-dist-sys');
     await page.getByRole('button',{name:'Enregistrer hors ligne',exact:true}).click();
     await page.getByRole('button',{name:/Enregistré hors ligne/}).waitFor();
     await page.getByRole('button',{name:'Mes documents hors ligne',exact:true}).click();
     await page.getByRole('heading',{name:'Mes documents hors ligne'}).waitFor();
     await page.getByRole('button',{name:'Lire le PDF',exact:true}).waitFor();
     await page.waitForFunction(async()=>{await navigator.serviceWorker.ready;return !!navigator.serviceWorker.controller});
     await capture(page,'09-hors-ligne-enregistre');
     await context.setOffline(true);
     await page.reload({waitUntil:'domcontentloaded'});
     await page.getByText(/Connexion indisponible/).waitFor();
     await page.getByRole('button',{name:'Lire le PDF',exact:true}).click();
     const frame=page.locator('iframe[title="Lecteur PDF hors ligne"]');await frame.waitFor();
     const blob=await frame.getAttribute('src');assert.ok(blob?.startsWith('blob:'));
     const blobStats=await page.evaluate(async u=>{const b=await(await fetch(u)).arrayBuffer();return {len:b.byteLength,head:new TextDecoder().decode(b.slice(0,5))}},blob);
     assert.deepEqual(blobStats,{len:fullPdf.length,head:'%PDF-'});
     await capture(page,'10-hors-ligne-lecture');
     await page.getByRole('button',{name:'Déconnexion et suppression locale',exact:true}).click();
     await page.getByText(/Reconnectez-vous en ligne/).waitFor();
     assert.equal(await page.getByRole('button',{name:'Lire le PDF',exact:true}).count(),0);
     await capture(page,'11-hors-ligne-purge');
     await context.setOffline(false);
     await browserLogin(page,'audit.other@example.invalid');
     await page.getByRole('button',{name:'Mes documents hors ligne',exact:true}).click();
     await page.getByText(/Aucun document enregistré/).waitFor();
     assert.equal(await page.getByRole('button',{name:'Lire le PDF',exact:true}).count(),0);
     await capture(page,'12-hors-ligne-autre-compte');
     const keys=await page.evaluate(async()=>{let out=[];for(const name of await caches.keys())for(const r of await (await caches.open(name)).keys())out.push(r.url);return out});
     assert.ok(!keys.some(x=>x.includes('/api/')||x.includes('token=')),JSON.stringify(keys));
     assert.ok(!keys.some(x=>/AssistantView-[a-zA-Z0-9_-]+\.js/.test(x)), 'AssistantView deferred chunk must not be precached: '+JSON.stringify(keys));
     console.log('SW_CACHE_KEYS',JSON.stringify(keys));
   });
 }
 assert.equal(errors.length,0,'Browser page errors');
}catch(e){record('Exécution globale','FAIL',{error:String(e)});}
finally{
 if(browser){
  if(result.some(r=>r.status==='FAIL'))for(const p of browser.contexts().flatMap(c=>c.pages()))try{await capture(p,'diagnostic-integration');}catch{}
  await browser.close();
 }
 if(db) db.close();
 child.kill();await delay(400);
 writeFileSync(join(out,'resultats-integration-lots.json'),JSON.stringify({result,errors,blockedExternalRequests:blocked.length,providerMocks:log.split('\n').filter(l=>l.startsWith('[AUDIT-DEEPGRAM-MOCK]'))},null,2));
 writeFileSync(join(out,'serveur-integration.log'),log);rmSync(data,{recursive:true,force:true});
 if(result.some(r=>r.status==='FAIL'))process.exitCode=1;
}
