const { app, BrowserWindow, dialog, utilityProcess, Menu, session, ipcMain, shell } = require('electron');
const http = require('node:http');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const {printReceipt,updates}=require('./runtime.cjs');
const config = require('./config.json');
const { createGateway } = require('./gateway.cjs');
const bind = server => new Promise((resolve,reject) => {
  server.once('error',reject);
  server.listen(0,'127.0.0.1',() => resolve(server.address().port));
});
let gateway, bridge, renderer, win, cancelGoogleAuth, quitting = false;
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
  ipcMain.handle('counter:google-available', event => {
    const clientId = typeof config.googleClientId === 'string' ? config.googleClientId.trim() : '';
    return allowed(event) && clientId.length > 0;
  });
  ipcMain.handle('counter:google-auth', async event => {
    if (!allowed(event)) return { ok: false, error: 'Unauthorized window.' };
    const route = new URL(event.senderFrame.url).pathname;
    if (!['/center-admin/login', '/center-admin/register'].includes(route)) {
      return { ok: false, error: 'Google sign-in is only available on login or register.' };
    }
    const clientId = typeof config.googleClientId === 'string' ? config.googleClientId.trim() : '';
    if (!clientId) {
      return { ok: false, error: 'Google desktop sign-in is not configured.' };
    }

    if (cancelGoogleAuth) {
      cancelGoogleAuth();
      cancelGoogleAuth = null;
    }

    const state = randomBytes(24).toString('hex');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

    let oauthServer;
    let settled = false;
    let timeoutHandle;
    const htmlPage = (title, detail) =>
      `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
      `<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#111214;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif">` +
      `<div style="max-width:420px;padding:28px;border-radius:20px;background:#18181b;border:1px solid #27272a;text-align:center">` +
      `<div style="display:inline-flex;width:36px;height:36px;border-radius:10px;background:#c8f031;color:#09090b;font-weight:900;align-items:center;justify-content:center;margin-bottom:14px">P</div>` +
      `<h2 style="margin:0 0 8px;font-size:18px">${title}</h2>` +
      `<p style="margin:0;font-size:13px;color:#a1a1aa;line-height:1.5">${detail}</p></div></body></html>`;

    return new Promise(resolve => {
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutHandle);
        if (cancelGoogleAuth === cancel) cancelGoogleAuth = null;
        try { oauthServer?.close(); } catch {}
        if (win && !win.isDestroyed()) {
          if (win.isMinimized()) win.restore();
          win.focus();
        }
        resolve(result);
      };
      const cancel = () => finish({ ok: false, error: 'Google sign-in was cancelled.' });
      cancelGoogleAuth = cancel;

      oauthServer = http.createServer((req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        const errorParam = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');
        if (returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlPage('Invalid sign-in state', 'Please return to PlayLedger Counter and try again.'));
          finish({ ok: false, error: 'Invalid Google sign-in state.' });
          return;
        }
        if (errorParam || !code) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlPage('Sign-in cancelled', 'You can close this browser tab and return to PlayLedger Counter.'));
          finish({ ok: false, error: 'Google sign-in was cancelled.' });
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(htmlPage('Signed in to PlayLedger', 'You can close this browser tab and return to PlayLedger Counter.'));
        finish({ ok: true, code, redirectUri, codeVerifier });
      });

      let redirectUri = '';
      bind(oauthServer)
        .then(oauthPort => {
          redirectUri = `http://127.0.0.1:${oauthPort}/callback`;
          const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
          authUrl.searchParams.set('client_id', clientId);
          authUrl.searchParams.set('redirect_uri', redirectUri);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('scope', 'openid email profile');
          authUrl.searchParams.set('code_challenge', codeChallenge);
          authUrl.searchParams.set('code_challenge_method', 'S256');
          authUrl.searchParams.set('state', state);
          authUrl.searchParams.set('prompt', 'select_account');
          timeoutHandle = setTimeout(() => finish({ ok: false, error: 'Google sign-in timed out. Please try again.' }), 180000);
          return shell.openExternal(authUrl.toString());
        })
        .catch(() => {
          finish({ ok: false, error: 'Unable to open browser for Google sign-in.' });
        });
    });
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
  const { powerMonitor } = require('electron');
  let locking = false;
  async function lockCounter() {
    if (locking || win.isDestroyed()) return;
    locking = true;
    try {
      for(const other of BrowserWindow.getAllWindows()) {
        if(other!==win && other.webContents.session===browser) other.destroy();
      }
      await browser.cookies.remove(origin,'haberry_center_session');
      await win.loadURL(origin+(gateway.hasPin()?'/center-admin/unlock':'/center-admin/login'));
      win.webContents.navigationHistory.clear();
    } catch { if(!win.isDestroyed()) win.destroy(); }
    finally {locking=false;}
  }
  function lockOnSleep() { if(gateway.hasPin()) void lockCounter(); }
  powerMonitor.on('lock-screen',lockOnSleep);
  powerMonitor.on('suspend',lockOnSleep);
  const idleTimer=setInterval(()=>{
    if(!win.isDestroyed() && powerMonitor.getSystemIdleTime()>=900 && !win.webContents.getURL().endsWith('/unlock')) lockOnSleep();
  },15000);
  win.once('closed',()=>{
    clearInterval(idleTimer);
    powerMonitor.removeListener('lock-screen',lockOnSleep);
    powerMonitor.removeListener('suspend',lockOnSleep);
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Counter',submenu:[
      {label:'Set offline PIN',click:()=>gateway.hasPin()?dialog.showMessageBox(win,{message:'A PIN is already set. Sign out of its account to remove it.'}):win.loadURL(origin+'/center-admin/setup-pin')},
      {label:'Lock counter',accelerator:'Ctrl+Shift+L',click:lockCounter},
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
app.on('before-quit',()=>{quitting=true;cancelGoogleAuth?.();});
app.on('will-quit',()=>{cancelGoogleAuth?.(); renderer?.kill(); bridge?.close(); gateway?.close();});
app.on('window-all-closed',()=>app.quit());
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{win?.restore();win?.focus();});
  app.whenReady().then(main).catch(err=>{dialog.showErrorBox('PlayLedger Counter',err.message);app.quit();});
}
