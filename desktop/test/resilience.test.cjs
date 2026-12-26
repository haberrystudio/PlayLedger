const {createGateway}=require('../gateway.cjs');
const {printReceipt,verifyInstaller,updates}=require('../runtime.cjs');
const {generateKeyPairSync,sign}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
const dashboard={admin:{id:'a',email:'desk@example.org',permissions:['inventory:manage','billing:collect']},
  center:{id:'v'},stations:[],recentSessions:[],kpis:{todayRevenueInr:0},products:[{id:'p',stockQty:0}],
  billingSlips:[{id:'bill',issuedAt:'2020-01-01',paymentStatus:'unpaid',paidPaise:0,totalPaise:500,totalInr:5}]};
function fixture(file,ack) {
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const conf={file,api:'http://localhost:5000',version:'test',publicKey,safeStorage,managed:true,status:()=>{}};
  let connected=true;
  global.fetch=async(url,init)=>{
    if (!connected) throw Error('disconnected');
    const body=JSON.parse(init.body||'{}');
    if (url.pathname.endsWith('/lease')){
      const issued=Date.now();
      const payload=JSON.stringify({adminId:'a',venueId:'v',machine:body.machine,issued,expires:issued+31*86400000});
      return Response.json({payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')});
    }
    if(url.pathname.endsWith('/sync')) return ack(body.event);
    if(url.pathname.endsWith('/heartbeat')) return Response.json({});
    return Response.json(dashboard);
  };
  return {conf,connect:value=>{connected=value;}};
}
if(process.argv[2]==='crash'){
  const file=process.argv[3];
  const {conf}=fixture(file,event=>{
    fs.writeFileSync(file+'.received',event.id);
    process.exit(73); // server has accepted cash but no acknowledgement or SQLite close
  });
  fs.writeFileSync(file+'.pub',conf.publicKey.export({type:'spki',format:'pem'}));
  const gateway=createGateway(conf);
  gateway.run('dashboard','token','GET').then(()=>gateway.run('slips/bill/settle','token','POST','{"paymentMethod":"cash"}'))
    .then(()=>process.exit(1));
}else{
  const test=require('node:test');
  test('abrupt exit during online cash settlement recovers the same operation ID',async t=>{
    const dir=fs.mkdtempSync(join(tmpdir(),'counter-crash-'));
    const file=join(dir,'test.sqlite');
    const r=spawnSync(process.execPath,[__filename,'crash',file],{windowsHide:true,timeout:15000});
    assert.equal(r.status,73,String(r.stderr));
    const expected=fs.readFileSync(file+'.received','utf8');
    const original=global.fetch;
    let received;
    const {conf}=fixture(file,event=>{received=event.id;return Response.json({id:event.id,duplicate:true});});
    const g=createGateway({...conf,publicKey:fs.readFileSync(file+'.pub','utf8')});
    t.after(()=>{g.close();global.fetch=original;fs.rmSync(dir,{recursive:true,force:true});});
    assert.ok(g.hasPending());
    assert.ok((await g.run('dashboard','token','GET')).ok);
    assert.equal(received,expected);
    assert.equal(g.hasPending(),false);
  });

  test('30 simulated days offline and 10,000 ordered stock updates',async t=>{
    const original=global.fetch;
    const events=new Set();
    const {conf,connect}=fixture(':memory:',event=>{
      if(event.before!==String(events.size)) throw Error('out of order');
      events.add(event.id);
      return Response.json({id:event.id});
    });
    let message;
    const g=createGateway({...conf,status:s=>{message=s;}});
    t.after(()=>{global.fetch=original;g.close();});
    const start=Date.now();
    t.mock.timers.enable({apis:['Date'],now:start});
    await g.run('dashboard','token','GET');
    connect(false);
    for(let i=1;i<=10000;i++){
      t.mock.timers.setTime(start+i*259200);
      const res=await g.run('inventory/products/p/adjust','token','POST','{"qty":1}');
      assert.equal(res.status,200);
    }
    assert.equal(g.history().length,10000);
    connect(true);
    g.retry();
    for(let i=0;i<3600 && message!=='Online · synced';i++) await delay(100);
    assert.equal(events.size,10000);
    assert.ok(!g.hasPending());
    assert.equal(g.history().length,250);
  });
  test('managed conflicts remain pending until the website requests a retry',async t=>{
    const original=global.fetch;
    let denied=true,approved=false;
    const {conf}=fixture(':memory:',event=>denied ?
      Response.json({message:'Changed stock'},{status:409}) : Response.json({id:event.id}));
    const cloud=global.fetch;
    global.fetch=async (url,init)=>url.pathname.endsWith('/heartbeat')?Response.json({retry:approved}):cloud(url,init);
    const g=createGateway(conf);
    t.after(()=>{g.close();global.fetch=original;});
    const read=()=>g.run('dashboard','token','GET');
    await read();
    await g.run('inventory/products/p/adjust','token','POST','{"qty":1}');
    denied=false;
    await read();
    assert.equal(g.hasPending(),true);
    assert.equal(g.history()[0].state,'Failed');
    approved=true;
    await read();
    assert.equal(g.hasPending(),false);
    assert.equal(g.history()[0].state,'Completed');
    await g.run('logout','token','POST');
    assert.deepEqual(g.history(),[]);
  });
  test('disconnected printer returns a recoverable error without resubmitting',async()=>{
    const errors=[];
    let calls=0;
    const spool={getPrintersAsync:async()=>[{}],print:(_,cb)=>{calls++;cb(false,'offline');}};
    assert.equal(await printReceipt(spool,s=>errors.push(s)),false);
    assert.equal(await printReceipt({getPrintersAsync:async()=>[]},s=>errors.push(s)),false);
    assert.equal(calls,1);
    assert.equal(errors.length,2);
  });
  test('invalid update digests, paused or pending installs cannot run',async()=>{
    await assert.rejects(verifyInstaller(__filename,'0'.repeat(64),'1'.repeat(64)),/digest/);
    let calls=0;
    const handler=updates({on(){},setFeedURL(){},checkForUpdates(){calls++;}},
      {updates:'https://example.org/'},'2.0.0',()=>true,()=>true,()=>{});
    await handler(null);
    await handler({version:'1.0.0',checksumSha256:'1'.repeat(64)});
    assert.equal(calls,0);
  });
}
