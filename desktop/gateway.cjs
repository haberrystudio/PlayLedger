const { randomUUID, createHash, verify } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { decide } = require('./counter.cjs');
const hash = (s) => createHash('sha256').update(s).digest('hex');
const json = (body, status = 200) => Response.json(body, { status });
const unavailable = (message) => json({ message }, 503);

const extendedRoute =
  /^(pos\/(shop-sale|group-bill)|shifts\/(open|[\w-]+\/(close|cash-movement))|players|passes|passes\/[\w-]+\/redeem|inventory\/products|bookings|bookings\/[\w-]+\/status)$/;
function project(cache, e) {
  const d = cache.dashboard;
  const today = Math.floor((Date.parse(e.at) + 19800000) / 86400000);
  if (cache.revenueDay != null && today !== cache.revenueDay) d.kpis.todayRevenueInr = 0;
  cache.revenueDay = today;
  const [, id, productId] = e.path.split('/');
  let station = e.path.startsWith('stations/')
    ? d.stations.find((t) => t.id === id)
    : d.stations.find((t) => (id === 'start' ? t.id === e.body.stationId : t.sessions.some((s) => s.id === id)));
  const session = station?.sessions[0];
  const product = d.products.find(
    (p) =>
      p.id ===
      (e.path === 'inventory/products' ? e.body.id : e.path.endsWith('/extras') ? e.body.productId : productId),
  );
  const bill = d.billingSlips.find((b) => b.id === id);
  // The Bills screen submits tenders, the slip dialog submits a payment method.
  const extended = cache.lease && JSON.parse(cache.lease.payload).protocol >= 2;
  if (extended && /^slips\/[\w-]+\/settle$/.test(e.path) && bill) {
    e.path = 'bills/' + id + '/payments';
    e.body = { payments: [{ method: e.body.paymentMethod, amountPaise: bill.totalPaise - (bill.paidPaise || 0) }] };
  }
  // Normalize only a single, exact cash tender to the signed replay format.
  if (!extended && /^bills\/[\w-]+\/payments$/.test(e.path)) {
    const payments = e.body.payments;
    if (
      !bill ||
      !Array.isArray(payments) ||
      payments.length !== 1 ||
      payments[0]?.method !== 'cash' ||
      payments[0].amountPaise !== bill.totalPaise
    )
      throw Error('Offline, collect the full balance in cash only.');
    e.path = 'slips/' + id + '/settle';
    e.body = { paymentMethod: 'cash' };
  }
  if (/^bills\/[\w-]+\/(refund|discount)$/.test(e.path)) {
    if (!extended) throw Error('Reconnect to update this counter');
    delete e.body.managerPin;
  }
  if (
    !extended &&
    (extendedRoute.test(e.path) ||
      e.path === 'floor-plan' ||
      e.path.endsWith('/transfer') ||
      e.path.endsWith('/extras') ||
      e.body.advancePayments?.length)
  )
    throw Error('Reconnect to activate the updated counter');
  const duplicate =
    e.path.startsWith('stations') &&
    d.stations.some(
      (t) => t.id !== id && t.name.toLowerCase() === String(e.body.name).trim().replace(/\s+/g, ' ').toLowerCase(),
    );
  const pass = d.passes?.find((p) => p.id === id);
  const destination = d.stations.find((t) => t.id === e.body.targetStationId);
  const stationUsed =
    e.path.endsWith('/remove') &&
    [d.recentSessions, d.bookings, d.equipmentIssues].some((rows) => rows?.some((row) => row.stationId === id));
  const c = decide(e, {
    stationUsed,
    destination,
    products: d.products,
    bills: d.billingSlips,
    shift: d.openShift,
    running: d.activeSessions?.length,
    pass,
    bookings: d.bookings || [],
    customer: d.customers?.find((p) => p.id === e.body.customerId),
    phoneTaken: d.customers?.some(
      (p) =>
        p.phone &&
        p.phone ===
          String(e.body.phone || '')
            .trim()
            .slice(0, 32),
    ),
    stations: d.stations,
    duplicate,
    center: d.center,
    admin: d.admin,
    station,
    session,
    product,
    bill,
    shiftId: d.openShift?.id,
  });
  e.before = JSON.stringify(c.before ?? null);
  if (c.sales) {
    for (const sale of c.sales) d.products.find((p) => p.id === sale.productId).stockQty += sale.qtyDelta;
    d.billingSlips = d.billingSlips.filter((b) => !c.merged.includes(b.id));
    d.billingSlips.unshift(c.result);
  }
  if (c.destination) {
    station.status = 'ready';
    station.sessions = [];
    station = destination;
  }
  if (c.opened) d.openShift = c.result;
  if (c.shiftPatch) {
    Object.assign(d.openShift, c.shiftPatch);
    if (c.cashMovement) (d.openShift.cashMovements ||= []).unshift(c.cashMovement);
    if (c.shiftPatch.status === 'closed') d.openShift = null;
  }
  if (c.customer) (d.customers ||= []).unshift(c.result);
  if (c.pass) (d.passes ||= []).unshift(c.result);
  if (c.passPatch) Object.assign(pass, c.passPatch);
  if (c.newProduct) d.products.push(c.result);
  if (c.productPatch) Object.assign(product, c.productPatch);
  if (c.booking) (d.bookings ||= []).push(c.result);
  if (c.bookingStatus)
    Object.assign(
      d.bookings.find((b) => b.id === id),
      c.result,
    );
  if (c.floorPlan) {
    d.center.floorPlan = c.floorPlan;
    for (const p of c.placements)
      Object.assign(
        d.stations.find((t) => t.id === p.id),
        p.data,
      );
    c.result.stations = d.stations;
  }
  if (c.stationStatus) station.status = c.stationStatus;
  if (c.removeStation) d.stations = d.stations.filter((t) => t.id !== id);
  if (c.stationFields || c.stationStatus || c.removeStation) {
    if (c.stationFields) {
      if (id) Object.assign(station, c.stationFields);
      else d.stations.push(c.result);
    }
    d.kpis.maintenanceStations = d.stations.filter((t) => t.status === 'maintenance').length;
    d.kpis.totalStations = d.center.stationCount = d.stations.length;
    d.kpis.readyStations = d.stations.filter((t) => t.status === 'ready').length;
  }
  if (c.status) {
    const next = c.start || c.line ? c.result : { ...session, ...c.patch };
    const line = { ...next, station: { id: station.id, name: station.name, stationType: station.stationType } };
    station.sessions = c.invoice ? [] : [next];
    station.status = c.status;
    d.activeSessions = d.activeSessions.filter((s) => s.id !== next.id);
    if (!c.invoice) d.activeSessions.unshift(line);
    else {
      line.billingSlip = c.result.billingSlip;
      d.billingSlips = d.billingSlips.filter((b) => b.id !== c.result.billingSlip.id);
      d.billingSlips.unshift(c.result.billingSlip);
    }
    d.recentSessions = [line, ...d.recentSessions.filter((s) => s.id !== next.id)];
    for (const status of ['ready', 'paused', 'occupied']) {
      d.kpis[status + 'Stations'] = d.stations.filter((t) => t.status === status).length;
    }
    d.kpis.activeSessionsCount = d.activeSessions.length;
  }
  if (c.discount) {
    Object.assign(bill, c.discount);
    for (const row of d.recentSessions || []) if (row.billingSlip?.id === bill.id) row.billingSlip = bill;
  }
  if (c.payment || c.payments) {
    e.drawerId = d.openShift?.id ?? null;
    if (c.settlement) Object.assign(bill, c.settlement);
    const entries = c.payments || [c.payment];
    if (c.settlement) (bill.payments ||= []).push(...entries);
    for (const s of d.recentSessions || []) {
      if (bill && s.billingSlip?.id === bill.id) s.billingSlip = bill;
    }
    for (const payment of entries) {
      const n = payment.isRefund ? -payment.amountPaise : payment.amountPaise;
      if (d.openShift) {
        const keys =
          payment.paymentMethod === 'cash'
            ? ['currentCashPaise', 'expectedCashPaise']
            : [payment.paymentMethod === 'upi' ? 'totalUpiPaise' : 'totalCardPaise'];
        for (const key of keys) d.openShift[key] = (d.openShift[key] || 0) + n;
      }
      d.kpis.todayRevenueInr = (d.kpis.todayRevenueInr || 0) + n / 100;
    }
  }
  d.kpis.unpaidSlipsCount = d.billingSlips.filter((b) =>
    ['unpaid', 'partial', 'awaiting_payment'].includes(b.paymentStatus),
  ).length;
  if (c.movement) product.stockQty = c.stockQty;
  if (c.expense) (cache.expenses ||= []).unshift(c.expense);
  return c.result;
}

