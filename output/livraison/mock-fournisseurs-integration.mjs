// Test-only preload. All external server fetch requests are either simulated here or blocked.
import assert from 'node:assert/strict';
globalThis.fetch = async (raw, opts) => {
  const url = new URL(String(raw));
  assert.equal(url.origin, 'https://api.deepgram.com', 'External provider request blocked');
  assert.equal(new Headers(opts.headers).get('authorization'),'Token fake-local-audit-deepgram');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.method,'POST');
  if(url.pathname==='/v1/auth/grant') return new Response(JSON.stringify({access_token:'mock-local-grant',expires_in:60}),{status:200,headers:{'content-type':'application/json'}});
  assert.ok(['/v1/speak','/v2/speak'].includes(url.pathname));
  const {text}=JSON.parse(opts.body);
  assert.equal(typeof text,'string');
  console.log('[AUDIT-DEEPGRAM-MOCK]',JSON.stringify({normalizedCharacters:Array.from(text).length}));
  return new Response(Uint8Array.from([73,68,51,0,0,0,0,0]),{status:200,headers:{'content-type':'audio/mpeg'}});
};
