import assert from 'node:assert/strict';
const root=process.env.TEST_URL||'http://127.0.0.1:4376';
const email=process.env.TEST_EMAIL;
const testPassphrase=process.env.TEST_PASSWORD;
assert.ok(email&&testPassphrase,'Set TEST_EMAIL and TEST_PASSWORD for the local fixture account');
const login=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:testPassphrase})});
assert.equal(login.status,200); const token=(await login.json()).token;
const resource=root+'/api/v1/publications/pub-dist-sys/file';
const headers={authorization:'Bearer '+token};
assert.equal((await fetch(resource,{headers:{range:'bytes=0-9'}})).status,401);
const full=await fetch(resource,{headers}); assert.equal(full.status,200); const all=Buffer.from(await full.arrayBuffer()); assert.equal(+full.headers.get('content-length'),all.length); assert.ok(all.subarray(0,4).equals(Buffer.from('%PDF'))); console.log('full',all.length);
for(const [range,start,end] of [['bytes=0-9',0,9],['bytes=10-',10,all.length-1],['bytes=-10',all.length-10,all.length-1]]) {
 const r=await fetch(resource,{headers:{...headers,range}}); assert.equal(r.status,206); assert.equal(r.headers.get('content-range'),`bytes ${start}-${end}/${all.length}`); assert.equal(+r.headers.get('content-length'),end-start+1); assert.deepEqual(Buffer.from(await r.arrayBuffer()),all.subarray(start,end+1)); console.log(range,'206',end-start+1,'octets');
}
const bad=await fetch(resource,{headers:{...headers,range:'bytes=9999999-'}}); assert.equal(bad.status,416); assert.equal(bad.headers.get('content-range'),`bytes */${all.length}`);
const head=await fetch(resource,{method:'HEAD',headers}); assert.equal(head.status,200); assert.equal(+head.headers.get('content-length'),all.length); assert.equal((await head.arrayBuffer()).byteLength,0);
console.log('anonymous 401, invalid 416, HEAD 200 no body');
