/* Local browser audit, run from project root: node output/premium/test-navigateur-premium.mjs */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const dep=process.env.BROWSER_DEPS || '/tmp/m1-browser/node_modules';
const chromium=require(resolve(dep,'@sparticuz/chromium/build/index.js')).default;
const {chromium:pw}=require(resolve(dep,'playwright-core'));
const out=resolve('output/premium');
const testEmail=process.env.TEST_EMAIL;
const testJbEmail=process.env.TEST_JB_EMAIL;
const testPassphrase=process.env.TEST_PASSWORD;
assert.ok(testEmail&&testJbEmail&&testPassphrase,'Set TEST_EMAIL, TEST_JB_EMAIL and TEST_PASSWORD for the local fixture accounts');
const data=mkdtempSync(join(tmpdir(),'galileo-premium-browser-'));
const port=process.env.AUDIT_PORT||'4428',base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['--import',resolve(out,'mock-openai-premium.mjs'),'--import','tsx','server.ts'],{env:{...process.env,NODE_ENV:'development',PORT:port,DATA_DIR:data,DEMO_MODE:'false',DEMO_ACCOUNT_PASSWORD:testPassphrase,OPENAI_API_KEY:'fake-local-premium-not-a-key',AI_MODEL_DEFAULT:'gpt-6-luna',AI_CUSTOM_BASE_URL:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:'',DEEPGRAM_API_KEY:''},stdio:['ignore','pipe','pipe']});
let log='',browser;
server.stdout.on('data',v=>log+=v); server.stderr.on('data',v=>log+=v);
const results=[],errors=[],blocked=[];
async function check(name,fn) {
 try {await fn();results.push({name,status:'PASS'});console.log('PASS',name);}
 catch(e){results.push({name,status:'FAIL',error:String(e)});console.error('FAIL',name,e);throw e;}
}
async function login(email,viewport) {
 const page=await browser.newPage({viewport,deviceScaleFactor:1});
 page.setDefaultTimeout(10000);
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',r=>{
 const url=r.request().url();
 if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:'))return r.continue();
 blocked.push(url);return r.abort('blockedbyclient');
 });
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'Se connecter',exact:true}).first().click();
 await page.getByPlaceholder('Saisir adresse e-mail…').fill(email);
 await page.getByPlaceholder('Saisir mot de passe…').fill(testPassphrase);
 await page.getByRole('button',{name:'Se connecter',exact:true}).last().click();
 await page.getByText('MON ESPACE PERSONNEL',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Assistant',exact:true}).first().click();
 await page.getByPlaceholder(/Posez une question/).waitFor();
 return page;
}
async function ask(p,text,model,choice){
 const prompt=p.getByPlaceholder(/Posez une question/);
 await prompt.fill(text);
 const response=p.waitForResponse(r=>r.request().method()==='POST'&&/\/api\/v1\/conversations\/[^/]+\/messages$/.test(new URL(r.url()).pathname));
 await p.getByRole('button',{name:'Envoyer',exact:true}).click();
 const r=await response;
 assert.equal(r.status(),201,await r.text());
 assert.equal(r.request().postDataJSON().modelChoice,choice);
 const data=await r.json(), msg=data.conversation.messages.filter(m=>m.role==='assistant').at(-1);
 assert.equal(data.modelUsed,model);assert.equal(msg.model_used,model);
 assert.ok(msg.content.endsWith('Réponse fictive '+text));
 await p.getByText('Réponse fictive '+text,{exact:true}).waitFor();
 return data;
}
async function screenshot(p,name){await p.screenshot({path:join(out,name+'.png')});}
try {
 for(let n=0;n<100;n++){
  try{if((await fetch(base+'/api/v1/health')).ok) break;}catch{}
  if(n===99)throw new Error('Local server unavailable '+log);
  await new Promise(r=>setTimeout(r,200));
 }
 browser=await pw.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
 const standard=await login(testEmail,{width:390,height:844});
 let standardResult;
 await check('Standard : choix absent et Luna uniquement',async()=>{
  assert.equal(await standard.getByRole('combobox',{name:'Modèle IA'}).count(),0);
  standardResult=await ask(standard,'AUDIT-STANDARD-LUNA','gpt-6-luna','DEFAULT');
  await screenshot(standard,'01-standard-luna');
 });
 await standard.close();
 const premium=await login(testJbEmail,{width:390,height:844});
 const select=premium.getByRole('combobox',{name:'Modèle IA'});
 let initial,sol,terra,returned;
 await check('Premium mobile : 3 choix, Luna sélectionné par défaut',async()=>{
  await select.waitFor();assert.equal(await select.inputValue(),'DEFAULT');
  assert.deepEqual(await select.locator('option').allTextContents(),['GPT-6 Luna (par défaut)','GPT-6.2 Sol','GPT-6.1 Terra']);
  await select.scrollIntoViewIfNeeded();
  await premium.waitForTimeout(350);
  const box=await select.boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=390 && box.y>=0 && box.y+box.height<=844);
  await screenshot(premium,'02-premium-mobile');
  initial=await ask(premium,'AUDIT-PREMIUM-LUNA','gpt-6-luna','DEFAULT');
 });
 await check('Premium : choix verrouillé pendant connexion dictée simulée puis réactivé',async()=>{
  await premium.evaluate(()=>{ navigator.mediaDevices.getUserMedia=async()=>new MediaStream(); });
  let releaseToken;
  const pending=new Promise(resolve=>{releaseToken=resolve;});
  const tokenRoute=async route=>{await pending;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'TEST_VOICE_DISABLED',message:'Jeton vocal fictif indisponible'})});};
  await premium.route('**/api/v1/voice/token',tokenRoute);
  const request=premium.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/api/v1/voice/token'));
  try{
   await premium.getByRole('button',{name:'Poser une question à la voix (français)'}).click();
   await request; assert.ok(await select.isDisabled());
   await screenshot(premium,'02b-dictee-connexion');
  } finally {releaseToken();}
  await premium.getByText(/Jeton vocal fictif indisponible/).waitFor();
  await premium.waitForFunction(()=>!document.querySelector('select[aria-label="Modèle IA"]').disabled);
  await premium.unroute('**/api/v1/voice/token',tokenRoute);
 });
 await check('Premium : Sol réellement transmis et réponse identifiée',async()=>{
  await select.selectOption('SOL');sol=await ask(premium,'AUDIT-PREMIUM-SOL','gpt-6.2-sol','SOL');
  assert.equal(sol.conversation.id,initial.conversation.id);
  await premium.getByText('Réponse fictive AUDIT-PREMIUM-SOL',{exact:true}).scrollIntoViewIfNeeded();
  await screenshot(premium,'03-premium-sol');
 });
 await check('Premium : Terra réellement transmis et réponse identifiée',async()=>{
  await select.selectOption('TERRA');terra=await ask(premium,'AUDIT-PREMIUM-TERRA','gpt-6.1-terra','TERRA');
  assert.equal(terra.conversation.id,initial.conversation.id);
  await premium.getByText('Réponse fictive AUDIT-PREMIUM-TERRA',{exact:true}).scrollIntoViewIfNeeded();
  await screenshot(premium,'04-premium-terra');
 });
 await check('Premium : retour Luna et quota +1 par réponse, même conversation',async()=>{
  await select.selectOption('DEFAULT');returned=await ask(premium,'AUDIT-PREMIUM-RETURN','gpt-6-luna','DEFAULT');
  assert.equal(returned.conversation.id,initial.conversation.id);
  assert.equal(sol.aiMessagesUsedToday,initial.aiMessagesUsedToday+1);
  assert.equal(terra.aiMessagesUsedToday,initial.aiMessagesUsedToday+2);
  assert.equal(returned.aiMessagesUsedToday,initial.aiMessagesUsedToday+3);
  assert.equal(returned.dailyAiMessages,200);
  assert.deepEqual(returned.conversation.messages.filter(m=>m.role==='assistant').map(m=>m.model_used),['gpt-6-luna','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']);
  const cfg=await (await premium.request.get(base+'/api/v1/config')).json();assert.equal(cfg.aiModel,'gpt-6-luna');
 });
 await check('Persistance : rechargement et identité de chaque réponse (bureau)',async()=>{
  await premium.setViewportSize({width:1280,height:840});
  await premium.reload({waitUntil:'domcontentloaded'});
  await premium.getByRole('button',{name:'Assistant IA',exact:true}).first().click();
  const response=premium.getByText('Réponse fictive AUDIT-PREMIUM-TERRA',{exact:true});
  await response.waitFor();
  await response.scrollIntoViewIfNeeded();
  for(const [text,label] of [['AUDIT-PREMIUM-SOL','GPT-6.2 Sol'],['AUDIT-PREMIUM-TERRA','GPT-6.1 Terra'],['AUDIT-PREMIUM-RETURN','GPT-6 Luna']]){
   const reply=premium.getByText('Réponse fictive '+text,{exact:true});
   await reply.waitFor();
   const box=reply.locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
   assert.ok(await box.getByText(label,{exact:true}).isVisible(),'Missing label '+label);
  }
  await screenshot(premium,'05-persistance-bureau');
 });
 assert.equal(errors.length,0,'JavaScript errors');
} catch(e) {if(!results.some(r=>r.status==='FAIL')) results.push({name:'Exécution globale',status:'FAIL',error:String(e)});console.error(e);}
finally{
 if(browser){if(results.some(r=>r.status==='FAIL'))for(const p of browser.contexts().flatMap(c=>c.pages())){console.log('FAILED PAGE',p.url(),(await p.locator('body').innerText()).slice(0,2000));await screenshot(p,'diagnostic-echec-premium');}await browser.close();}
 server.kill();await new Promise(r=>setTimeout(r,400));
 const calls=log.split('\n').filter(l=>l.startsWith('[PREMIUM-MOCK]')).map(l=>JSON.parse(l.slice('[PREMIUM-MOCK] '.length)));
 writeFileSync(join(out,'resultats-premium-navigateur.json'),JSON.stringify({results,errors,blocked:blocked.length,calls},null,2));
 writeFileSync(join(out,'serveur-premium-navigateur.log'),log);
 rmSync(data,{recursive:true,force:true});
 if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
