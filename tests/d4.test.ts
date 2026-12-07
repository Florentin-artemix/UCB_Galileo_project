import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'galileo-d4-test-'));
process.env.DATA_DIR=temp;
process.env.OPENAI_API_KEY='fake-d4-test';
process.env.AI_MODEL_DEFAULT='gpt-6-luna';
const { db, initDatabase } = await import('../src/server/db.js');
const { initCatalogSearch, searchPublishedCatalog, shortlistCatalogIds, shortlistPublishedPages } = await import('../src/server/catalogSearch.js');
const { runNativeAcademicAssistant } = await import('../src/server/aiProvider.js');
initDatabase();
const insert=db.prepare("INSERT INTO publications(id,title,work_type,author_name,faculty,department,domain,abstract,status,created_at,updated_at) VALUES(?,?,'MEMOIRE','Test Fictif','Sciences','Informatique',?,?,?,'2026-01-01','2026-01-01')");
const insertPage=db.prepare("INSERT INTO publication_pages(id,publication_id,page_number,section_label,content,created_at) VALUES(?,?,?,? ,?,'2026-01-01')");
const id='d4-fixture';
insert.run(id,'Étude des réseaux quasar','Informatique','Recherche factice','publié');
insertPage.run(id+'-1',id,1,'Intro','Introduction fictive');
insertPage.run(id+'-3',id,3,'Résultat','Le réseau quasar fictif fonctionne à 42 unités.');
insert.run('d4-private','Réseau quasar interdit','Informatique','Recherche fictive','en_attente_validation');
insertPage.run('d4-private-page','d4-private',3,'Résultat','Quasar secret de test.');
for(let i=0;i<50;i++) insert.run('d4-page-'+i, 'Sujet fictif pagination '+i, 'Méthodologie','Notice artificielle','publié');
const typed=(v: ReturnType<typeof searchPublishedCatalog>)=>v as {items:{id:string;page_count:number}[];total:number;page?:number;pages?:number};
test('termes répartis, accents, filtres, numéro physique et statut',()=>{
  const found=typed(searchPublishedCatalog(db,{q:'etude reseaux QUASAR',domain:'Informatique'}));
  assert.deepEqual(found.items.map(x=>x.id),[id]);
  assert.equal(found.items[0].page_count,3);
  assert.equal(searchPublishedCatalog(db,{q:'reseau quasar',domain:'Méthodologie'}).total,0);
  assert.ok(!shortlistCatalogIds(db,'réseau quasar').includes('d4-private'));
  assert.ok(!shortlistPublishedPages(db,'quasar').some(x=>x.publication_id==='d4-private'));
  assert.equal(searchPublishedCatalog(db,{q:'""* OR [x]'}).total,0);
});
test('pagination réelle, total stable, ordre et clamp',()=>{
  const first=typed(searchPublishedCatalog(db,{q:'pagination',sort:'title',limit:24,page:1}));
  const second=typed(searchPublishedCatalog(db,{q:'pagination',sort:'title',limit:24,page:2}));
  const end=typed(searchPublishedCatalog(db,{q:'pagination',sort:'title',limit:24,page:999}));
  assert.equal(first.total,50); assert.equal(first.items.length,24); assert.equal(second.items.length,24);
  assert.equal(end.page,3); assert.equal(end.items.length,2);
  assert.equal(new Set([...first.items,...second.items,...end.items].map(x=>x.id)).size,50);
});
test('triggers synchronisés, publication et index idempotent',()=>{
  db.prepare("UPDATE publications SET title='Nouvelle notice spectrale' WHERE id=?").run(id);
  assert.equal(searchPublishedCatalog(db,{q:'spectrale'}).total,1);
  db.prepare("UPDATE publications SET status='rejeté' WHERE id=?").run(id);
  assert.equal(searchPublishedCatalog(db,{q:'spectrale'}).total,0);
  db.prepare("UPDATE publications SET title='Étude des réseaux quasar', status='publié' WHERE id=?").run(id);
  db.prepare("UPDATE publication_pages SET content='Le réseau quasar fictif fonctionne à 42 unités. balise uniquezeta' WHERE id=?").run(id+'-3');
  assert.ok(shortlistPublishedPages(db,'uniquezeta').some(x=>x.publication_id===id&&x.page_number===3));
  db.prepare("DELETE FROM publications WHERE id='d4-page-0'").run();
  assert.equal(searchPublishedCatalog(db,{q:'pagination'}).total,49);
  initCatalogSearch(db);
  assert.equal(searchPublishedCatalog(db,{q:'etude reseaux quasar'}).total,1);
});
test('assistant borné, recall dans catalogue et références intactes (mock sans réseau)',async()=>{
  let capture='';
  const savedFetch=globalThis.fetch;
  globalThis.fetch=(async (url:string|URL|Request, opts?:RequestInit)=>{
    assert.equal(String(url),'https://api.openai.com/v1/responses');
    capture=JSON.parse(String(opts?.body)).input;
    const match=capture.match(/\[SOURCE_(\d+)\][^\n]*ID: d4-fixture[^\n]*Page 3/);
    assert.ok(match,'l’extrait physique de la page 3 doit être transmis');
    return new Response(JSON.stringify({
      status:'completed',model:'gpt-6-luna',
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({replyText:'Valeur fictive de 42.',selectedSourceIndices:[Number(match[1])],recommendedPublicationIds:['d4-private','invalid']})}]}]
    }),{status:200});
  }) as typeof fetch;
  try {
    const out=await runNativeAcademicAssistant({conversationId:'conv-no-attachments-d4',userMessage:'Quelle valeur donne le réseau quasar ?'});
    assert.ok(capture.includes('42 unités'));
    assert.ok(capture.includes('SÉLECTION DE NOTICES PERTINENTES'));
    assert.ok(!capture.includes('Quasar secret de test'));
    assert.ok(capture.length<80_000);
    assert.deepEqual(out.sources.map(x=>[x.publicationId,x.pageNumber]),[[id,3]]);
    assert.equal(out.suggestedPublications.length,0);
  } finally { globalThis.fetch=savedFetch; }
});
test.after(()=>{db.close();fs.rmSync(temp,{recursive:true,force:true});});
