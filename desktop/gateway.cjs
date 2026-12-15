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
    Object.assign(bill, c.settlement);
    (bill.payments ||= []).push(c.payment);
    d.kpis.todayRevenueInr += bill.totalInr;
  }
  d.kpis.unpaidSlipsCount = d.billingSlips.filter(b => b.paymentStatus !== 'paid').length;
  if (c.movement) product.stockQty = c.stockQty;
  if (c.expense) (cache.expenses ||= []).unshift(c.expense);
  return c.result;
}

function createGateway({ file, api, publicKey, version, safeStorage, status }) {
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
  let current, chain = Promise.resolve(), nextPoll = 0;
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
    return fetch(url, { method, headers, body, signal: AbortSignal.timeout(method === 'GET' ? 3500 : 12000), redirect: 'error' });
  }
  async function flush(auth, key, cache) {
    // One durable checkpoint per acknowledged operation. A lost response retries the same event UUID.
    while (cache.queue.length) {
      const item = cache.queue[0];
      const res = await cloud('desktop/sync', auth, 'POST', JSON.stringify(item));
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) forget(account(auth));
        const reason = (await res.json().catch(() => ({}))).message || 'Review required';
        status('Sync blocked · ' + cache.queue.length + ' pending · ' + reason);
        return res.status;
      }
      if ((await res.json()).id !== item.event.id) throw Error('Invalid acknowledgment');
      cache.queue.shift();
      save(key, cache);
    }
    return 0;
  }
  async function refresh(auth, data) {
    const key = scope(data);
    const cache = read(key) || { queue: [] };
    if (cache.queue.length) {
      let blocked;
      try { blocked = await flush(auth, key, cache); }
      catch { return offline(auth, 'dashboard', 'GET'); }
      if (blocked) return [401,403].includes(blocked) ? json({ message: 'Sign in again' }, blocked) : granted(cache,true) ? json(cache.dashboard) : unavailable('Sync needs review');
      const fresh = await cloud('dashboard', auth);
      if (!fresh.ok) return fresh;
      data = await fresh.json();
      if (scope(data) !== key) return unavailable('Center changed. Reload.');
    }
    cache.dashboard = data;
    if (publicKey && (!granted(cache) || Date.now() - JSON.parse(cache.lease.payload).issued > 300000)) {
      const r = await cloud('desktop/lease', auth, 'POST', JSON.stringify({ machine, version })).catch(() => null);
      if (r?.ok) cache.lease = await r.json();
      else if (r && r.status < 500) cache.lease = null;
    }
    save(key, cache);
    save(account(auth), key);
    current = auth;
    status(granted(cache) ? 'Online · synced' : 'Online only · offline license unavailable');
    return json(data);
  }
  function offline(auth, path, method, body) {
    const key = read(account(auth));
    const cache = key && read(key);
    const finish = /^sessions\/[\w-]+\/(resume|stop)$/.test(path);
    const windingDown = !granted(cache) && granted(cache, true);
    if (!granted(cache) && !(windingDown && (finish || path === 'dashboard'))) return unavailable('Reconnect to validate this device and membership.');
    current = auth;
    status((windingDown ? 'License expired · finish existing play only · ' : 'Offline · ') + cache.queue.length + ' pending');
    if (method === 'GET') {
      if (path === 'dashboard') return json(cache.dashboard);
      if (path === 'expenses' && cache.expenses) return json(cache.expenses);
      if (path.startsWith('reports?') && cache.reports?.[path]) {
        status('Offline · saved report · ' + cache.queue.length + ' pending');
        return json(cache.reports[path]);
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
    if (method === 'GET' && path !== 'dashboard' && cache?.queue.length) return offline(auth,path,method);
    if (method !== 'GET' && cache) {
      // Probe first. Never locally duplicate an online write that timed out.
      let probe;
      try { probe = await cloud('dashboard', auth); }
      catch { return offline(auth, path, method, body); }
      if (!probe.ok) {
        if ([401,403].includes(probe.status)) forget(account(auth));
        return probe;
      }
      if (scope(await probe.json()) !== key) {
        forget(account(auth));
        return unavailable('Center changed. Refresh first.');
      }
      if (cache.queue.length && await flush(auth, key, cache)) return unavailable('Resolve pending sync before new changes.');
    }
    let res;
    try { res = await cloud(path, auth, method, body, operation); }
    catch {
      if (method === 'GET') return offline(auth, path, method);
      return unavailable('Could not confirm this action. Refresh before retrying.');
    }
    if (res.status === 401 || (path === 'dashboard' && res.status === 403)) {
      current = undefined;
      forget(account(auth));
      status('Access expired');
    }
    if (!res.ok) return res;
    if (path === 'dashboard') return refresh(auth, await res.json());
    if (path.endsWith('/switch')) { forget(account(auth)); current = undefined; }
    if (cache && method === 'GET' && (path === 'expenses' || path.startsWith('reports?'))) {
      const data = await res.clone().json();
      if (path === 'expenses') cache.expenses = data;
      else cache.reports = Object.fromEntries([...Object.entries(cache.reports || {}), [path, data]].slice(-12));
      save(key, cache);
    }
    return res;
  }
  const poll = setInterval(() => {
    if (!current || Date.now() < nextPoll) return;
    nextPoll = Date.now() + 30000;
    serial(async () => {
      if (current) await request('dashboard', current, 'GET');
    }).catch(() => status('Check connection · sync pending'));
  }, 5000);
  return { run: (...args) => serial(() => request(...args)), close: () => { clearInterval(poll); db.close(); } };
}
module.exports = { createGateway, project };
