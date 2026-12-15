const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createGateway } = require('../gateway.cjs');

test('offline queue survives restart, scopes access and retries a lost acknowledgement once', async t => {
  const dir = mkdtempSync(join(tmpdir(),'counter-test-'));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const config = { file:join(dir,'test.sqlite'), api:'http://localhost:5000', publicKey, version:'test',status:()=>{},
    safeStorage:{isEncryptionAvailable:()=>true, encryptString:s=>Buffer.from(s), decryptString:b=>b.toString()} };
  const original = global.fetch;
  let gateway = createGateway(config);
  t.after(()=>{global.fetch=original;gateway.close();rmSync(dir,{recursive:true,force:true});});
  let online=true;
  const events = [];
  global.fetch = async (url,init) => {
    if (!online) throw Error('offline');
    if (url.pathname.endsWith('/lease')) {
      const now=Date.now();
      const payload=JSON.stringify({adminId:'a',venueId:'v',machine:JSON.parse(init.body).machine,issued:now,expires:now+60000});
      return Response.json({payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')});
    }
    if (url.pathname.endsWith('/expenses')) return Response.json([]);
    if (url.pathname.endsWith('/sync')) {
      const {event}=JSON.parse(init.body);
      events.push(event.id);
      if (events.length===1) throw Error('lost response');
      return Response.json({id:event.id,duplicate:true});
    }
    return Response.json({admin:{id:'a',email:'a@example.org',permissions:['shift:operate','reports:center_view']},
      center:{id:'v'},stations:[],billingSlips:[],products:[],kpis:{}});
  };
  const get=path=>gateway.run(path,'Bearer a','GET');
  assert.equal((await get('dashboard')).status,200);
  online=false;
  assert.equal((await gateway.run('expenses','Bearer a','POST','{"amountPaise":1500}')).status,200);
  gateway.close();
  gateway=createGateway(config);
  assert.equal((await gateway.run('dashboard','Bearer b','GET')).status,503);
  assert.equal((await (await get('expenses')).json())[0].amountPaise,1500);
  assert.equal((await (await get('reports?from=2020-01-01&to=2100-01-01')).json()).expensesPaise,1500);
  online=true;
  gateway.retry();
  await get('dashboard');
  await get('dashboard');
  await get('dashboard');
  assert.equal(events.length,2);
  assert.equal(events[0],events[1]);
  await gateway.run('logout','Bearer a','POST');
  online=false;
  assert.equal((await get('dashboard')).status,503);
});
