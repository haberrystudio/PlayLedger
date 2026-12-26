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
  assert.equal(events.length,1);
  gateway.retry();
  await get('dashboard');
  await get('dashboard');
  assert.equal(events.length,2);
  assert.equal(events[0],events[1]);
  await gateway.run('logout','Bearer a','POST');
  online=false;
  assert.equal((await get('dashboard')).status,503);
});


test('service outage, ordered automatic replay, conflict and retry without losing cash', async t => {
  const { setTimeout: delay } = require('node:timers/promises');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const original = global.fetch;
  let message, online=true, conflict=true;
  const events = [];
  const gateway = createGateway({ file:':memory:', api:'http://localhost:5000', publicKey,
    version:'test',status:s=>{message=s;},safeStorage:{
      isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()} });
  t.after(()=>{gateway.close();global.fetch=original;});
  const read=()=>gateway.run('dashboard','Bearer a','GET');
  const post=(path,body)=>gateway.run(path,'Bearer a','POST',JSON.stringify(body));
  global.fetch = async (url,init) => {
    if (!online) return new Response(null,{status:503});
    if (url.pathname.endsWith('/lease')) {
      const issued=Date.now();
      const payload=JSON.stringify({adminId:'a',venueId:'v',machine:gateway.machine,issued,expires:issued+60000});
      return Response.json({payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')});
    }
    if (url.pathname.endsWith('/sync')) {
      const {event}=JSON.parse(init.body);
      if (conflict && event.path.endsWith('/settle')) return Response.json({message:'Review payment'},{status:409});
      events.push(event);
      return Response.json({id:event.id});
    }
    return Response.json({admin:{id:'a',email:'a@example.org',permissions:['session:operate','billing:collect']},
      center:{id:'v'},stations:[{id:'s',status:'occupied',sessions:[{id:'play',status:'active',
        startedAt:'2020-01-01',totalPausedSeconds:0,pauseLogs:[]}]}],
      activeSessions:[],recentSessions:[],products:[],kpis:{todayRevenueInr:0},
      billingSlips:[{id:'b',paymentStatus:'awaiting_payment',totalPaise:1500,totalInr:15,paidPaise:0,issuedAt:'2020-01-01'}]});
  };
  assert.ok((await read()).ok);
  online=false;
  assert.ok((await post('sessions/play/pause',{})).ok);
  assert.ok((await post('sessions/play/resume',{})).ok);
  const tender=(method,amountPaise)=>post('bills/b/payments',{payments:[{method,amountPaise}]});
  assert.equal((await tender('cash',800)).status,409);
  assert.equal((await tender('upi',1500)).status,409);
  assert.ok((await tender('cash',1500)).ok);
  assert.equal((await (await read()).json()).billingSlips[0].paymentStatus,'paid');
  assert.match(message,/3 pending/);
  online=true;
  // No user input or dashboard refresh after recovery.
  for(let i=0;i<100 && !message.startsWith('Sync blocked');i++) await delay(100);
  assert.match(message,/Sync blocked · 1 pending/);
  assert.deepEqual(events.map(e=>e.path),['sessions/play/pause','sessions/play/resume']);
  conflict=false;
  gateway.retry();
  for(let i=0;i<50 && message!=='Online · synced';i++) await delay(50);
  assert.equal(message,'Online · synced');
  assert.equal(events.length,3);
  assert.equal(events[2].path,'slips/b/settle');
  assert.deepEqual(events[2].body,{paymentMethod:'cash'});
});

test('local-first PIN restart restores station and split payment without a network call',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'local-first-'));
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const config={file:join(dir,'test.sqlite'),api:'http://localhost:5000',publicKey,localFirst:true,managed:true,
    version:'test',status:()=>{},safeStorage:{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}};
  const original=global.fetch, auth='Bearer authorized';
  let gateway=createGateway(config),calls=0;
  t.after(()=>{global.fetch=original;gateway.close();rmSync(dir,{recursive:true,force:true});});
  global.fetch=async url=>{
    if(url.pathname.endsWith('/lease')){
      const issued=Date.now();
      const payload=JSON.stringify({adminId:'a',venueId:'v',machine:gateway.machine,issued,expires:issued+86400000,protocol:2});
      return Response.json({payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')});
    }
    return Response.json({admin:{id:'a',email:'test@example.org',permissions:['station:manage','billing:collect']},
      center:{id:'v'},kpis:{},openShift:{id:'s'},stations:[],products:[],
      billingSlips:[{id:'b',paymentStatus:'unpaid',issuedAt:'2025-01-01',totalPaise:15000,paidPaise:0}]});
  };
  await gateway.run('dashboard',auth,'GET');
  assert.equal(await gateway.enroll('123456',auth),true);
  global.fetch=async()=>{calls++;throw Error('offline');};
  const send=(path,data)=>gateway.run(path,auth,'POST',JSON.stringify(data));
  const station={name:'Pool 1',stationType:'Pool',hourlyRateInr:150.25,halfHourRateInr:90};
  assert.ok((await send('stations',station)).ok);
  assert.equal((await send('stations',station)).status,409);
  const cash=()=>gateway.run('bills/b/payments',auth,'POST',JSON.stringify({payments:[{method:'cash',amountPaise:5000}]}),'payment-request');
  assert.ok((await cash()).ok);
  assert.ok((await cash()).ok);
  assert.ok((await send('slips/b/settle',{paymentMethod:'upi'})).ok);
  const backup=await gateway.backup();
  assert.ok(require('node:fs').existsSync(backup));
  gateway.close();
  gateway=createGateway(config);
  assert.equal(await gateway.unlock('555555'),undefined);
  assert.equal(await gateway.unlock('123456'),auth);
  assert.ok((await cash()).ok);
  const d=await (await gateway.run('dashboard',auth,'GET')).json();
  assert.equal(d.stations[0].hourlyRatePaise,15025);
  assert.equal(d.openShift.currentCashPaise,5000);
  assert.equal(d.openShift.totalUpiPaise,10000);
  assert.equal(d.billingSlips[0].paymentStatus,'paid');
  assert.equal(d.billingSlips[0].payments.length,2);
  assert.equal(gateway.history().length,3);
  assert.equal(calls,0);
});

test('legacy encrypted state migrates with its outbox and a readable pre-migration backup',t=>{
  const {DatabaseSync}=require('node:sqlite');
  const {localStore}=require('../local-store.cjs');
  const fs=require('node:fs');
  const dir=mkdtempSync(join(tmpdir(),'migration-'));
  const file=join(dir,'counter.sqlite');
  const db=new DatabaseSync(file);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const scope='a'.repeat(64);
  const data={dashboard:{stations:[{id:'ps5'}]},queue:[{event:{id:'pending'}}]};
  db.exec('CREATE TABLE records (k TEXT PRIMARY KEY,v BLOB NOT NULL)');
  db.prepare('INSERT INTO records VALUES(?,?)').run(scope,Buffer.from(JSON.stringify(data)));
  const storage={encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
  const store=localStore(db,file,storage);
  assert.deepEqual(store.read(scope).dashboard,data.dashboard);
  assert.equal(store.read(scope).queue[0].event.id,'pending');
  const backupDir=file+'.backups';
  const before=new DatabaseSync(join(backupDir,fs.readdirSync(backupDir)[0]),{readOnly:true});
  try { assert.deepEqual(JSON.parse(Buffer.from(before.prepare('SELECT v FROM records').get().v)),data); }
  finally {before.close();}
  assert.equal(localStore(db,file,storage).read(scope).queue.length,1);
});
