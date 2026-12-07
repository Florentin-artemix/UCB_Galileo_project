import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// No request ever reaches an external API. All provider responses are fixtures.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-m1-test-'));
process.env.DATA_DIR = dir;
process.env.OPENAI_API_KEY = 'fake-test-only';
process.env.AI_MODEL_DEFAULT = 'gpt-6-luna';
delete process.env.AI_CUSTOM_BASE_URL;
const { db, initDatabase, migrateAISettings, encryptApiKey } = await import('../src/server/db.js');
const { AIProviderFactory, getActiveAIProviderConfig, getRecentAIUsageSummary, validateExternalEndpointUrl, runNativeAcademicAssistant } = await import('../src/server/aiProvider.js');
const { extractMetadataFromPdf } = await import('../src/server/pdfExtractor.js');
const { buildRealPdfBuffer } = await import('../src/server/pdfGenerator.js');
initDatabase();

const actualFetch = globalThis.fetch;
const calls: { url: string; body: any; auth: string | null }[] = [];
const mock = (status: number, payload: unknown) => {
  globalThis.fetch = (async (url: string | URL | Request, opts?: RequestInit) => {
    const u = String(url);
    assert.equal(u, 'https://api.openai.com/v1/responses');
    assert.equal(opts?.redirect, 'error');
    calls.push({url:u, body:JSON.parse(String(opts?.body)), auth:new Headers(opts?.headers).get('Authorization')});
    return new Response(JSON.stringify(payload), {status, headers:{'content-type':'application/json'}});
  }) as typeof fetch;
};
const sample = {replyText:'Réponse vérifiée', selectedSourceIndices:[0], recommendedPublicationIds:[]};
const complete = (data: unknown) => ({
  status:'completed', model:'gpt-6-luna', output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}],
  usage:{input_tokens:100,output_tokens:30,total_tokens:130,input_tokens_details:{cached_tokens:20},output_tokens_details:{reasoning_tokens:10}}
});
const generate = () => AIProviderFactory.create().provider.generateResponse({systemPrompt:'Test',userPrompt:'Test',candidateSources:[]});
test('migration idempotente, conservation des données et suppression de la clé Gemini', () => {
  const before = db.prepare('SELECT COUNT(*) n FROM users').get();
  db.prepare("UPDATE ai_settings SET provider_code='GEMINI', model='gemini-flash-latest', api_key_encrypted=?, base_url='https://legacy.invalid' WHERE is_active=1").run(encryptApiKey('old-gemini-test'));
  migrateAISettings();
  const row = db.prepare('SELECT * FROM ai_settings WHERE is_active=1').get() as any;
  assert.equal(row.provider_code,'OPENAI'); assert.equal(row.model,'gpt-6-luna'); assert.equal(row.api_key_encrypted,''); assert.equal(row.base_url,null);
  migrateAISettings(); assert.deepEqual(db.prepare('SELECT * FROM ai_settings WHERE is_active=1').get(),row);
  assert.deepEqual(db.prepare('SELECT COUNT(*) n FROM users').get(),before);
  db.prepare("UPDATE ai_settings SET api_key_encrypted=? WHERE is_active=1").run(encryptApiKey('old-openai-test'));
  assert.equal(getActiveAIProviderConfig().apiKey,'fake-test-only');
});
test('réponse structurée, clés et endpoint officiels, mesures', async () => {
  mock(200,complete(sample)); const out=await generate();
  assert.equal(out.replyText,sample.replyText); assert.equal(out.usage?.totalTokens,130);
  assert.equal(calls.at(-1)?.auth,'Bearer fake-test-only');
  assert.equal(calls.at(-1)?.body.model,'gpt-6-luna');
  assert.equal(calls.at(-1)?.body.store,false);
  assert.equal(calls.at(-1)?.body.reasoning.effort,'low');
  assert.equal(calls.at(-1)?.body.text.format.strict,true);
  assert.ok(getRecentAIUsageSummary().totalTokens>=130);
});
test('réponse incomplète même si JSON valide, refus et JSON invalide', async () => {
  mock(200,{...complete(sample), status:'incomplete'});
  await assert.rejects(generate(),{code:'OPENAI_INCOMPLETE_RESPONSE'});
  mock(200,{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'refus'}]}]});
  await assert.rejects(generate(),{code:'OPENAI_REFUSAL'});
  mock(200,{status:'completed',output_text:'{broken'});
  await assert.rejects(generate(),{code:'OPENAI_INVALID_STRUCTURED_OUTPUT'});
  mock(200,complete({replyText:''}));
  await assert.rejects(generate(),{code:'OPENAI_SCHEMA_VALIDATION_FAILED'});
});
test('401, quota 429 non réessayé, 503 réessayé une fois', async () => {
  mock(401,{error:{code:'invalid_api_key'}}); await assert.rejects(generate(),{code:'OPENAI_AUTH_ERROR'});
  mock(429,{error:{code:'insufficient_quota'}}); let n=calls.length;
  await assert.rejects(generate(),{code:'OPENAI_QUOTA_EXCEEDED'}); assert.equal(calls.length-n,1);
  mock(503,{error:{message:'unavailable'}}); n=calls.length;
  await assert.rejects(generate(),{code:'OPENAI_SERVER_ERROR'}); assert.equal(calls.length-n,2);
});
test('timeout et test de connexion strict', async () => {
  globalThis.fetch = (async () => { throw new DOMException('Timeout', 'TimeoutError'); }) as typeof fetch;
  await assert.rejects(generate(),{code:'OPENAI_TIMEOUT'});
  mock(200,complete({status:'NO'}));
  assert.equal((await AIProviderFactory.create().provider.testConnection()).ok,false);
  mock(200,complete({status:'OK'}));
  assert.equal((await AIProviderFactory.create().provider.testConnection()).ok,true);
});
test('clé manquante et endpoint non autorisé', async () => {
  delete process.env.OPENAI_API_KEY;
  db.prepare("UPDATE ai_settings SET api_key_encrypted='' WHERE is_active=1").run();
  await assert.rejects(generate(),{code:'OPENAI_API_KEY_MISSING'});
  assert.throws(()=>validateExternalEndpointUrl('https://example.invalid/v1'),{code:'CUSTOM_ENDPOINT_NOT_APPROVED'});
  assert.throws(()=>validateExternalEndpointUrl('https://127.0.0.1/v1'),{code:'BLOCKED_ENDPOINT_URL'});
  process.env.OPENAI_API_KEY='fake-test-only';
});
test('citations et recommandations inconnues éliminées', async () => {
  mock(200,complete({replyText:'Test',selectedSourceIndices:[-1,99999,0.5],recommendedPublicationIds:['invalid-document']}));
  const conv=db.prepare('SELECT id FROM conversations LIMIT 1').get() as {id:string};
  const result=await runNativeAcademicAssistant({conversationId:conv.id,userMessage:'Explique le sujet'});
  assert.equal(result.sources.length,0); assert.equal(result.suggestedPublications.length,0);
});
test('absence de preuve, exclusion de la pseudo-page et consigne bornée', async () => {
  const conv = 'conv-demo-1';
  const pub = 'pub-dist-sys';
  const now = new Date().toISOString();
  db.prepare('INSERT INTO publication_pages (id,publication_id,page_number,section_label,content,created_at) VALUES (?,?,?,?,?,?)').run('audit-fake-metadata',pub,99,'Métadonnées déposées','ZXQ-PSEUDO-PAGE',now);
  mock(200,complete({replyText:'Je ne trouve pas la réponse dans les extraits consultés.',selectedSourceIndices:[],recommendedPublicationIds:[]}));
  try {
    const result=await runNativeAcademicAssistant({conversationId:conv,userMessage:'ZXQ-PSEUDO-PAGE?'});
    assert.match(calls.at(-1)?.body.instructions,/Si les extraits fournis ne permettent pas de répondre/);
    assert.doesNotMatch(calls.at(-1)?.body.input.split('=== NOUVELLE QUESTION')[0],/ZXQ-PSEUDO-PAGE/);
    assert.match(result.replyText,/Limite documentaire/);
    assert.equal(result.sources.length,0);
  } finally {db.prepare('DELETE FROM publication_pages WHERE id=?').run('audit-fake-metadata');}
});
test('comptes de démonstration refusés en production sans altérer les données', async () => {
  const {loadUserById}=await import('../src/server/auth.js');
  const old=process.env.NODE_ENV;
  try {
    process.env.NODE_ENV='development'; assert.ok(loadUserById('user-admin')?.isDemo);
    process.env.NODE_ENV='production'; assert.equal(loadUserById('user-admin'),null);
    assert.equal((db.prepare('SELECT is_demo FROM users WHERE id=?').get('user-admin') as {is_demo:number}).is_demo,1);
  } finally { if(old===undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV=old; }
});
test('PDF : enrichissement et repli local sans Gemini', async () => {
  const buffer=buildRealPdfBuffer([{pageNumber:1,sectionLabel:'Introduction',lines:['Titre : Etude des systèmes distribués','Auteur : Jean Test','Ce document académique analyse les systèmes distribués et leurs protocoles.']}]);
  mock(200,complete({title:'Étude vérifiée',workType:null,authorName:null,promoterName:null,faculty:null,department:null,academicYear:null,domain:null,abstract:'Résumé vérifié.'}));
  const enriched=await extractMetadataFromPdf(buffer,'document.pdf');
  assert.equal(enriched.extractionMethod,'EXTRACTION_AUTOMATIQUE_IA_OPENAI');
  assert.equal(enriched.title,'Étude vérifiée'); assert.equal(enriched.pages.length,1);
  mock(401,{error:{code:'invalid_api_key'}});
  const fallback=await extractMetadataFromPdf(buffer,'document.pdf');
  assert.equal(fallback.extractionMethod,'EXTRACTION_AUTOMATIQUE_LOCALE_GALILEO'); assert.equal(fallback.pages.length,1);
});
test.after(()=>{globalThis.fetch=actualFetch;db.close();fs.rmSync(dir,{recursive:true,force:true});});
