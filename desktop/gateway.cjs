const { randomUUID, createHash, verify } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { decide } = require('./counter.cjs');
const hash = s => createHash('sha256').update(s).digest('hex');
const json = (body, status = 200) => Response.json(body, { status });
const unavailable = message => json({ message }, 503);

function project(cache, e) {
  const d = cache.dashboard;
  const [, id, productId] = e.path.split('/');
  const station = d.stations.find(t => id === 'start' ? t.id === e.body.stationId : t.sessions.some(s => s.id === id));
  const session = station?.sessions[0];
  const product = d.products.find(p => p.id === productId);
  const bill = d.billingSlips.find(b => b.id === id);
  // The Bills screen submits tenders, the slip dialog submits a payment method.
  // Normalize only a single, exact cash tender to the signed replay format.
  if (/^bills\/[\w-]+\/payments$/.test(e.path)) {
    const payments = e.body.payments;
    if (!bill || !Array.isArray(payments) || payments.length !== 1 ||
        payments[0]?.method !== 'cash' || payments[0].amountPaise !== bill.totalPaise)
      throw Error('Offline, collect the full balance in cash only.');
    e.path = 'slips/' + id + '/settle';
    e.body = { paymentMethod: 'cash' };
  }
  const c = decide(e, { center: d.center, admin: d.admin, station, session, product, bill, shiftId: d.openShift?.id });
  e.before = JSON.stringify(c.before ?? null);
  if (c.status) {
    const next = c.start || { ...session, ...c.patch };
    const line = { ...next, station: { id: station.id, name: station.name, stationType: station.stationType } };
    station.sessions = c.invoice ? [] : [next];
    station.status = c.status;
    d.activeSessions = d.activeSessions.filter(s => s.id !== next.id);
    if (!c.invoice) d.activeSessions.unshift(line);
    else {
      line.billingSlip = c.result.billingSlip;
      d.billingSlips.unshift(c.result.billingSlip);
    }
    d.recentSessions = [line, ...d.recentSessions.filter(s => s.id !== next.id)];
    for (const status of ['ready','paused','occupied']) {
      d.kpis[status + 'Stations'] = d.stations.filter(t => t.status === status).length;
    }
    d.kpis.activeSessionsCount = d.activeSessions.length;
  }
  if (c.payment) {
    e.drawerId = d.openShift?.id ?? null;
    Object.assign(bill, c.settlement);
    (bill.payments ||= []).push(c.payment);
    for (const s of d.recentSessions || []) {
      if (s.billingSlip?.id === bill.id) s.billingSlip = bill;
    }
    if (d.openShift) {
      d.openShift.currentCashPaise += bill.totalPaise;
      d.openShift.expectedCashPaise += bill.totalPaise;
    }
    d.kpis.todayRevenueInr += bill.totalInr;
  }
  d.kpis.unpaidSlipsCount = d.billingSlips.filter(b => b.paymentStatus !== 'paid').length;
  if (c.movement) product.stockQty = c.stockQty;
  if (c.expense) (cache.expenses ||= []).unshift(c.expense);
  return c.result;
}