function localReport(cache, path) {
  const d = cache.dashboard;
  const q = new URLSearchParams(path.slice('reports?'.length));
  if (
    !d.admin.permissions.includes('reports:center_view') ||
    (q.get('venueId') && q.get('venueId') !== d.center.id && q.get('venueId') !== 'all')
  )
    return null;
  const from = Date.parse(q.get('from')),
    to = Date.parse(q.get('to'));
  const within = (stamp) => Date.parse(stamp) >= from && Date.parse(stamp) <= to;
  const report = {
    offline: true,
    totalSalesPaise: 0,
    playSalesPaise: 0,
    shopSalesPaise: 0,
    methodBreakdown: {},
    grossCollectionsPaise: 0,
    refundsPaise: 0,
    unpaidBalancePaise: 0,
    expensesPaise: 0,
    cashDifferencePaise: 0,
    cashOuts: [],
    cashOutTotalPaise: 0,
    previousNetCollectionsPaise: 0,
  };
  const daily = new Map(),
    games = new Map();
  function day(stamp) {
    const date = new Date(Date.parse(stamp) + 19800000).toISOString().slice(0, 10);
    if (!daily.has(date)) daily.set(date, { date, salesPaise: 0, collectedPaise: 0 });
    return daily.get(date);
  }
  const bills = new Map(d.billingSlips.map((b) => [b.id, b]));
  for (const session of d.activeSessions || []) {
    if (session.billingSlip?.paymentStatus === 'draft_open') bills.set(session.billingSlip.id, session.billingSlip);
  }
  for (const bill of bills.values()) {
    const stamp = bill.saleDate || bill.issuedAt;
    if (bill.paymentStatus !== 'draft_open' && within(stamp)) {
      report.totalSalesPaise += bill.totalPaise;
      report.unpaidBalancePaise += Math.max(0, bill.totalPaise - bill.paidPaise);
      report[bill.billType === 'shop' ? 'shopSalesPaise' : 'playSalesPaise'] += bill.totalPaise;
      day(stamp).salesPaise += bill.totalPaise;
      const type = bill.stationType;
      if (!games.has(type)) games.set(type, { stationType: type, bills: 0, salesPaise: 0 });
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
  report.daily = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
  report.byGame = [...games.values()];
  return report;
}

function createGateway({
  file,
  api,
  publicKey,
  version,
  safeStorage,
  status,
  channel = 'stable',
  onRelease = () => {},
  localFirst = false,
  managed = false,
}) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('Windows secure storage unavailable');
  const db = new DatabaseSync(file);
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS records (k TEXT PRIMARY KEY, v BLOB NOT NULL)',
  );
  const { localStore, pinVault } = require('./local-store.cjs');
  const store = localStore(db, file, safeStorage);
  const { read, save } = store;
  const vault = pinVault(store, 'pin:' + hash(api));
  const backupTimer =
    file !== ':memory:' &&
    setInterval(() => {
      try {
        store.backup();
      } catch {
        status('Local backup failed. Check available disk space.');
      }
    }, 6 * 3600000);
  const forget = (key) => db.prepare('DELETE FROM records WHERE k=?').run(key);
  const machine = read('machine') || randomUUID();
  save('machine', machine);
  let failures = 0,
    lastBeat = 0;
  const log = (key, cache, item, state, reason = '') => {
    const { id, at, path } = item.event;
    (cache.history ||= []).unshift({
      id,
      at,
      path,
      state,
      reason: String(reason).slice(0, 200),
      updated: new Date().toISOString(),
    });
    cache.history.length = Math.min(cache.history.length, 250);
    save(key, cache);
  };
  const history = () => {
    const key = current && read(account(current));
    const cache = key && read(key);
    if (!granted(cache, true) || cache?.revoked) return [];
    return [
      ...cache.queue.map(({ event: { id, at, path } }, i) => ({
        id,
        at,
        path,
        state: !i && cache.blocked ? 'Failed' : 'Pending',
        reason: !i ? cache.blocked || '' : '',
      })),
      ...(cache.history || []),
    ];
  };
  let closed = false,
    polling = false,
    blockedKey;
  let current,
    chain = Promise.resolve(),
    nextPoll = 0,
    retryAt = 0;
  const serial = (fn) => {
    const result = chain.then(fn);
    chain = result.catch(() => {});
    return result;
  };
  const scope = (d) => hash(api + ':' + d.admin.id + ':' + d.center.id);
  const account = (auth) => 'auth:' + hash(api + auth);
  function granted(cache, grace = false) {
    if (!cache?.lease || !publicKey) return false;
    const { payload, signature } = cache.lease;
    if (!verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64'))) return false;
    const g = JSON.parse(payload);
    const now = Date.now();
    return (
      g.machine === machine &&
      g.adminId === cache.dashboard.admin.id &&
      g.venueId === cache.dashboard.center.id &&
      now >= Math.max(g.issued, cache.last || 0) - 60000 &&
      now < g.expires + (grace ? 3 * 86400000 : 0)
    );
  }
  async function cloud(path, auth, method = 'GET', body, operation) {
    const url = new URL('/v1/center-admin/' + path, api);
    if (!url.pathname.startsWith('/v1/center-admin/') || url.origin !== new URL(api).origin)
      throw Error('Invalid route');
    const headers = { 'content-type': 'application/json' };
    if (auth) headers.authorization = auth;
    if (operation) headers['x-operation-id'] = operation;
    return fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(method === 'GET' ? 3500 : path === 'desktop/sync' ? 6000 : 12000),
      redirect: 'error',
    });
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
        cache.blocked = String(reason).slice(0, 200);
        log(key, cache, item, 'Failed', reason);
        lastBeat = 0;
        nextPoll = Date.now() + 5000;
        status('Sync blocked · ' + cache.queue.length + ' pending · ' + reason);
        return res.status;
      }
      if ((await res.json()).id !== item.event.id) throw Error('Invalid acknowledgment');
      blockedKey = undefined;
      cache.queue.shift();
      delete cache.blocked;
      log(key, cache, item, 'Completed');
      if (!cache.queue.length) lastBeat = 0;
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
    if (managed && cache.lease && (Date.now() - lastBeat > 25000 || cache.blocked || cache.revoked)) {
      const beat = await cloud(
        'desktop/heartbeat',
        auth,
        'POST',
        JSON.stringify({
          lease: cache.lease,
          version,
          channel,
          pending: cache.queue.length,
          blocked: !!cache.blocked,
          eventId: cache.queue[0]?.event.id,
        }),
      ).catch(() => null);
      if (beat?.status === 403 || beat?.status === 401) {
        cache.revoked = true;
        save(key, cache);
        status('Device access suspended · contact administrator');
        return unavailable('Counter access suspended.');
      }
      if (beat?.ok) {
        const info = await beat.json();
        lastBeat = Date.now();
        delete cache.revoked;
        if (info.retry) {
          cache.blocked = null;
          blockedKey = undefined;
        }
        save(key, cache);
        onRelease(info.release);
      }
    }
    if (cache.revoked && cache.lease) return unavailable('Reconnect for device authorization.');
    if (cache.blocked && managed) {
      status('Sync blocked · ' + cache.queue.length + ' pending · ' + cache.blocked);
      return granted(cache, true) ? json(cache.dashboard) : unavailable('Administrator review required.');
    }
    if (cache.queue.length) {
      // A new login can resume the queue only after the server confirms its scope.
      save(account(auth), key);
      let blocked;
      try {
        blocked = await flush(auth, key, cache);
      } catch {
        return disconnected(auth, 'dashboard', 'GET');
      }
      if (blocked)
        return [401, 403].includes(blocked)
          ? json({ message: 'Sign in again' }, blocked)
          : granted(cache, true)
            ? json(cache.dashboard)
            : unavailable('Sync needs review');
      if (cache.queue.length) {
        status('Syncing · ' + cache.queue.length + ' pending');
        nextPoll = 0;
        setImmediate(tick);
        return granted(cache, true) ? json(cache.dashboard) : unavailable('Syncing saved activity. Please wait.');
      }
      try {
        const fresh = await cloud('dashboard', auth);
        if (fresh.status >= 500) throw Error('Dashboard unavailable');
        if (!fresh.ok) {
          if ([401, 403].includes(fresh.status)) {
            forget(account(auth));
            current = undefined;
            status('Access expired');
          }
          return fresh;
        }
        data = await fresh.json();
      } catch {
        return disconnected(auth, 'dashboard', 'GET');
      }
      if (scope(data) !== key) return unavailable('Center changed. Reload.');
    }
    failures = 0;
    retryAt = 0;
    cache.dashboard = data;
    cache.revenueDay = Math.floor((Date.now() + 19800000) / 86400000);
    if (!data.admin.permissions.includes('shift:operate')) delete cache.expenses;
    if (
      data.admin.permissions.includes('shift:operate') &&
      (!cache.expensesAt || Date.now() - cache.expensesAt > 300000)
    ) {
      const expenses = await cloud('expenses', auth).catch(() => null);
      if (expenses?.ok) {
        cache.expenses = await expenses.json();
        cache.expensesAt = Date.now();
      }
    }
    if (publicKey && (!granted(cache) || Date.now() - JSON.parse(cache.lease.payload).issued > 300000)) {
      const r = await cloud('desktop/lease', auth, 'POST', JSON.stringify({ machine, version })).catch(() => null);
      if (r?.ok) {
        cache.lease = await r.json();
        delete cache.revoked;
      } else if (managed && r?.status === 403) {
        cache.revoked = true;
        save(key, cache);
        save(account(auth), key);
        status('Device access suspended · contact administrator');
        return unavailable('Counter access suspended.');
      } else if (r && r.status < 500) cache.lease = null;
    }
    save(key, cache);
    save(account(auth), key);
    const pinKey = 'pin:' + hash(api);
    const pin = read(pinKey);
    if (pin && pin.scope === key && pin.auth !== auth && granted(cache) && !cache.revoked) {
      forget(account(pin.auth));
      save(pinKey, { ...pin, auth });
    }
    current = auth;
    if (cache.revoked) return unavailable('Reconnect for device authorization.');
    status(granted(cache) ? 'Online · synced' : 'Online only · offline license unavailable');
    return json(data);
  }
  function disconnected(auth, path, method, body, operation) {
    retryAt = Date.now() + Math.min(120000, 5000 * 2 ** Math.min(5, failures++));
    nextPoll = retryAt;
    return offline(auth, path, method, body, operation);
  }
  function offline(auth, path, method, body, operation) {
    const key = read(account(auth));
    const cache = key && read(key);
    if (cache?.revoked) return unavailable('Device is suspended.');
    if ((cache?.blocked || (blockedKey && blockedKey === key)) && cache?.queue.length && method !== 'GET')
      return unavailable('Resolve the sync conflict before making changes.');
    const finish = /^sessions\/[\w-]+\/(resume|stop)$/.test(path);
    const windingDown = !granted(cache) && granted(cache, true);
    if (!granted(cache) && !(windingDown && (finish || path === 'dashboard')))
      return unavailable('Reconnect to validate this device and membership.');
    current = auth;
    status(
      (windingDown ? 'License expired · finish existing play only · ' : 'Offline · ') +
        cache.queue.length +
        ' pending',
    );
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
    if (method === 'DELETE' && /^stations\/[\w-]+$/.test(path) && JSON.parse(cache.lease.payload).protocol === 2) {
      method = 'POST';
      path += '/remove';
    }
    if (method === 'PATCH' && path.startsWith('bookings/') && extendedRoute.test(path)) method = 'POST';
    if (method === 'PUT' && path === 'floor-plan' && JSON.parse(cache.lease.payload).protocol === 2)
      method = 'POST';
    if (method === 'PATCH' && /^stations\/[\w-]+$/.test(path) && JSON.parse(cache.lease.payload).protocol >= 2) {
      method = 'POST';
      path += '/edit';
    }
    if (path.startsWith('stations') && JSON.parse(cache.lease.payload).protocol !== 2)
      return unavailable('Refresh your counter authorization online.');
    if (method !== 'POST') return unavailable('Reconnect for this action.');
    const opKey = operation && hash(key + ':' + path + ':' + operation);
    const digest = opKey && hash(body || '{}');
    const prior = opKey && store.receipt(opKey);
    if (prior)
      return prior.digest === digest
        ? json(prior.result)
        : json({ message: 'Operation already used for a different request' }, 409);
    const event = { path, id: randomUUID(), at: new Date().toISOString(), body: JSON.parse(body || '{}') };
    let result;
    try {
      result = project(cache, event);
    } catch (err) {
      return json({ message: err.message }, 409);
    }
    if (path.endsWith('/transfer') && event.body.previewOnly) return json(result);
    cache.last = Date.now();
    cache.queue.push({ lease: cache.lease, event });
    // Commit the encrypted snapshot and event in the same SQLite transaction.
    save(key, cache, opKey ? { opKey, digest, result } : undefined);
    status((localFirst && !retryAt ? 'Saved locally · ' : 'Offline · ') + cache.queue.length + ' pending');
    return json(result);
  }
  async function request(path, auth, method, body, operation, background = false) {
    if (path === 'logout') {
      current = undefined;
      forget(account(auth));
      if (read('pin:' + hash(api))?.auth === auth) forget('pin:' + hash(api));
      status('Signed out');
      return cloud(path, auth, method, body).catch(() => json({ ok: true }));
    }
    if (!auth) return cloud(path, auth, method, body);
    const key = read(account(auth));
    const cache = key && read(key);
    if (
      localFirst &&
      cache &&
      cache.revenueDay !== Math.floor((Date.now() + 19800000) / 86400000) &&
      cache.revenueDay != null
    )
      cache.dashboard.kpis.todayRevenueInr = 0;
    if (cache?.revoked && path !== 'dashboard') return unavailable('Device is suspended.');
    if (localFirst && !background && !cache?.revoked && granted(cache, true)) {
      if (method === 'GET' && path === 'dashboard') {
        current = auth;
        return json(cache.dashboard);
      }
      if (
        JSON.parse(cache.lease.payload).protocol === 2 &&
        ((method === 'POST' &&
          /^bills\/[\w-]+\/(refund|discount)$/.test(path) &&
          ['OWNER', 'CENTER_ADMIN'].includes(cache.dashboard.admin.canonicalRole)) ||
          (extendedRoute.test(path) && method === 'POST' && !(path === 'pos/shop-sale' && JSON.parse(body || '{}').customerId)) ||
          (path.startsWith('bookings/') && extendedRoute.test(path) && method === 'PATCH' &&
            ['cancelled','no_show'].includes(JSON.parse(body || '{}').status)) ||
          (path === 'floor-plan' && method === 'PUT') ||
          (path === 'stations' && method === 'POST') ||
          (['PATCH', 'DELETE'].includes(method) && /^stations\/[\w-]+$/.test(path)))
      ) {
        const result = offline(auth, path, method, body, operation);
        if (result.ok) nextPoll = Math.max(retryAt, Date.now() + 1000);
        return result;
      }
      if (
        method === 'POST' &&
        /^(sessions\/(start|[\w-]+\/(pause|resume|extend|stop|extras|transfer))|expenses|inventory\/products\/[\w-]+\/adjust|slips\/[\w-]+\/settle|bills\/[\w-]+\/payments)$/.test(
          path,
        )
      ) {
        const payload = JSON.parse(body || '{}');
        const bill = cache.dashboard.billingSlips.find((b) => b.id === path.split('/')[1]);
        if (
          operation && store.receipt(hash(key + ':' + path + ':' + operation))
        ) return offline(auth, path, method, body, operation);
        if (
          !payload.bookingId &&
          !payload.markPaid &&
          !payload.startedMinutesAgo &&
          !payload.customerId &&
          (!bill ||
            (!bill.customerId &&
              !bill.depositAppliedPaise &&
              !bill.items?.some((i) => i.productId && !i.stockDeducted)))
        ) {
          const result = offline(auth, path, method, body, operation);
          if (result.ok) {
            nextPoll = Math.max(retryAt, Date.now() + 1000);
            return result;
          }
        }
      }
    }
    if (cache && Date.now() < retryAt) return offline(auth, path, method, body, operation);
    if (method === 'GET' && path !== 'dashboard' && cache?.queue.length) return offline(auth, path, method);
    if (method !== 'GET' && cache) {
      // Probe first. Never locally duplicate an online write that timed out.
      let probe;
      try {
        probe = await cloud('dashboard', auth);
      } catch {
        return disconnected(auth, path, method, body, operation);
      }
      if (probe.status >= 500) return disconnected(auth, path, method, body, operation);
      if (!probe.ok) {
        if ([401, 403].includes(probe.status)) forget(account(auth));
        return probe;
      }
      let live;
      try {
        live = await probe.json();
      } catch {
        return disconnected(auth, path, method, body, operation);
      }
      if (scope(live) !== key) {
        forget(account(auth));
        return unavailable('Center changed. Refresh first.');
      }
      if (managed && live.center.pcCounterId && live.center.pcCounterId !== machine) {
        forget(account(auth));
        return unavailable('The assigned counter changed. Reopen the center.');
      }
      if (managed && !cache.queue.length && granted(cache)) {
        cache.dashboard = live;
        save(key, cache);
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
    if (
      managed &&
      cache &&
      !cache.queue.length &&
      granted(cache) &&
      method === 'POST' &&
      !cache.blocked &&
      /^(sessions\/(start|[\w-]+\/(pause|resume|extend|stop|extras|transfer))|expenses|inventory\/products\/[\w-]+\/adjust|slips\/[\w-]+\/settle|bills\/[\w-]+\/payments)$/.test(
        path,
      )
    ) {
      const payload = JSON.parse(body || '{}');
      const bill = cache.dashboard.billingSlips.find((b) => b.id === path.split('/')[1]);
      const simpleBill =
        !bill || (!bill.customerId && !bill.depositAppliedPaise && !bill.items?.some((item) => item.productId));
      if (simpleBill && !payload.bookingId && !payload.markPaid) {
        const local = offline(auth, path, method, body, operation);
        if (local.ok) {
          const pending = read(key);
          try {
            const rejected = await flush(auth, key, pending);
            if (rejected) return unavailable('Saved locally for review. Do not repeat this action.');
            status('Online · synced');
          } catch {
            disconnected(auth, 'dashboard', 'GET');
          }
          return local;
        }
      }
    }
    let res;
    try {
      res = await cloud(path, auth, method, body, operation);
    } catch {
      if (method === 'GET') return disconnected(auth, path, method);
      return unavailable('Could not confirm this action. Refresh before retrying.');
    }
    if (res.status >= 500 && method === 'GET' && cache) return disconnected(auth, path, method);
    if (background && res.status === 401 && granted(cache)) {
      status('Offline · sign in online to resume syncing');
      nextPoll = Date.now() + 120000;
      return json(cache.dashboard);
    }
    if (res.status === 401 || (path === 'dashboard' && res.status === 403)) {
      current = undefined;
      forget(account(auth));
      status('Access expired');
    }
    if (!res.ok) return res;
    if (path === 'dashboard') {
      let data;
      try {
        data = await res.json();
      } catch {
        return disconnected(auth, path, method);
      }
      return refresh(auth, data);
    }
    if (localFirst && method !== 'GET' && current && !path.endsWith('/switch')) {
      // Fetch the canonical state after online-only writes before serving cached reads.
      const live = await cloud('dashboard', auth).catch(() => null);
      if (live?.ok) {
        const dashboard = await live.json().catch(() => null);
        if (dashboard && scope(dashboard) === key) await refresh(auth, dashboard);
      } else nextPoll = 0;
    }
    if (path.endsWith('/switch')) {
      forget(account(auth));
      current = undefined;
    }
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
      if (current && !closed) await request('dashboard', current, 'GET', undefined, undefined, true);
    })
      .catch(() => status('Check connection · sync pending'))
      .finally(() => {
        polling = false;
        if (!nextPoll) setImmediate(tick);
      });
  }
  const poll = setInterval(tick, 1000);
  return {
    machine,
    history,
    backup: () => serial(() => store.backup()),
    hasPin: vault.exists,
    enroll: (pin, auth) =>
      serial(async () => {
        if (!current || current !== auth) return false;
        const key = current && read(account(current));
        const cache = key && read(key);
        if (!granted(cache) || cache.revoked) return false;
        return vault.enroll(pin, current, key);
      }),
    unlock: (pin) =>
      serial(async () => {
        const auth = await vault.unlock(pin);
        const key = auth && read(account(auth));
        const cache = key && read(key);
        if (!granted(cache, true) || cache.revoked || read('pin:' + hash(api))?.scope !== key) return;
        current = auth;
        nextPoll = 0;
        return auth;
      }),
    hasPending() {
      return db
        .prepare('SELECT k FROM records WHERE length(k)=64')
        .all()
        .some((row) => read(row.k)?.queue?.length);
    },
    retry() {
      retryAt = 0;
      nextPoll = 0;
      tick();
    },
    run: (...args) => serial(() => request(...args)),
    close() {
      closed = true;
      clearInterval(poll);
      clearInterval(backupTimer);
      db.close();
    },
  };
}
module.exports = { createGateway, project, localReport };
