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
  execFileSync(process.execPath,['node_modules/prisma/build/index.js','db','push','--skip-generate'],
    {cwd:backend,env:{...process.env,DATABASE_URL:url},stdio:'inherit'});
  const sql = path.join(backend,'prisma/migrations/0008_counter_controls/migration.sql');
  execFileSync(path.join(root,version,'bin','psql.exe'),['-h','127.0.0.1','-p','55437','-U','counter','-d','postgres','-v','ON_ERROR_STOP=1','-f',sql],
    {env:{...process.env,PGPASSWORD:password},stdio:'inherit'});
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
      if (body.event.path.endsWith('/settle')) duplicate = await controller.sync(body,user);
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
});
