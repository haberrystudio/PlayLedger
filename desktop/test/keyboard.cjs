// Exercise the staged React component in a real Chromium window, with no API or customer data.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const timeout = setTimeout(()=>app.exit(2),30000);
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const bundle = buildSync({
    stdin: { resolveDir:path.resolve('stage'),loader:'tsx',contents:`
      import { createRoot } from 'react-dom/client';
      import { CounterTools } from './src/app/center-admin/counter-tools';
      window.counterStatus={watch:()=>()=>{},reconnect:()=>{},history:async()=>[
        {id:'entry-1',at:'2026-01-01',path:'sessions/start',state:'Pending',reason:''}]};
      const calls = window.calls = [];
      const stations = [{id:'a',name:'A',stationType:'PS5',status:'ready'},
        {id:'b',name:'B',stationType:'PS5',status:'occupied',sessions:[{id:'s',status:'active'}]},
        {id:'c',name:'C',stationType:'PC',status:'paused',sessions:[{id:'t',status:'paused'}]}];
      const root = createRoot(document.body.appendChild(document.createElement('div')));
      window.confirm = () => window.accept;
      window.render = (extra={}) => root.render(<CounterTools stations={stations} busy={false} blocked={false}
        starting={false} slip={null} start={s=>calls.push('start '+s.id)} pause={id=>calls.push('pause '+id)}
        resume={id=>calls.push('resume '+id)} stop={id=>calls.push('stop '+id)}
        floor={()=>calls.push('floor')} bills={()=>calls.push('bills')} cash={(id,m)=>calls.push(m+' '+id)}
        closeSlip={()=>calls.push('close')} cancelStart={()=>calls.push('cancel')} {...extra}/>);
      window.render();
    `}, bundle:true, write:false, jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'},
  });
  const win = new BrowserWindow({show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
  await win.loadURL('about:blank');
  const js = code=>win.webContents.executeJavaScript(code);
  await js(bundle.outputFiles[0].text);
  const press = async (key, options={}) => {
    await js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",'+JSON.stringify({key,bubbles:true,cancelable:true,...options})+'))');
    await wait(60);
  };
  await wait(250);
  await press('F7');
  assert.ok(await js('document.querySelector("dialog[open]")?.textContent.includes("entry-1")'));
  await press('Escape');
  await press('F1');
  assert.ok(await js('document.querySelector("dialog[open]")?.textContent.includes("Keyboard guide")'));
  await press('Escape');
  await press('F2');
  await press('Enter');
  await press('F2');
  await press('ArrowDown');
  await press('F6',{repeat:true});
  await press('F6');
  await press('F2');
  await press('ArrowDown');
  await press('ArrowDown');
  await press('F6');
  await press('F2');
  await press('ArrowDown');
  await press('F8');
  await js('window.accept=true');
  await press('F8');
  await press('F3');
  await press('F4');
  await js('window.render({slip:{id:"b",stationName:"B",totalPaise:1000,paidPaise:0,paymentStatus:"unpaid"}})');
  await wait(100);
  await press('F9');
  await press('Escape');
  await js('window.render({starting:true}); document.body.insertAdjacentHTML("beforeend",\'<form data-counter-start><input></form>\'); document.querySelector("form").onsubmit=e=>{e.preventDefault();calls.push("submit")};void 0');
  await wait(100);
  await press('Enter',{ctrlKey:true});
  await press('Escape');
  await js('window.render();document.querySelector("input").focus()');
  await wait(100);
  await press('F4');
  assert.deepEqual(await js('window.calls'),['start a','pause s','resume t','stop s','floor','bills','cash b','close','submit','cancel']);
  clearTimeout(timeout);
  console.log('Keyboard guide and station shortcut checks passed.');
  app.exit(0);
}).catch(error=>{ console.error(error); app.exit(1); });