function localReport(cache, path) {
  const d = cache.dashboard;
  const q = new URLSearchParams(path.slice('reports?'.length));
  if (!d.admin.permissions.includes('reports:center_view') ||
      (q.get('venueId') && q.get('venueId') !== d.center.id && q.get('venueId') !== 'all')) return null;
  const from = Date.parse(q.get('from')), to = Date.parse(q.get('to'));
  const within = stamp => Date.parse(stamp) >= from && Date.parse(stamp) <= to;
  const report = { offline:true, totalSalesPaise:0, playSalesPaise:0, shopSalesPaise:0, methodBreakdown:{},
    grossCollectionsPaise:0, refundsPaise:0, unpaidBalancePaise:0, expensesPaise:0,
    cashDifferencePaise:0, cashOuts:[], cashOutTotalPaise:0, previousNetCollectionsPaise:0 };
  const daily = new Map(), games = new Map();
  function day(stamp) {
    const date = new Date(Date.parse(stamp) + 19800000).toISOString().slice(0,10);
    if (!daily.has(date)) daily.set(date,{date,salesPaise:0,collectedPaise:0});
    return daily.get(date);
  }
  for (const bill of d.billingSlips) {
    const stamp = bill.saleDate || bill.issuedAt;
    if (within(stamp)) {
      report.totalSalesPaise += bill.totalPaise;
      report.unpaidBalancePaise += Math.max(0,bill.totalPaise - bill.paidPaise);
      report[bill.billType === 'shop' ? 'shopSalesPaise' : 'playSalesPaise'] += bill.totalPaise;
      day(stamp).salesPaise += bill.totalPaise;
      const type = bill.stationType;
      if (!games.has(type)) games.set(type,{stationType:type,bills:0,salesPaise:0});
      games.get(type).bills++;
      games.get(type).salesPaise += bill.totalPaise;
    }
    for (const p of bill.payments || []) {
      if (!within(p.collectedAt)) continue;
      const n = Math.abs(p.amountPaise);
      report[p.isRefund ? 'refundsPaise' : 'grossCollectionsPaise'] += n;
      const signed = p.isRefund ? -n : n;
      day(p.collectedAt).collectedPaise += signed;
      report.methodBreakdown[p.paymentMethod] = (report.methodBreakdown[p.paymentMethod] || 0) + signed;
    }
  }
  for (const e of cache.expenses || []) if (within(e.spentOn)) report.expensesPaise += e.amountPaise;
  report.netCollectionsPaise = report.grossCollectionsPaise - report.refundsPaise;
  report.daily = [...daily.values()].sort((a,b)=>a.date.localeCompare(b.date));
  report.byGame = [...games.values()];
  return report;
}

