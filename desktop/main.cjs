const { app, BrowserWindow, dialog, utilityProcess, Menu, session, ipcMain } = require('electron');
const http = require('node:http');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const {printReceipt,updates}=require('./runtime.cjs');
const config = require('./config.json');
const { createGateway } = require('./gateway.cjs');
const bind = server => new Promise((resolve,reject) => {
  server.once('error',reject);
  server.listen(0,'127.0.0.1',() => resolve(server.address().port));
});
let gateway, bridge, renderer, win, quitting = false;
let activity = 'Connecting';
function status(value) {
  activity = value;
  if (win && !win.isDestroyed()) {
    win.setTitle('PlayLedger Counter — ' + activity);
    if (!win.webContents.isDestroyed()) win.webContents.send('counter:status', activity);
  }
}
function checkedOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))
    throw Error('Only local development can use HTTP.');
  return url.origin;
}
async function main() {
  let offerRelease = ()=>{};
  const print = ()=>printReceipt(win.webContents,message=>dialog.showMessageBox(win,{type:'warning',message}));
  const api = checkedOrigin(config.api);
  const secret = randomBytes(32).toString('hex');
  gateway = createGateway({ file:path.join(app.getPath('userData'),'counter.sqlite'),
    api, publicKey:config.publicKey, version:app.getVersion(),localFirst:true,managed:true,channel:config.channel,onRelease:r=>offerRelease(r), safeStorage:require('electron').safeStorage, status });
  bridge = http.createServer(async (req,res) => {
    if (req.headers['x-counter-bridge'] !== secret || !req.url.startsWith('/v1/center-admin/')) {
      res.writeHead(403).end(); return;
    }
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        if ((length += chunk.length) > 4000000) throw Error('Payload too large');
        chunks.push(chunk);
      }
      const result = await gateway.run(req.url.slice('/v1/center-admin/'.length),req.headers.authorization,
        req.method, chunks.length ? Buffer.concat(chunks).toString() : undefined, req.headers['x-operation-id']);
      res.writeHead(result.status,{'Content-Type':result.headers.get('content-type') || 'application/json','Cache-Control':'no-store'});
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(503,{'Content-Type':'application/json'});
      res.end(JSON.stringify({message:'Service temporarily unavailable. Check connection and refresh before retrying.'}));
    }
  });
  const bridgePort = await bind(bridge);
  const temp = http.createServer();
  const port = await bind(temp);
  await new Promise(resolve => temp.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const cwd = path.join(app.isPackaged ? process.resourcesPath : __dirname,'renderer');
  const env = { HOSTNAME:'127.0.0.1', PORT:String(port), NODE_ENV:'production', NEXT_TELEMETRY_DISABLED:'1',
    COUNTER_SECRET:secret, HABERRY_API_URL:'http://127.0.0.1:' + bridgePort };
  for (const key of ['Path','PATH','SystemRoot','WINDIR','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','ComSpec'])
    if (process.env[key]) env[key] = process.env[key];
  renderer = utilityProcess.fork(path.join(cwd,'server.js'),[],{cwd,env,serviceName:'PlayLedger center UI'});
  renderer.on('exit', () => {
    if (!quitting) { dialog.showErrorBox('PlayLedger','The local interface stopped. Restart PlayLedger.'); app.quit(); }
  });
  const browser = session.fromPartition('counter');
  browser.setPermissionRequestHandler((_w,_p,cb) => cb(false));
  browser.setPermissionCheckHandler(() => false);
  browser.webRequest.onBeforeSendHeaders((details,cb) => {
    const url = new URL(details.url);
    if (url.origin === origin) {
      if (url.pathname.startsWith('/super-admin')) return cb({cancel:true});
      details.requestHeaders['x-counter-window'] = secret;
    } else if (url.protocol === 'http:') return cb({cancel:true});
    cb({requestHeaders:details.requestHeaders});
  });
  win = new BrowserWindow({width:1440,height:940,minWidth:800,minHeight:580,backgroundColor:'#0e0d0c',show:false,
    webPreferences:{session:browser,preload:path.join(__dirname,'preload.cjs'), sandbox:true, contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:!app.isPackaged}});
  const allowed = event => event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame.url.startsWith(origin + '/center-admin');
  ipcMain.handle('counter:access', async (event,pin,setup)=>{
    if (!allowed(event) || typeof pin!=='string' || !/^\d{6,12}$/.test(pin)) return false;
    const route=new URL(event.senderFrame.url).pathname;
    if (setup) {
      if (route!=='/center-admin/setup-pin') return false;
      const [cookie]=await browser.cookies.get({url:origin,name:'haberry_center_session'});
      return !!cookie && gateway.enroll(pin,'Bearer '+cookie.value);
    }
    if (route!=='/center-admin/unlock') return false;
    const auth=await gateway.unlock(pin);
    if (!auth?.startsWith('Bearer ')) return false;
    await browser.cookies.set({url:origin,name:'haberry_center_session',value:auth.slice(7),httpOnly:true,sameSite:'strict',path:'/'});
    return true;
  });
  ipcMain.on('counter:print',event=>{if(allowed(event))void print();});
  ipcMain.handle('counter:history',event=>allowed(event)?gateway.history():[]);
  ipcMain.on('counter:watch', event => {
    if (allowed(event)) event.reply('counter:status',activity);
  });
  ipcMain.on('counter:reconnect', event => {
    if (allowed(event)) gateway.retry();
  });
  win.on('page-title-updated', e => { e.preventDefault(); status(activity); });
  win.webContents.on('will-navigate',(event,url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({url}) => {
    if (url === 'about:blank' || (new URL(url).origin === origin && new URL(url).pathname.startsWith('/center-admin/')))
      return {action:'allow',overrideBrowserWindowOptions:{webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}}};
    return {action:'deny'};
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Counter',submenu:[
      {label:'Set offline PIN',click:()=>gateway.hasPin()?dialog.showMessageBox(win,{message:'A PIN is already set. Sign out of its account to remove it.'}):win.loadURL(origin+'/center-admin/setup-pin')},
      {label:'Lock counter',accelerator:'Ctrl+Shift+L',click:async()=>{
        await browser.cookies.remove(origin,'haberry_center_session');
        await win.loadURL(origin+(gateway.hasPin()?'/center-admin/unlock':'/center-admin/login'));
        win.webContents.navigationHistory.clear();
      }},
      {label:'Back up local data',click:async()=>{
        try { const target=await gateway.backup(); dialog.showMessageBox(win,{message:'Local backup saved',detail:target}); }
        catch { dialog.showErrorBox('Backup failed','Check free space and folder permissions.'); }
      }},
      {label:'Print',accelerator:'Ctrl+P',click:print},
      {label:'Refresh and sync',accelerator:'Ctrl+R',click:()=>{gateway.retry();win.reload();}},
      {label:'Connection status',click:()=>dialog.showMessageBox(win,{message:activity,detail:'Counter ID: ' + gateway.machine})},
      {type:'separator'},{role:'quit'}]},
    {role:'editMenu'}, {label:'View',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]}
  ]));
  for (let i=0;i<120;i++) {
    try {
      const ready = await fetch(origin+'/center-admin/login',{headers:{'x-counter-window':secret},redirect:'manual',signal:AbortSignal.timeout(2000)});
      if (ready.status >= 200 && ready.status < 400) break;
    } catch {}
    if (i===119) throw Error('Local center interface did not start.');
    await sleep(250);
  }
  await win.loadURL(origin+(gateway.hasPin()?'/center-admin/unlock':'/center-admin'));
  win.show();
  status(activity);
  if (app.isPackaged && config.updates && config.signerSha256) {
    offerRelease=updates(require('electron-updater').autoUpdater,config,app.getVersion(),
      ()=>gateway.hasPending() || !activity.startsWith('Online · synced'),
      async target=>(await dialog.showMessageBox(win,{message:'Install approved version '+target+' and restart?',
        buttons:['Later','Install and restart'],defaultId:0,cancelId:0})).response===1,
      message=>console.warn(message));
  }
}
app.on('before-quit',()=>{quitting=true;});
app.on('will-quit',()=>{renderer?.kill(); bridge?.close(); gateway?.close();});
app.on('window-all-closed',()=>app.quit());
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{win?.restore();win?.focus();});
  app.whenReady().then(main).catch(err=>{dialog.showErrorBox('PlayLedger Counter',err.message);app.quit();});
}
