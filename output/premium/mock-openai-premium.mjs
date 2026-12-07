import assert from 'node:assert/strict';
globalThis.fetch = async (url, opts) => {
 assert.equal(String(url), 'https://api.openai.com/v1/responses', 'External fetch blocked');
 assert.equal(opts?.redirect, 'error');
 const body=JSON.parse(opts.body);
 assert.equal(new Headers(opts.headers).get('authorization'),'Bearer fake-local-premium-not-a-key');
 assert.equal(body.store,false);
 const question=body.input.split("=== NOUVELLE QUESTION DE L'UTILISATEUR ===").at(-1).trim();
 const models = {'AUDIT-PREMIUM-LUNA':'gpt-6-luna','AUDIT-PREMIUM-SOL':'gpt-6.2-sol','AUDIT-PREMIUM-TERRA':'gpt-6.1-terra','AUDIT-PREMIUM-RETURN':'gpt-6-luna','AUDIT-STANDARD-LUNA':'gpt-6-luna'};
 assert.ok(Object.hasOwn(models,question),'Unexpected provider request blocked: '+question);
 assert.equal(body.model,models[question]);
 console.log('[PREMIUM-MOCK]', JSON.stringify({question,model:body.model}));
 return new Response(JSON.stringify({status:'completed', model:body.model, output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({replyText:'Réponse fictive '+question,selectedSourceIndices:[],recommendedPublicationIds:[]})}]}],usage:{input_tokens:50,output_tokens:15,total_tokens:65}}),{status:200,headers:{'content-type':'application/json'}});
};
