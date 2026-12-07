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
const out = resolve('output/d2');
const testEmail=process.env.TEST_EMAIL;
const testPassphrase=process.env.TEST_PASSWORD;
assert.ok(testEmail&&testPassphrase,'Set TEST_EMAIL and TEST_PASSWORD for the local fixture account');
const data=mkdtempSync(join(tmpdir(),'galileo-livraison-'));
const port = process.env.AUDIT_PORT || '4413';
const base = 'http://127.0.0.1:'+port;
const preload = resolve(out,'mock-openai-local.mjs');
const server = spawn(process.execPath,['--import',preload,'--import','tsx','server.ts'],{env:{...process.env,NODE_ENV:'development',PORT:port,DATA_DIR:data,DEMO_MODE:'false',DEMO_ACCOUNT_PASSWORD:testPassphrase,OPENAI_API_KEY:'fake-local-audit-not-a-key',AI_MODEL_DEFAULT:'gpt-6-luna',AI_CUSTOM_BASE_URL:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:'',DEEPGRAM_API_KEY:''},stdio:['ignore','pipe','pipe']});
let log = '';
server.stdout.on('data',v=>{log+=v;});
server.stderr.on('data',v=>{log+=v;});
const result = [];
const errors = [];
const blocked = [];
let browser;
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
  await page.goto(base,{waitUntil:'domcontentloaded'});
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
    await page.getByText('Page 3 sur 4',{exact:true}).waitFor();
    const u=new URL(page.url());
    assert.equal(u.pathname,'/doc/pub-dist-sys/lire');
    assert.equal(u.searchParams.get('page'),'3');
    await page.getByText(/CHAPITRE 2 : HORLOGES LOGIQUES/).waitFor();
    await capture(page,'05-lecteur-page-3');
    // Increase zoom and check the computed pixel font size rather than just its badge.
    const text = page.locator('article div.whitespace-pre-line');
    const before = await text.evaluate(el=>getComputedStyle(el).fontSize);
    await page.getByRole('button',{name:'Augmenter le zoom'}).click();
    assert.notEqual(await text.evaluate(el=>getComputedStyle(el).fontSize),before);
    await page.getByRole('spinbutton',{name:'Aller à la page'}).fill('2');
    await page.getByRole('button',{name:'Aller',exact:true}).click();
    await page.getByText('Page 2 sur 4',{exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('page'),'2');
    await page.getByRole('button',{name:'Flux PDF original'}).click();
    const iframe = page.locator('iframe');
    assert.match(await iframe.getAttribute('src'),/#page=2&zoom=110$/);
    await page.getByRole('button',{name:'Lecture paginée'}).click();
    await page.getByText('Page 2 sur 4',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Retour à l’assistant'}).click();
    await page.getByText(/Le texte de la page 3 indique/).waitFor();
    const citation = page.getByRole('button',{name:'Ouvrir p. 3',exact:true}).last();
    await citation.scrollIntoViewIfNeeded();
    await page.getByText('Voir l’extrait cité',{exact:true}).last().click();
    assert.ok(await page.locator('blockquote').last().isVisible());
    await capture(page,'06-extrait-cite');
    // Simulate a legacy publication with no extracted page 2.
    await page.route('**/api/v1/publications/pub-dist-sys',async route=>{
      const response=await route.fetch();
      const obj=await response.json();
      obj.pages=obj.pages.filter(p=>p.page_number!==2);
      await route.fulfill({response,json:obj});
    });
    await citation.click();
    await page.getByText('Page 3 sur 4',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Page précédente'}).click();
    await page.getByText(/Aucun texte exploitable extrait pour cette page/).waitFor();
    assert.equal(await page.locator('article').getByText('Page 2',{exact:true}).count(),1);
    assert.equal(await page.locator('article').getByText(/CHAPITRE 2 : HORLOGES LOGIQUES/).count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await capture(page,'07-page-vide');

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
 writeFileSync(join(out,'resultats-navigateur.json'),JSON.stringify({result,errors,externalRequestsBlocked:blocked.length,mockCalls:log.split('\n').filter(l=>l.startsWith('[AUDIT-OPENAI-MOCK]')).map(l=>JSON.parse(l.slice('[AUDIT-OPENAI-MOCK] '.length)))},null,2));
 writeFileSync(join(out,'serveur-mock.log'),log);
 rmSync(data,{recursive:true,force:true});
 if(result.some(r=>r.status==='FAIL')) process.exitCode=1;
}
