// Windows CI only. Use a private, temporary cluster and never an existing database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { generateKeyPairSync, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { createGateway } = require('../gateway.cjs');

test('Windows SQLite queue to PostgreSQL through the actual desktop controller', {
  skip: process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32',
}, async t => {
  const root = path.join(process.env.ProgramFiles,'PostgreSQL');
  const version = fs.readdirSync(root).filter(v=>/^\d+$/.test(v)).sort((a,b)=>Number(b)-Number(a))[0];
  const dir = fs.mkdtempSync(path.join(tmpdir(),'counter-pg-'));
  const data = path.join(dir,'data');
  const pg = (name,args) => execFileSync(path.join(root,version,'bin',name+'.exe'),args,
    {cwd:dir,stdio:'inherit',windowsHide:true,timeout:60000});
  const password = randomBytes(24).toString('hex');
  const pwfile = path.join(dir,'init-password');
  fs.writeFileSync(pwfile,password+'\n');
  pg('initdb',['-D',data,'-U','counter','-A','scram-sha-256','--pwfile='+pwfile,'-E','UTF8','--locale=C']);
  fs.unlinkSync(pwfile);
  pg('pg_ctl',['-D',data,'-l',path.join(dir,'postgres.log'),'-o','-p 55437 -h 127.0.0.1','-w','start']);
  const original = global.fetch;
  let gateway, db;
  t.after(async()=>{
    global.fetch = original;
    gateway?.close();
    await db?.$disconnect();
    pg('pg_ctl',['-D',data,'-m','fast','-w','stop']);
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const url = 'postgresql://counter:'+password+'@127.0.0.1:55437/postgres';
  const backend = path.resolve(__dirname,'../../backend');
  const bootstrap=()=>execFileSync(process.execPath,['scripts/stage-db.cjs','init-empty'],
    {cwd:backend,env:{...process.env,DATABASE_URL:url},stdio:'pipe',encoding:'utf8',timeout:120000});
  try { console.log(bootstrap()); } catch(err){ console.error(err.stderr);throw err; }
  assert.throws(bootstrap,/non-empty database/);
  const { PrismaClient } = require('../../backend/node_modules/@prisma/client');
  const { DesktopController } = require('../../backend/dist/modules/desktop/desktop.controller');
  const { CentersService } = require('../../backend/dist/modules/centers/centers.service');
  db = new PrismaClient({datasourceUrl:url});
  const email = 'desk@example.org';
  const org = await db.organization.create({data:{slug:'counter',name:'Test',ownerName:'Operator',ownerEmail:email,contactEmail:email}});
  const venue = await db.venue.create({data:{name:'Test center',orgId:org.id}});
  const station = await db.station.create({data:{venueId:venue.id,name:'A',status:'ready'}});
  await db.subscription.create({data:{orgId:org.id,status:'active',renewsAt:new Date(Date.now()+86400000)}});
  const user = {venue,venueId:venue.id,orgId:org.id,adminId:'operator',email,role:'center_admin',
    permissions:['session:operate','billing:collect','shift:operate']};
  const drawer=await db.shift.create({data:{venueId:venue.id,cashierName:'Test',startingCash:0,currentCash:0}});
  await assert.rejects(db.shift.create({data:{venueId:venue.id,cashierName:'Duplicate'}}));
  const controller = new DesktopController(db);
  const centers = new CentersService(db);
  const {publicKey,privateKey} = generateKeyPairSync('ed25519');
  process.env.DESKTOP_SIGNING_KEY = Buffer.from(privateKey.export({type:'pkcs8',format:'pem'})).toString('base64');
  let online = true, status, duplicate, failure;
  global.fetch = async (target,init) => {
    if (!online) throw Error('Network disconnected');
    const body = JSON.parse(init.body || '{}');
    try {
      if (target.pathname.endsWith('/dashboard')) return Response.json(await centers.getDashboard(user));
      if (target.pathname.endsWith('/heartbeat')) return Response.json(await controller.heartbeat(body,user));
      if (target.pathname.endsWith('/expenses')) return Response.json([]);
      if (target.pathname.endsWith('/lease')) return Response.json(await controller.lease(body,user));
      assert.ok(target.pathname.endsWith('/sync'));
      const result = await controller.sync(body,user);
      if (body.event.path.endsWith('/settle') || body.event.path.endsWith('/payments')) duplicate = await controller.sync(body,user);
      return Response.json(result);
    } catch (error) { failure=error; throw error; }
  };
  const open = ()=>createGateway({file:path.join(dir,'desk.sqlite'),api:'http://localhost:5000',version:'test',
    publicKey,managed:true,status:value=>{status=value;},safeStorage:{
      isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}});
  gateway = open();
  async function run(route,body) {
    const r = await gateway.run(route,'Bearer test',body?'POST':'GET',JSON.stringify(body));
    if (failure) throw failure;
    const result = await r.json();
    assert.ok(r.ok,result.message);
    return result;
  }
  await run('dashboard');
  assert.equal(status,'Online · synced');
  online=false;
  const {id} = await run('sessions/start',{stationId:station.id});
  await delay(1200);
  await run('sessions/'+id+'/pause',{});
  await run('sessions/'+id+'/resume',{});
  await run('sessions/'+id+'/extend',{addMinutes:30});
  const {billingSlip} = await run('sessions/'+id+'/stop',{});
  await run('slips/'+billingSlip.id+'/settle',{paymentMethod:'cash'});
  await run('expenses',{amountPaise:1000});
  assert.equal(await db.session.count(),0);
  gateway.close();
  gateway=open();
  const local = await run('dashboard');
  assert.equal(local.billingSlips[0].paymentStatus,'paid');
  assert.match(status,/7 pending/);
  online=true;
  gateway.retry();
  for (let i=0;i<200 && !failure && status!=='Online · synced';i++) await delay(100);
  if (failure) throw failure;
  assert.equal(status,'Online · synced');
  assert.equal(duplicate?.duplicate,true);
  assert.equal(gateway.history().filter(x=>x.state==='Completed').length,7);
  assert.equal(gateway.hasPending(),false);
  assert.equal(await db.offlineSyncLog.count(),7);
  assert.equal(await db.session.count(),1);
  assert.equal((await db.session.findUniqueOrThrow({where:{id}})).status,'completed');
  assert.equal(await db.billingSlip.count(),1);
  assert.equal((await db.billingSlip.findFirstOrThrow()).paymentStatus,'paid');
  assert.equal(await db.counterPayment.count(),1);
  assert.equal((await db.counterPayment.findFirstOrThrow()).amountPaise,billingSlip.totalPaise);
  assert.equal(await db.expense.count(),1);
  assert.equal((await db.shift.findUniqueOrThrow({where:{id:drawer.id}})).expectedCashPaise,billingSlip.totalPaise);
  assert.equal(await db.auditEvent.count({where:{action:'ledger.counter_payments.insert'}}),1);
  await assert.rejects(db.auditEvent.deleteMany({where:{actorRole:'Ledger'}}));

  // Simultaneous operators attempting to collect the same unpaid bill.
  const {BillingService}=require('../../backend/dist/modules/billing/billing.service');
  const {AuditService}=require('../../backend/dist/modules/audit/audit.service');
  const billing=new BillingService(db,{assertPermission(){},assertSameCenter(v,u){assert.equal(v,u.venueId);}},
    new AuditService(db),{execute:op=>op.run()},{enqueue:async()=>{}});
  const bill=await db.billingSlip.create({data:{venueId:venue.id,slipNumber:'competing',stationName:'A',
    stationType:'PS5',customerName:'Test',issuedBy:email,subtotalPaise:10000,totalPaise:10000,
    items:{create:{itemType:'play',description:'Play',unitPricePaise:10000,totalPaise:10000}}}});
  const staff={...user,canonicalRole:'STAFF'};
  await assert.rejects(billing.applyBillDiscount(bill.id,{discountPaise:100,reason:'Test'},staff),/approval/);
  const results=await Promise.allSettled(Array.from({length:8},(_,i)=>billing.collectBillPayments(bill.id,
    {payments:[{method:'cash',amountPaise:10000}]},{...staff,email:'staff'+i+'@example.org'})));
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1,JSON.stringify(results));
  assert.equal(await db.counterPayment.count({where:{billId:bill.id}}),1);
  const manager={...user,canonicalRole:'CENTER_ADMIN'};
  const refunds=await Promise.allSettled([1,2].map(()=>billing.refundBillPayment(bill.id,
    {method:'cash',amountPaise:8000,reason:'Test return'},manager)));
  assert.equal(refunds.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(await db.auditEvent.count({where:{action:'review.counter_payments.insert'}}),1);

  const {PlatformService}=require('../../backend/dist/modules/platform/platform.service');
  const platform = new PlatformService(db,new AuditService(db));
  const actor={email:'admin@example.org',role:'SYSTEM_ADMIN'};
  const pair = await controller.lease({machine:gateway.machine,version:'test'},user);
  const device = await db.device.findFirstOrThrow({where:{venueId:venue.id}});
  const beat = blocked=>controller.heartbeat({lease:pair,version:'test',channel:'pilot',pending:blocked?1:0,blocked},user);
  await beat(true);
  await platform.resolveDeviceSync(device.id,actor);
  assert.equal((await beat(true)).retry,true);
  assert.equal((await db.device.findUniqueOrThrow({where:{id:device.id}})).lastSyncStatus,'unresolved_error');
  await beat(false);
  await platform.setDeviceAccess(device.id,false,actor);
  await assert.rejects(beat(false),/Forbidden/);
  await platform.setDeviceAccess(device.id,true,actor);
  assert.equal((await beat(false)).retry,false);
  const batch=Array.from({length:200},(_,i)=>({id:'center-'+i,name:'Test '+i,orgId:org.id}));
  await db.venue.createMany({data:batch});
  await db.station.createMany({data:batch.map(v=>({venueId:v.id,name:v.id}))});
  const started=Date.now();
  await Promise.all(batch.map(async v=>{
    const d=await centers.getDashboard({...user,venueId:v.id,venue:v});
    assert.equal(d.center.id,v.id);
    assert.equal(d.stations[0].name,v.id);
    assert.equal(d.billingSlips.length,0);
  }));
  console.log('200 concurrent center dashboard reads in ms',Date.now()-started);

  Object.assign(process.env,{PGHOST:'127.0.0.1',PGPORT:'55437',PGUSER:'counter',PGPASSWORD:password,PGDATABASE:'postgres'});
  const dump=require('../../ops/backup.cjs').backup(dir,path.join(root,version,'bin'));
  pg('createdb',['restore_test']);
  pg('pg_restore',['-d','restore_test','--exit-on-error','--no-owner',dump]);
  const restored=new PrismaClient({datasourceUrl:url.replace(/postgres$/,'restore_test')});
  try {
    assert.equal(await restored.venue.count(),201);
    assert.equal(await restored.counterPayment.count(),await db.counterPayment.count());
    assert.equal(await restored.offlineSyncLog.count(),7);
    assert.equal(await restored.auditEvent.count(),await db.auditEvent.count());
    assert.equal((await restored.billingSlip.findUniqueOrThrow({where:{id:bill.id}})).refundedPaise,8000);
  } finally { await restored.$disconnect(); }
});
