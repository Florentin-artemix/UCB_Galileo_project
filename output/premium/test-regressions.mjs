/*
 * Test indépendant : node output/livraison/test-navigateur-local.mjs
 * Prérequis : npm ci, Playwright Core et Chromium autonomes dans le dossier
 * indiqué par BROWSER_DEPS (défaut : /tmp/m1-browser/node_modules).
 * Aucun appel IA externe ; démarrage Express sur base temporaire.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dep = process.env.BROWSER_DEPS || '/tmp/m1-browser/node_modules';
const chromium = require(resolve(dep,'@sparticuz/chromium/build/index.js')).default;
const { chromium: pw } = require(resolve(dep,'playwright-core'));
const out = resolve('output/premium/regression');
const testEmail=process.env.TEST_EMAIL;
const testJbEmail=process.env.TEST_JB_EMAIL;
const testPassphrase=process.env.TEST_PASSWORD;
assert.ok(testEmail&&testJbEmail&&testPassphrase,'Set TEST_EMAIL, TEST_JB_EMAIL and TEST_PASSWORD for the local fixture accounts');
const data = mkdtempSync(join(tmpdir(),'galileo-livraison-'));
const port = process.env.AUDIT_PORT || '4398';
const base = 'http://127.0.0.1:'+port;
const preload = resolve('output/livraison','mock-openai-local.mjs');
const server = spawn(process.execPath,['--import',preload,'--import','tsx','server.ts'],{env:{...process.env,NODE_ENV:'development',PORT:port,DATA_DIR:data,DEMO_MODE:'false',DEMO_ACCOUNT_PASSWORD:testPassphrase,OPENAI_API_KEY:'fake-local-audit-not-a-key',AI_MODEL_DEFAULT:'gpt-6-luna',AI_CUSTOM_BASE_URL:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:'',DEEPGRAM_API_KEY:''},stdio:['ignore','pipe','pipe']});
let log = '';
server.stdout.on('data',v=>{log+=v;});
server.stderr.on('data',v=>{log+=v;});
const result = [];
const errors = [];
const blocked = [];
let browser;
const sparse = process.env.AUDIT_SPARSE === '1';
async function capture(page,name) {
 await page.screenshot({path:join(out,name+'.png'),fullPage:false});
 console.log(name,page.url());
}
async function runCheck(name,test) {
 try { await test(); result.push({name,status:'PASS'}); console.log('PASS',name); } catch(e) {result.push({name,status:'FAIL',error:String(e)}); console.log('FAIL',name,String(e));}
}
try {
  for(let n=0;n<80;n++) {
    try{const r=await fetch(base+'/api/v1/health'); if(r.ok) break;}catch{}
    if(n===79) throw new Error('Local server unavailable: '+log);
    await new Promise(r=>setTimeout(r,250));
  }
  if (sparse) {
    // Reproduce historical extraction with missing pages: do not touch fixture PDF or any actual data.
    const DB = require('better-sqlite3');
    const db = new DB(join(data, 'galileo.db'));
    try {
      db.prepare('DELETE FROM publication_pages WHERE publication_id=? AND page_number NOT IN (1,3)').run('pub-dist-sys');
      assert.deepEqual(db.prepare('SELECT page_number AS n FROM publication_pages WHERE publication_id=? ORDER BY page_number').all('pub-dist-sys').map(r=>r.n),[1,3]);
    } finally { db.close(); }
  }
  browser = await pw.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:')) return route.continue();
    blocked.push(url); return route.abort('blockedbyclient');
  });
  const title='Introduction aux systèmes distribués';
  const target=()=>page.getByText(title,{exact:true}).first();
  const homeRequests=[];
  page.on('request',req=>{if(new URL(req.url()).pathname==='/api/v1/publications')homeRequests.push(req.url());});
  const homeResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/publications');
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await runCheck('Accueil — catalogue limité à trois et total exact affiché',async()=>{
    const r=await homeResponse, params=new URL(r.url()).searchParams, data=await r.json();
    assert.equal(r.status(),200);assert.equal(params.get('limit'),'3');assert.equal(params.get('page'),'1');
    assert.equal(data.items.length,3);assert.ok(data.total>3);
    await page.getByRole('button',{name:'Voir toute la bibliothèque ('+data.total+')',exact:true}).waitFor();
    assert.ok(homeRequests.every(url=>new URL(url).searchParams.get('limit')==='3'));
    console.log('HOME_PAGINATION',JSON.stringify({limit:3,total:data.total,count:data.items.length}));
    await capture(page,'00-accueil-catalogue-limite');
  });
  await page.getByPlaceholder('Titre, auteur ou sujet').fill('distribu');
  await page.getByRole('button',{name:'Rechercher',exact:true}).click();
  await target().waitFor();
  await page.getByRole('button',{name:'TFC',exact:true}).click();
  await page.getByRole('button',{name:/Filtres et tri/}).click();
  await page.getByRole('dialog').getByLabel('Domaine scientifique').selectOption('Informatique');
  await page.getByRole('button',{name:'Appliquer',exact:true}).click();
  await target().waitFor();
  const catalogUrl=page.url();
  console.log('catalogUrl',catalogUrl);
  await runCheck('Catalogue filtré et retour fiche',async()=>{
    assert.ok(catalogUrl.includes('q=distribu'));
    assert.ok(catalogUrl.includes('domain=Informatique'));
    await capture(page,'01-catalogue-filtres');
    await target().click();
    await page.getByRole('button',{name:'Retour à la bibliothèque'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/doc/pub-dist-sys');
    await page.getByRole('button',{name:'Retour à la bibliothèque'}).click();
    await target().waitFor();
    assert.equal(page.url(),catalogUrl);
    assert.equal(await page.getByPlaceholder('Titre, auteur ou sujet').inputValue(),'distribu');
    assert.equal(await page.getByRole('button',{name:'TFC',exact:true}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:/Filtres et tri/}).click();
    assert.equal(await page.getByRole('dialog').getByLabel('Domaine scientifique').inputValue(),'Informatique');
    await page.getByRole('button',{name:'Fermer les filtres'}).click();
    await capture(page,'02-catalogue-retour');
  });
  // Login as the explicitly fictitious seeded member, never a real user.
  await target().click();
  await page.getByRole('button',{name:'Se connecter',exact:true}).first().click();
  await page.getByPlaceholder('Saisir adresse e-mail…').fill(testEmail);
  await page.getByPlaceholder('Saisir mot de passe…').fill(testPassphrase);
  await page.getByRole('button',{name:'Se connecter',exact:true}).last().click();
  await page.getByRole('button',{name:'Lire',exact:true}).waitFor();
  await page.getByRole('button',{name:'Assistant',exact:true}).first().click();
  await page.getByPlaceholder(/Posez une question/).waitFor();
  // First ask unknown question so that clicking a citation later does not destroy state.
  const prompt=()=>page.getByPlaceholder(/Posez une question/);
  async function ask(text) {
    await prompt().fill(text);
    const response = page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/messages'));
    await page.getByRole('button',{name:'Envoyer',exact:true}).click();
    const r=await response; assert.equal(r.status(),201,await r.text());
    return r.json();
  }
  await runCheck('Absence reconnue, réponse simulée sans citation',async()=>{
    const obj=await ask('AUDIT-ABSENCE : Combien de cristaux ZXQ-793 ont été mesurés ?');
    const msg=obj.conversation.messages.filter(m=>m.role==='assistant').at(-1);
    assert.match(msg.content,/extraits fournis ne permettent pas de répondre/);
    assert.equal(msg.sources?.length||0,0);
    await page.getByText(/Les extraits fournis ne permettent pas de répondre/).waitFor();
    await page.waitForTimeout(650);
    await page.getByText(/Les extraits fournis ne permettent pas de répondre/).scrollIntoViewIfNeeded();
    await capture(page,'03-absence-reconnue');
  });
  await runCheck('Citation fictive, vrai pipeline serveur, page exacte',async()=>{
    const obj=await ask('AUDIT-CITATION : Quels algorithmes de consensus Raft et Paxos et quel théorème CAP sont cités ?');
    const msg=obj.conversation.messages.filter(m=>m.role==='assistant').at(-1);
    console.log('saved citation',msg.sources);
    assert.ok(msg.sources?.some(s=>s.publication_id==='pub-dist-sys'&&s.page_number===3));
    await page.getByText(/Le texte de la page 3 indique/).waitFor();
    await page.waitForTimeout(650);
    await page.getByRole('button',{name:'Ouvrir p. 3',exact:true}).last().scrollIntoViewIfNeeded();
    await capture(page,'04-citation-simulee');
    await page.getByRole('button',{name:'Ouvrir p. 3',exact:true}).last().click();
    await page.getByText(sparse ? /^Page 3 (sur [34]|· nombre total inconnu)$/ : 'Page 3 sur 4',{exact:true}).waitFor();
    const u=new URL(page.url());
    assert.equal(u.pathname,'/doc/pub-dist-sys/lire');
    assert.equal(u.searchParams.get('page'),'3');
    await page.getByText(/CHAPITRE 2 : HORLOGES LOGIQUES/).waitFor();
    await capture(page,sparse?'05b-lecteur-page-3-lacunaire':'05-lecteur-page-3');
    if (sparse) {
      await page.getByRole('button',{name:'Page précédente',exact:true}).click();
      await page.getByText(/Aucun texte exploitable extrait pour cette page/).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('page'),'2');
      await capture(page,'06-page-2-lacunaire');
      await page.getByRole('button',{name:'Page suivante',exact:true}).click();
      await page.getByText(/CHAPITRE 2 : HORLOGES LOGIQUES/).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('page'),'3');
    }
  });
  await runCheck('Recommandation — Interroger ce livre crée une seule conversation avec rattachement préalable',async()=>{
    // A fresh browser context with a distinct seeded member without conversations.
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>errors.push(String(e)));
    await p.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:')) return route.continue();
      blocked.push(url);return route.abort('blockedbyclient');
    });
    await p.goto(base,{waitUntil:'domcontentloaded'});
    await p.getByRole('button',{name:'Se connecter',exact:true}).first().click();
    await p.getByPlaceholder('Saisir adresse e-mail…').fill(testJbEmail);
    await p.getByPlaceholder('Saisir mot de passe…').fill(testPassphrase);
    await p.getByRole('button',{name:'Se connecter',exact:true}).last().click();
    await p.getByText('MON ESPACE PERSONNEL',{exact:true}).waitFor();
    await p.getByRole('button',{name:'Assistant',exact:true}).first().click();
    const action=p.getByRole('button',{name:'Interroger ce livre',exact:true}).first();
    await action.waitFor();
    const token=await p.evaluate(()=>localStorage.getItem('galileo_auth_token'));
    const auth={headers:{authorization:'Bearer '+token}};
    const empty=await (await p.request.get(base+'/api/v1/conversations',auth)).json();
    assert.equal(empty.items.length,0);
    const displayedTitle=await action.locator('../..').locator('h4').innerText();
    assert.ok(displayedTitle);
    await action.scrollIntoViewIfNeeded();
    await capture(p,'13-recommandation-sans-conversation');
    const createdResponses=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v1/conversations');
    const messageResponses=p.waitForResponse(r=>r.request().method()==='POST'&&/\/api\/v1\/conversations\/[^/]+\/messages$/.test(new URL(r.url()).pathname));
    await action.click();
    const created=await createdResponses;assert.equal(created.status(),201);
    const createdConversation=(await created.json()).conversation;
    assert.equal(createdConversation.attachedPublications.length,1);
    assert.equal(createdConversation.attachedPublications[0].title,displayedTitle);
    const message=await messageResponses;assert.equal(message.status(),201,await message.text());
    const finalConversation=(await message.json()).conversation;
    assert.equal(finalConversation.id,createdConversation.id);
    assert.equal(finalConversation.mode,'document');
    assert.equal(finalConversation.attachedPublications.length,1);
    assert.equal(finalConversation.attachedPublications[0].title,displayedTitle);
    const userConvs=await (await p.request.get(base+'/api/v1/conversations',auth)).json();
    assert.equal(userConvs.items.length,1);assert.equal(userConvs.items[0].id,createdConversation.id);
    assert.ok(finalConversation.messages.some(m=>m.role==='assistant'&&m.sources?.some(src=>src.publication_id===createdConversation.attachedPublications[0].id)));
    await p.getByText(/Document recommandé correctement attaché/).waitFor();
    await p.waitForTimeout(500);
    await p.getByText(/Document recommandé correctement attaché/).scrollIntoViewIfNeeded();
    await capture(p,'14-recommandation-attachee');
    console.log('RECOMMENDATION',JSON.stringify({title:displayedTitle,conversationCount:userConvs.items.length,mode:finalConversation.mode,publicationId:createdConversation.attachedPublications[0].id}));
  });
  assert.equal(errors.length,0,'Browser page errors');
} catch(e) {
 result.push({name:'Exécution globale',status:'FAIL',error:String(e)}); console.error(e);
} finally {
 console.log('RESULT',JSON.stringify(result));
 console.log('PAGE_ERRORS',JSON.stringify(errors),'BLOCKED',blocked.length);
 if(browser) { if(result.some(r=>r.status==='FAIL')) { for(const p of browser.contexts().flatMap(c=>c.pages())) { console.log('FAILED PAGE',p.url(),(await p.locator('body').innerText()).slice(0,1500)); await p.screenshot({path:join(out,'diagnostic-echec.png')}); } } await browser.close(); }
 server.kill();
 await new Promise(r=>setTimeout(r,400));
 writeFileSync(join(out,sparse?'resultats-navigateur-lacunaire.json':'resultats-navigateur.json'),JSON.stringify({result,errors,externalRequestsBlocked:blocked.length,mockCalls:log.split('\n').filter(l=>l.startsWith('[AUDIT-OPENAI-MOCK]')).map(l=>JSON.parse(l.slice('[AUDIT-OPENAI-MOCK] '.length)))},null,2));
 writeFileSync(join(out,sparse?'serveur-mock-lacunaire.log':'serveur-mock.log'),log);
 rmSync(data,{recursive:true,force:true});
 if(result.some(r=>r.status==='FAIL')) process.exitCode=1;
}
