// Test-only preload. Never use in production. No outgoing network is allowed via fetch.
import assert from 'node:assert/strict';
globalThis.fetch = async (url, opts) => {
  assert.equal(String(url), 'https://api.openai.com/v1/responses', 'External fetch blocked');
  assert.equal(opts?.redirect, 'error');
  const body = JSON.parse(opts.body);
  assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer fake-local-audit-not-a-key');
  assert.equal(body.text.format.name, 'galileo_academic_assistant_response');
  assert.equal(body.store, false);
  const question = body.input.split('=== NOUVELLE QUESTION DE L\'UTILISATEUR ===').at(-1);
  let result, target, documentTitle = null, publicationId = null;
  if (question.includes('AUDIT-CITATION')) {
    const index = body.input.match(/\[SOURCE_(\d+)\][^\n]*ID: pub-dist-sys[^\n]*Page 3\b/);
    assert.ok(index, 'Expected attached fictitious document, page 3, in real request');
    assert.ok(body.input.includes('Raft et Paxos'));
    target = Number(index[1]);
    result = {replyText:'Le texte de la page 3 indique que Raft et Paxos assurent la réplication tant qu’un quorum demeure opérationnel. (Simulation documentaire)', selectedSourceIndices:[target], recommendedPublicationIds:[]};
  } else if (question.includes('AUDIT-ABSENCE')) {
    assert.ok(!body.input.split('=== NOUVELLE QUESTION DE L\'UTILISATEUR ===')[0].includes('cristaux ZXQ-793'), 'Fictitious answer unexpectedly in supplied context');
    result = {replyText:'Les extraits fournis ne permettent pas de répondre à cette question. Je ne peux pas confirmer cette information à partir des sources disponibles. (Simulation documentaire)', selectedSourceIndices:[], recommendedPublicationIds:[]};
  } else if (question.includes('Explique-moi le contenu, la problématique et les points clés du document «')) {
    documentTitle = question.match(/document « (.+) »/u)?.[1];
    assert.ok(documentTitle);
    assert.ok(body.input.includes('EXTRAITS PAGINÉS DES DOCUMENTS (MODE DOCUMENT ATTACHÉ)'), 'Recommendation must send a DOCUMENT ATTACHÉ prompt');
    const docLines=[...body.input.matchAll(/\[SOURCE_(\d+)\] \(DOCUMENT ATTACHÉ — ID: ([^)]+)\) Travail : "([^"]+)"[^\n]*Page (\d+)/g)];
    const match=docLines.find(m=>m[3]===documentTitle);
    assert.ok(match, 'Recommended publication is attached and represented by retrieved excerpts');
    target=Number(match[1]);publicationId=match[2];
    result={replyText:'Document recommandé correctement attaché. (Simulation documentaire)',selectedSourceIndices:[target],recommendedPublicationIds:[]};
  } else throw new Error('Unexpected provider request blocked');
  console.log('[AUDIT-OPENAI-MOCK]', JSON.stringify({question:question.trim(), model:body.model, strictSchema:body.text.format.strict, sourceIndex:target ?? null, documentTitle, publicationId, documentMode:body.input.includes('EXTRAITS PAGINÉS DES DOCUMENTS (MODE DOCUMENT ATTACHÉ)'), selectedSourceIndices:result.selectedSourceIndices, groundingInstruction:body.instructions.split('\n').filter(line=>/extraits|RÈGLE CRUCIALE|N.invente/i.test(line))}));
  return new Response(JSON.stringify({status:'completed',model:'gpt-6-luna',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}],usage:{input_tokens:50,output_tokens:15,total_tokens:65}}),{status:200,headers:{'content-type':'application/json'}});
};
