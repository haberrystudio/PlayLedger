// Never run a schema push against an existing database. Only check it.
const { PrismaClient, Prisma } = require('@prisma/client');
const path = require('node:path');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const cwd = path.resolve(__dirname,'..');
const url=process.env.DATABASE_URL;
if(!url || !['check','init-empty'].includes(process.argv[2])) throw Error('Set DATABASE_URL and specify check or init-empty');
const db=new PrismaClient({datasourceUrl:url});
function cli(args,input) {
  return execFileSync(process.execPath,['node_modules/prisma/build/index.js',...args],
    {cwd,env:{...process.env,DATABASE_URL:url},input,encoding:'utf8',stdio:['pipe','pipe','inherit'],timeout:60000});
}
async function main() {
  const schema=await db.$queryRawUnsafe('SELECT current_schema() AS name');
  if(schema[0].name!=='public') throw Error('Use the public schema on a dedicated staging database');
  if(process.argv[2]==='init-empty'){
    const rows=await db.$queryRawUnsafe("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
    if(rows.length) throw Error('Refusing initialization on a non-empty database');
    const baseline=cli(['migrate','diff','--from-empty','--to-schema-datamodel','prisma/schema.prisma','--script']);
    if(!baseline.includes('CREATE TABLE "center_admins"')) throw Error('Incomplete Prisma baseline');
    const sql=baseline.slice(baseline.indexOf('-- Create'))+'\n'+`
      CREATE UNIQUE INDEX one_active_session_per_station ON sessions(station_id) WHERE status IN ('active','paused');
      ALTER TABLE platform_admins ADD CHECK(email=lower(email));
      ALTER TABLE membership_entries ADD CHECK(kind IN ('charge','offer','payment','reverse')),
        ADD CHECK(amount>0), ADD CHECK((kind='reverse')=(target IS NOT NULL)),
        ADD CHECK((kind='payment')=(reference IS NOT NULL)),
        ADD FOREIGN KEY (target) REFERENCES membership_entries(id);
    `;
    cli(['db','execute','--stdin','--schema','prisma/schema.prisma'],'BEGIN;\n'+sql+'\nCOMMIT;');
    const names=fs.readdirSync(path.join(cwd,'prisma/migrations')).filter(n=>/^000[1-7]_/.test(n)).sort();
    for(const name of names) cli(['migrate','resolve','--applied',name]);
    cli(['migrate','deploy']);
  }
  const cols=await db.$queryRawUnsafe("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'");
  const actual=new Set(cols.map(r=>r.table_name+'.'+r.column_name));
  const missing=[];
  for(const m of Prisma.dmmf.datamodel.models) for(const f of m.fields) {
    const key=(m.dbName||m.name)+'.'+(f.dbName||f.name);
    if(f.kind!=='object'&&!actual.has(key))missing.push(key);
  }
  if(missing.length) throw Error('Missing columns: '+missing.join(', '));
  const conflicts=await db.$queryRawUnsafe("SELECT venue_id FROM shifts WHERE status='open' GROUP BY venue_id HAVING count(*)>1");
  if(conflicts.length) throw Error('Reconcile duplicate open drawers before rollout');
  const checks=await db.$queryRawUnsafe("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='financial_history' AND tgenabled <> 'D' AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)");
  console.log('Model columns and drawer check passed. Active audit triggers:',checks[0].n);
  if(process.argv[2]==='init-empty' && checks[0].n!==8) throw Error('Missing ledger triggers');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.$disconnect());
