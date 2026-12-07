// Offline reproducible benchmark: no provider traffic, only fictional publications in a temp DB.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-d4-bench-'));
process.env.DATA_DIR = temp;
process.env.OPENAI_API_KEY = 'not-a-real-key';
process.env.AI_MODEL_DEFAULT = 'gpt-6-luna';
const { db, initDatabase } = await import('../src/server/db.js');
const { runNativeAcademicAssistant } = await import('../src/server/aiProvider.js');
try {
  initDatabase();
  const count = 2000;
  const date = '2026-01-01T00:00:00.000Z';
  const insert = db.prepare("INSERT INTO publications(id,title,work_type,author_name,faculty,department,domain,abstract,status,created_at,updated_at) VALUES(?,?,'MEMOIRE','Fictif Test','Sciences','Informatique','Informatique',?,'publié',?,?)");
  const insertPage = db.prepare("INSERT INTO publication_pages(id,publication_id,page_number,section_label,content,created_at) VALUES(?,?,?,'Fictif',?,?)");
  db.transaction(() => {
    for (let i = 0; i < count; i++) {
      const id = 'd4-bench-' + i;
      const title = i === count - 1 ? 'Algorithme de réseaux quasar' : 'Notice de recherche fictive ' + i;
      const summary = ('Évaluation académique fictive. '.repeat(20)) + (i === count - 1 ? 'Analyse du quasar à réseau.' : 'Données ordinaires.');
      insert.run(id,title,summary,date,date);
      for (let p = 1; p <= 4; p++) {
        insertPage.run(id+'-'+p,id,p,('Corpus local fictif pour mesure des recherches. '.repeat(30)) + (i === count - 1 && p === 3 ? ' Résultat du quasar à réseau : valeur fictive 42.' : ''),date);
      }
    }
  })();
  const baselineStmt = db.prepare("SELECT p.*, (SELECT COUNT(*) FROM publication_pages pp WHERE pp.publication_id=p.id) as page_count FROM publications p WHERE p.status='publié' AND (p.title LIKE ? OR p.author_name LIKE ? OR p.abstract LIKE ? OR p.department LIKE ? OR p.domain LIKE ?) ORDER BY p.created_at DESC");
  const oldSearch = (q: string) => baselineStmt.all(...Array(5).fill('%'+q+'%'));
  let find: (q:string) => {items: unknown[];total:number} = (q) => {const items = oldSearch(q);return {items,total:items.length};};
  try {
    // Dynamic path for pre-change run with the unindexed original source tree.
    const moduleName = '../src/server/catalogSearch.js';
    const m = await import(moduleName);
    m.initCatalogSearch(db);
    find = (q) => m.searchPublishedCatalog(db, {q, limit:24, page:1});
  } catch (e: any) {
    if (e?.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  }
  const trials = [ 'reseaux quasar', 'quasar', 'notice', 'algorithme réseaux' ];
  for (const q of trials) {
    const n=10;
    const t=performance.now();
    for (let i=0;i<n;i++) find(q);
    const elapsed=(performance.now()-t)/n;
    const result=find(q);
    console.log(JSON.stringify({q,ms:Number(elapsed.toFixed(2)),total:result.total,items:result.items.length,responseBytes:Buffer.byteLength(JSON.stringify(result)),firstId:(result.items[0] as any)?.id}));
  }
  let context='';
  globalThis.fetch = (async (url: string | URL | Request, options?: RequestInit) => {
    if (String(url)!=='https://api.openai.com/v1/responses') throw Error('unexpected external URL blocked');
    context = JSON.parse(String(options?.body)).input;
    const data = {replyText:'Réponse fictive avec sources simulées.',selectedSourceIndices:[0],recommendedPublicationIds:['d4-bench-'+(count-1)]};
    return new Response(JSON.stringify({status:'completed',model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]}),{status:200});
  }) as typeof fetch;
  const start=performance.now();
  const result = await runNativeAcademicAssistant({conversationId:'conv-bench-none',userMessage:'Quelle valeur fictive donne le réseau quasar ?'});
  console.log(JSON.stringify({assistantInputChars:context.length,assistantInputBytes:Buffer.byteLength(context),milliseconds:Number((performance.now()-start).toFixed(1)),containsRelevantMarker:context.includes('Résultat du quasar à réseau : valeur fictive 42'),source:result.sources.map(s=>({id:s.publicationId,page:s.pageNumber})),recommendations:result.suggestedPublications.map(s=>s.id)}));
} finally {
  db.close();
  fs.rmSync(temp,{recursive:true,force:true});
}