function createGateway({ file, api, publicKey, version, safeStorage, status, channel="stable", onRelease=()=>{}, managed=false }) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('Windows secure storage unavailable');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS records (k TEXT PRIMARY KEY, v BLOB NOT NULL)');
  const read = key => {
    const row = db.prepare('SELECT v FROM records WHERE k=?').get(key);
    return row && JSON.parse(safeStorage.decryptString(Buffer.from(row.v)));
  };
  const save = (key, obj) => db.prepare('INSERT OR REPLACE INTO records VALUES (?,?)').run(key, safeStorage.encryptString(JSON.stringify(obj)));
  const forget = key => db.prepare('DELETE FROM records WHERE k=?').run(key);
  const machine = read('machine') || randomUUID();
  save('machine', machine);
  let failures = 0, lastBeat = 0;
  const log = (key,cache,item,state,reason='') => {
    const {id,at,path} = item.event;
    (cache.history ||= []).unshift({id,at,path,state,reason:String(reason).slice(0,200),updated:new Date().toISOString()});
    cache.history.length=Math.min(cache.history.length,250);
    save(key,cache);
  };
  const history = () => {
    const key = current && read(account(current));
    const cache = key && read(key);
    if (!granted(cache,true) || cache?.revoked) return [];
    return [...cache.queue.map(({event:{id,at,path}},i)=>({id,at,path,state:!i&&cache.blocked?'Failed':'Pending',
      reason:!i?cache.blocked||'':''})),...(cache.history||[])];
  };
  let closed = false, polling = false, blockedKey;
  let current, chain = Promise.resolve(), nextPoll = 0, retryAt = 0;
  const serial = fn => {
    const result = chain.then(fn);
    chain = result.catch(() => {});
    return result;
  };
  const scope = d => hash(api + ':' + d.admin.id + ':' + d.center.id);
  const account = auth => 'auth:' + hash(api + auth);
  function granted(cache, grace = false) {
    if (!cache?.lease || !publicKey) return false;
    const { payload, signature } = cache.lease;
    if (!verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64'))) return false;
    const g = JSON.parse(payload);
    const now = Date.now();
    return g.machine === machine && g.adminId === cache.dashboard.admin.id && g.venueId === cache.dashboard.center.id &&
      now >= Math.max(g.issued, cache.last || 0) - 60000 && now < g.expires + (grace ? 86400000 : 0);
  }
  async function cloud(path, auth, method = 'GET', body, operation) {
    const url = new URL('/v1/center-admin/' + path, api);
    if (!url.pathname.startsWith('/v1/center-admin/') || url.origin !== new URL(api).origin) throw Error('Invalid route');
    const headers = { 'content-type': 'application/json' };
    if (auth) headers.authorization = auth;
    if (operation) headers['x-operation-id'] = operation;
    return fetch(url, { method, headers, body, signal: AbortSignal.timeout(method === 'GET' ? 3500 : path === 'desktop/sync' ? 6000 : 12000), redirect: 'error' });
  }
  async function flush(auth, key, cache) {
    // One durable checkpoint per acknowledged operation. A lost response retries the same event UUID.
    // Yield between events so a long queue cannot starve a foreground request.
    if (cache.queue.length) {
      status('Syncing · ' + cache.queue.length + ' pending');
      const item = cache.queue[0];
      const res = await cloud('desktop/sync', auth, 'POST', JSON.stringify(item));
      if (!res.ok) {
        if (res.status >= 500 || res.status === 408 || res.status === 429) throw Error('Try later');
        blockedKey = key;
        if (res.status === 401 || res.status === 403) {
          forget(account(auth));
          current = undefined;
        }
        const reason = (await res.json().catch(() => ({}))).message || 'Review required';
        cache.blocked=String(reason).slice(0,200);
        log(key,cache,item,'Failed',reason);
        lastBeat=0;
        nextPoll=Date.now()+5000;
        status('Sync blocked · ' + cache.queue.length + ' pending · ' + reason);
        return res.status;
      }
      if ((await res.json()).id !== item.event.id) throw Error('Invalid acknowledgment');
      blockedKey = undefined;
      cache.queue.shift();
      delete cache.blocked;
      log(key,cache,item,'Completed');
      if (!cache.queue.length) lastBeat=0;
    }
    return 0;
  }
  async function refresh(auth, data) {
    const key = scope(data);
    const cache = read(key) || { queue: [] };
    if (data.center.status === 'suspended' || (data.center.pcCounterId && data.center.pcCounterId !== machine)) {
      current = undefined;
      forget(account(auth));
      status('Offline mode disabled for this counter');
      return json(data);
    }
    current = auth;
    if (managed && cache.lease && (Date.now()-lastBeat>25000 || cache.blocked || cache.revoked)) {
      const beat = await cloud('desktop/heartbeat',auth,'POST',JSON.stringify({
        lease:cache.lease,version,channel,pending:cache.queue.length,blocked:!!cache.blocked,
        eventId:cache.queue[0]?.event.id
      })).catch(()=>null);
      if (beat?.status===403 || beat?.status===401) {
        cache.revoked=true;
        save(key,cache);
        status('Device access suspended · contact administrator');
        return unavailable('Counter access suspended.');
      }
      if (beat?.ok) {
        const info=await beat.json();
        lastBeat=Date.now();
        delete cache.revoked;
        if (info.retry) {
          cache.blocked=null;
          blockedKey=undefined;
        }
        save(key,cache);
        onRelease(info.release);
      }
    }
    if (cache.revoked && cache.lease) return unavailable('Reconnect for device authorization.');
    if (cache.blocked && managed) {
      status('Sync blocked · '+cache.queue.length+' pending · '+cache.blocked);
      return granted(cache,true)?json(cache.dashboard):unavailable('Administrator review required.');
    }
    if (cache.queue.length) {
      // A new login can resume the queue only after the server confirms its scope.
      save(account(auth), key);
      let blocked;
      try { blocked = await flush(auth, key, cache); }
      catch { return disconnected(auth, 'dashboard', 'GET'); }
      if (blocked) return [401,403].includes(blocked) ? json({ message: 'Sign in again' }, blocked) : granted(cache,true) ? json(cache.dashboard) : unavailable('Sync needs review');
      if (cache.queue.length) {
        status('Syncing · ' + cache.queue.length + ' pending');
        nextPoll = 0;
        setImmediate(tick);
        return granted(cache,true) ? json(cache.dashboard) : unavailable('Syncing saved activity. Please wait.');
      }
      try {
        const fresh = await cloud('dashboard', auth);
        if (fresh.status >= 500) throw Error('Dashboard unavailable');
        if (!fresh.ok) {
          if ([401,403].includes(fresh.status)) {
            forget(account(auth));
            current = undefined;
            status('Access expired');
          }
          return fresh;
        }
        data = await fresh.json();
      } catch { return disconnected(auth, 'dashboard', 'GET'); }
      if (scope(data) !== key) return unavailable('Center changed. Reload.');
    }
    failures = 0;
    retryAt = 0;
    cache.dashboard = data;
    if (cache.expenses === undefined && data.admin.permissions.includes('shift:operate')) {
      const expenses = await cloud('expenses', auth).catch(() => null);
      if (expenses?.ok) cache.expenses = await expenses.json();
    }
    if (publicKey && (!granted(cache) || Date.now() - JSON.parse(cache.lease.payload).issued > 300000)) {
      const r = await cloud('desktop/lease', auth, 'POST', JSON.stringify({ machine, version })).catch(() => null);
      if (r?.ok) {
        cache.lease = await r.json();
        delete cache.revoked;
      } else if (managed && r?.status===403) {
        cache.revoked=true;
        save(key,cache);
        save(account(auth),key);
        status('Device access suspended · contact administrator');
        return unavailable('Counter access suspended.');
      }
      else if (r && r.status < 500) cache.lease = null;
    }
    save(key, cache);
    save(account(auth), key);
    current = auth;
    if (cache.revoked) return unavailable('Reconnect for device authorization.');
    status(granted(cache) ? 'Online · synced' : 'Online only · offline license unavailable');
    return json(data);
  }
  function disconnected(auth, path, method, body) {
    retryAt = Date.now() + Math.min(120000,5000 * 2 ** Math.min(5,failures++));
    nextPoll = retryAt;
    return offline(auth, path, method, body);
  }
  function offline(auth, path, method, body) {
    const key = read(account(auth));
    const cache = key && read(key);
    if (cache?.revoked) return unavailable('Device is suspended.');
    if ((cache?.blocked || (blockedKey && blockedKey === key)) && cache?.queue.length && method !== 'GET')
      return unavailable('Resolve the sync conflict before making changes.');
    const finish = /^sessions\/[\w-]+\/(resume|stop)$/.test(path);
    const windingDown = !granted(cache) && granted(cache, true);
    if (!granted(cache) && !(windingDown && (finish || path === 'dashboard'))) return unavailable('Reconnect to validate this device and membership.');
    current = auth;
    status((windingDown ? 'License expired · finish existing play only · ' : 'Offline · ') + cache.queue.length + ' pending');
    if (method === 'GET') {
      if (path === 'dashboard') return json(cache.dashboard);
      if (path === 'expenses' && cache.expenses) return json(cache.expenses);
      if (path.startsWith('reports?')) {
        const report = localReport(cache, path);
        if (report) {
          status('Offline · partial report for this center only');
          return json(report);
        }
      }
      return unavailable('This view requires a connection.');
    }
    if (method !== 'POST') return unavailable('Reconnect for this action.');
    const event = { path, id: randomUUID(), at: new Date().toISOString(), body: JSON.parse(body || '{}') };
    let result;
    try { result = project(cache, event); } catch (err) { return json({ message: err.message }, 409); }
    cache.last = Date.now();
    cache.queue.push({ lease: cache.lease, event });
    // Snapshot and queue are a single encrypted SQLite row, updated atomically.
    save(key, cache);
    status('Offline · ' + cache.queue.length + ' pending');
    return json(result);
  }
  async function request(path, auth, method, body, operation) {
    if (path === 'logout') {
      current = undefined;
      forget(account(auth));
      status('Signed out');
      return cloud(path, auth, method, body).catch(() => json({ ok: true }));
    }
    if (!auth) return cloud(path, auth, method, body);
    const key = read(account(auth));
    const cache = key && read(key);
    if (cache?.revoked && path!=='dashboard') return unavailable('Device is suspended.');
    if (cache && Date.now() < retryAt) return offline(auth,path,method,body);
    if (method === 'GET' && path !== 'dashboard' && cache?.queue.length) return offline(auth,path,method);
    if (method !== 'GET' && cache) {
      // Probe first. Never locally duplicate an online write that timed out.
      let probe;
      try { probe = await cloud('dashboard', auth); }
      catch { return disconnected(auth, path, method, body); }
      if (probe.status >= 500) return disconnected(auth, path, method, body);
      if (!probe.ok) {
        if ([401,403].includes(probe.status)) forget(account(auth));
        return probe;
      }
      let live;
      try { live = await probe.json(); }
      catch { return disconnected(auth,path,method,body); }
      if (scope(live) !== key) {
        forget(account(auth));
        return unavailable('Center changed. Refresh first.');
      }
      if (managed && live.center.pcCounterId && live.center.pcCounterId!==machine) {
        forget(account(auth));
        return unavailable('The assigned counter changed. Reopen the center.');
      }
      if (managed && !cache.queue.length && granted(cache)) {
        cache.dashboard=live;
        save(key,cache);
      }
      if (cache.queue.length) {
        const response = await refresh(auth, live);
        if (!response.ok) return response;
        if (!read(account(auth)) || blockedKey === key || read(key).queue.length)
          return unavailable('Please wait for pending sync before new changes.');
      }
    }
    // On a licensed counter, journal supported actions BEFORE sending. A timeout
    // retries the same signed event, never an independent second REST mutation.
    if (managed && cache && !cache.queue.length && granted(cache) && method==='POST' && !cache.blocked &&
        /^(sessions\/(start|[\w-]+\/(pause|resume|extend|stop))|expenses|inventory\/products\/[\w-]+\/adjust|slips\/[\w-]+\/settle|bills\/[\w-]+\/payments)$/.test(path)) {
      const payload = JSON.parse(body||'{}');
      const bill = cache.dashboard.billingSlips.find(b=>b.id===path.split('/')[1]);
      const simpleBill = !bill || (!bill.customerId && !bill.discountPaise && !bill.depositAppliedPaise &&
        !bill.items?.some(item=>item.productId) && bill.billType!=='group');
      if (simpleBill && !payload.bookingId && !payload.markPaid) {
        const local=offline(auth,path,method,body);
        if (local.ok) {
          const pending=read(key);
          try {
            const rejected=await flush(auth,key,pending);
            if (rejected) return unavailable('Saved locally for review. Do not repeat this action.');
            status('Online · synced');
          } catch {
            disconnected(auth,'dashboard','GET');
          }
          return local;
        }
      }
    }
    let res;
    try { res = await cloud(path, auth, method, body, operation); }
    catch {
      if (method === 'GET') return disconnected(auth, path, method);
      return unavailable('Could not confirm this action. Refresh before retrying.');
    }
    if (res.status >= 500 && method === 'GET' && cache) return disconnected(auth, path, method);
    if (res.status === 401 || (path === 'dashboard' && res.status === 403)) {
      current = undefined;
      forget(account(auth));
      status('Access expired');
    }
    if (!res.ok) return res;
    if (path === 'dashboard') {
      let data;
      try { data = await res.json(); }
      catch { return disconnected(auth, path, method); }
      return refresh(auth, data);
    }
    if (path.endsWith('/switch')) { forget(account(auth)); current = undefined; }
    if (cache && method === 'GET' && path === 'expenses') {
      cache.expenses = await res.clone().json();
      save(key, cache);
    }
    return res;
  }
  function tick() {
    if (closed || polling || !current || Date.now() < nextPoll) return;
    polling = true;
    retryAt = 0;
    nextPoll = Date.now() + 30000;
    serial(async () => {
      if (current && !closed) await request('dashboard', current, 'GET');
    }).catch(() => status('Check connection · sync pending')).finally(() => {
      polling = false;
      if (!nextPoll) setImmediate(tick);
    });
  }
  const poll = setInterval(tick, 1000);
  return {
    machine, history,
    hasPending() {
      return db.prepare('SELECT k FROM records WHERE length(k)=64').all().some(row=>read(row.k)?.queue?.length);
    },
    retry() { retryAt = 0; nextPoll = 0; tick(); },
    run: (...args) => serial(() => request(...args)),
    close() { closed = true; clearInterval(poll); db.close(); },
  };
}
module.exports = { createGateway, project, localReport };
