const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const web = path.resolve('../frontend');
const stage = path.resolve('stage');
const out = path.join(stage,'prepared-renderer');
const copy = (a,b) => fs.cpSync(a,b,{recursive:true});
const write = (file, content) => fs.writeFileSync(path.join(stage,file),content);
const read = file => fs.readFileSync(path.join(web,file),'utf8');
if (!fs.existsSync('config.json')) fs.writeFileSync('config.json',JSON.stringify({api:'http://127.0.0.1:5000'}));
require('esbuild').buildSync({entryPoints:['../backend/src/modules/desktop/counter.ts'], bundle:true, platform:'node', format:'cjs', outfile:'counter.cjs'});
for (const dir of [stage]) {
  if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) throw Error('Unexpected symlink');
  fs.rmSync(dir, { recursive:true, force:true });
}
fs.mkdirSync(stage);
for (const name of ['package.json','package-lock.json','tsconfig.json','public','src','postcss.config.mjs','tailwind.config.ts']) {
  if (!fs.existsSync(path.join(web,name))) continue;
  fs.cpSync(path.join(web,name),path.join(stage,name),{recursive:true,filter:p=>{
    const r=path.relative(web,p).split(path.sep).join('/');
    return !/^src\/app\/(?!(?:center-admin|_landing)(?:\/|$)|[^/]+\.[^/]+$)/.test(r) && !['src/app/page.tsx','src/app/route.ts','src/proxy.ts','src/middleware.ts'].includes(r);
  }});
}
const cfg = read('next.config.ts').replace('const nextConfig: NextConfig = {','const nextConfig: NextConfig = { output: "standalone", outputFileTracingRoot: process.cwd(),');
write('next.config.ts',cfg);
write('src/app/page.tsx', 'import {redirect} from "next/navigation"; export default function Home(){redirect("/center-admin")}');
write('src/proxy.ts', `import {NextResponse, type NextRequest} from "next/server";
export function proxy(request: NextRequest) {
  const secret = process.env.COUNTER_SECRET;
  if (!secret || request.headers.get("x-counter-window") !== secret)
    return new NextResponse(null, {status:403});
  const headers = new Headers(request.headers);
  headers.delete("x-counter-window");
  return NextResponse.next({request:{headers}});
}`);
const client = read('src/services/http/api-client.ts');
const adapted = client.replace('...options,',`...options,
    headers: {...Object.fromEntries(new Headers(options?.headers).entries()), "x-counter-bridge": process.env.COUNTER_SECRET!},`);
if (adapted === client) throw Error('Center API client changed');
write('src/services/http/api-client.ts', adapted);
write('src/app/center-admin/actions.ts',read('src/app/center-admin/actions.ts').replace(/maxAge: (?:result[.]session|session)[.]maxAge,/g,'').replaceAll('secure: process.env.NODE_ENV === "production"', 'secure: false'));
// Install the counter panel only in the staged Windows renderer.
const center = 'src/app/center-admin/';
for(const route of ['unlock','setup-pin']) {
  fs.mkdirSync(path.join(stage,center,route),{recursive:true});
  write(center+route+'/page.tsx', "import CounterAccess from '../counter-access'; export default function Page(){return <CounterAccess setup={"+(route==='setup-pin')+"}/>}");
}
copy('unlock.tsx',path.join(stage,center,'counter-access.tsx'));
copy('counter-tools.tsx',path.join(stage,center,'counter-tools.tsx'));
// Both staff and owners now render CenterDashboardView.
{
  const file = center + 'center-dashboard-view.tsx';
  const original = read(file);
  const panel = `<CounterTools
    stations={stations} busy={isPending || inflight > 0 || snacks.saving} starting={!!startStation} slip={activeSlip}
    blocked={!!(detailSession || isStationModalOpen || groupPicked || isAddCenterOpen)}
    start={setStartStation} cancelStart={() => setStartStation(null)}
    closeSlip={() => setActiveSlip(null)} cash={handleSettleSlip}
    pause={handlePauseSession}
    resume={handleResumeSession}
    stop={handleStopSession}
    floor={() => setActiveNav("Live Floor")}
    bills={() => setActiveNav("Billing")}
  />`;
  const result = original
    .replace('"use client";','"use client";\nimport { CounterTools } from "@/app/center-admin/counter-tools";')
    .replace('<main className=',panel + '\n<main className=');
  if (!result.includes("import { CounterTools }") || !result.includes(panel))
    throw Error('Update counter integration for ' + file);
  write(file,result);
}
const startFile = center + 'components/start-session.tsx';
const startSource = read(startFile);
if (startSource.split('<form').length !== 2) throw Error('Expected one start-session form');
write(startFile, startSource.replace('<form', '<form data-counter-start=""'));
const slip = center+'components/billing-slip-modal.tsx';
write(slip,read(slip).replace('window.print()', 'window.counterStatus?.print()'));
const finance = 'src/app/center-admin/components/finance-panel.tsx';
write(finance,read(finance).replace('<PageHead title="Money"', `{report?.offline && <p role="status" className="text-orange-400">Offline estimate for this center only. Based on cached bills and expenses plus local activity. Reconnect before closing accounts.</p>}
      <PageHead title="Money"`));
const env = {...process.env, NEXT_TELEMETRY_DISABLED:'1'};
delete env.DESKTOP_SIGNING_KEY;
for (const args of [['ci'],['run','build']]) execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd:stage,env,stdio:'inherit'});
const standalone = path.join(stage,'.next','standalone');
copy(standalone,out);
copy(path.join(stage,'.next','static'),path.join(out,'.next','static'));
if (fs.existsSync(path.join(stage,'public'))) copy(path.join(stage,'public'),path.join(out,'public'));
if (!fs.existsSync(path.join(out,'server.js')) || fs.existsSync(path.join(out,'.next/server/app/super-admin'))) throw Error('Invalid desktop renderer');

if (!process.argv.includes('--verify-only')) {
  const target=path.resolve('renderer');
  const previous=path.join(stage,'previous-renderer');
  if(fs.existsSync(target)) {
    if(fs.lstatSync(target).isSymbolicLink()) throw Error('Unexpected renderer symlink');
    try { fs.renameSync(target,previous); }
    catch { throw Error('Close PlayLedger Counter before replacing its renderer. Current renderer preserved.'); }
  }
  try { fs.renameSync(out,target); }
  catch(error) {
    if(fs.existsSync(previous)) fs.renameSync(previous,target);
    throw error;
  }
}
