import { calculateSegmentBillingPaise } from '../pricing/billing';
import { hasPriceOption, priceRowFor } from '../pricing/player-price-table';

// Runs against a local snapshot and again against authoritative rows in PostgreSQL.
// Never accept a client-supplied total, role, venue or actor.
export interface CounterEvent {
  id: string; at: string; path: string; body: Record<string, unknown>;
  drawerId?: string|null; before?: string; after?: string;
}
type Row = Record<string, any>;
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function integer(value: unknown, min: number, max: number) {
  const n = Number(value);
  check(Number.isSafeInteger(n) && n >= min && n <= max, 'Number outside allowed range');
  return n;
}
const inr = (n: number) => Math.round(n / 100);
const str = (s: unknown, n = 100) => typeof s === 'string' ? s.trim().slice(0, n) : '';

export function classify(path: string) {
  if (path === 'expenses') return 'shift:operate';
  if (/^inventory\/products\/[\w-]+\/adjust$/.test(path)) return 'inventory:manage';
  if (/^slips\/[\w-]+\/settle$/.test(path)) return 'billing:collect';
  if (/^sessions\/(start|[\w-]+\/(pause|resume|extend|stop))$/.test(path)) return 'session:operate';
  throw new Error('This operation needs an online connection.');
}

export function decide(e: CounterEvent, state: Row): Row {
  const { path, body: b, at, id } = e;
  const { center: v, admin, station: t, session: s, bill, product } = state;
  const venueId = v.id;
  const permission = classify(path);
  check(admin.permissions.includes(permission), 'Permission denied');
  const when = new Date(at);
  check(Number.isFinite(+when), 'Invalid counter time');
  const actorEmail = admin.email;
  if (path === 'expenses') {
    const spentOn = str(b.spentOn) || new Date(+when + 19800000).toISOString().slice(0, 10);
    check(/^\d{4}-\d\d-\d\d$/.test(spentOn) && new Date(spentOn).toISOString().startsWith(spentOn), 'Invalid date');
    const expense = { id, venueId, category: str(b.category, 40) || 'Other',
      amountPaise: integer(b.amountPaise, 100, 1000000000), note: str(b.note, 200),
      spentOn: spentOn + 'T00:00:00.000Z', paidBy: str(b.paidBy) || 'cash', actorEmail, createdAt: at };
    check(expense.paidBy === 'cash', 'Offline expenses must be cash');
    return { expense, result: expense };
  }
  if (permission === 'inventory:manage') {
    check(product, 'Product unavailable');
    const movementType = str(b.movementType) || 'receipt';
    check(['receipt','damaged','adjustment'].includes(movementType), 'Invalid movement');
    const qty = integer(b.qty, -100000, 100000);
    const qtyDelta = movementType === 'receipt' ? Math.abs(qty) : movementType === 'damaged' ? -Math.abs(qty) : qty;
    const stockQty = product.stockQty + qtyDelta;
    check(qty && stockQty >= 0, 'Insufficient stock or invalid quantity');
    return { before: product.stockQty, stockQty, result: { ...product, stockQty },
      movement: { id, venueId, productId: product.id, movementType, qtyDelta, actorEmail, reason: str(b.reason), createdAt: at } };
  }
  if (permission === 'billing:collect') {
    check(b.paymentMethod === 'cash', 'Only cash can be settled offline');
    check(bill && ['unpaid','awaiting_payment'].includes(bill.paymentStatus) && !bill.paidPaise &&
      !bill.refundedPaise && bill.totalPaise > 0 && +when >= Date.parse(bill.issuedAt), 'Refresh this bill online');
    const settlement = { paymentMethod: 'cash', paymentStatus: 'paid', paidPaise: bill.totalPaise, paidAt: at };
    const payment = { id, venueId, billId: bill.id, shiftId: bill.shiftId ?? null, paymentMethod: 'cash',
      amountPaise: bill.totalPaise, collectedBy: actorEmail, collectedAt: at };
    return { before: [bill.totalPaise, bill.paymentStatus], payment, settlement, result: { ...bill, ...settlement, payments: [...(bill.payments ?? []), payment] } };
  }
  check(t, 'Station missing');
  if (path === 'sessions/start') {
    check(t.status === 'ready' && !s && !b.bookingId, 'Only ready walk-in stations can start offline');
    check(!(b.advancePayments as unknown[] | undefined)?.length && !b.startedMinutesAgo, 'An advance or an earlier start time needs internet');
    const playerCount = integer(b.playerCount ?? 1, 1, 12);
    const extraControllers = integer(b.extraControllers ?? 0, 0, 8);
    const priceOption = str(b.priceOption, 30);
    check(!priceOption || hasPriceOption(t.playerPriceTable, priceOption), 'This station has no such price');
    const row = priceRowFor(t.playerPriceTable, playerCount, priceOption);
    const ist = new Date(+when + 19800000);
    const weekend = [0,6].includes(ist.getUTCDay());
    const peak = ist.getUTCHours() >= v.peakStartHour && ist.getUTCHours() < v.peakEndHour;
    const base = t.hourlyRatePaise || t.hourlyRateInr * 100;
    const half = t.halfHourRatePaise || t.halfHourRateInr * 100;
    const rate = weekend ? t.weekendHourlyPaise ?? Math.round(base * Math.max(100, v.weekendMultiplierPct) / 100)
      : peak ? t.peakHourlyPaise ?? Math.round(base * Math.max(100, v.peakMultiplierPct) / 100) : base;
    const segment = { stationId: t.id, stationName: priceOption ? `${t.name}, ${priceOption}` : t.name,
      stationType: t.stationType, ...(priceOption ? { priceOption } : {}), startedAt: at,
      hourlyRatePaise: row?.hour ?? rate, halfHourRatePaise: row?.half ?? Math.round(rate * half / Math.max(1, base)),
      extraControllerPaise: t.extraControllerPaise || v.extraControllerRatePaise, extraControllers, playerCount,
      perPlayerPricing: row ? false : t.perPlayerPricing };
    const sessionMode = b.sessionMode === 'open' ? 'open' : 'countdown';
    const start = { id, venueId, stationId: t.id, customerName: str(b.customerName) || 'Walk-in',
      customerPhone: str(b.customerPhone, 20) || null, groupName: str(b.groupName) || null,
      sessionMode, durationMinutes: sessionMode === 'open' ? 0 : integer(b.durationMinutes ?? 60, 15, 720),
      playerCount, extraControllers, controllersCheckedOut: 1 + extraControllers,
      startedAt: at, totalPausedSeconds: 0, pausedAt: null, pauseLogs: [], rateSegments: [segment],
      hourlyRateInr: inr(segment.hourlyRatePaise), halfHourRateInr: inr(segment.halfHourRatePaise),
      rateAmount: inr(segment.hourlyRatePaise), status: 'active' };
    return { before: [t.status, segment], start, status: 'occupied', result: start };
  }
  check(s && ['paused','active'].includes(s.status) && +when >= Date.parse(s.pausedAt || s.startedAt), 'Session changed or clock invalid');
  const action = path.split('/')[2];
  const before = [s.id, s.status, s.durationMinutes, s.totalPausedSeconds, s.pausedAt, s.extraControllers];
  const logs = [...(s.pauseLogs || [])];
  const patch: Row = {};
  if (action === 'pause') {
    check(s.status === 'active', 'Already paused');
    Object.assign(patch, { status: 'paused', pausedAt: at, pauseLogs: [...logs, { pausedAt: at }] });
  } else if (action === 'resume') {
    check(s.status === 'paused' && s.pausedAt, 'Session is not paused');
    const durationSeconds = Math.floor((+when - Date.parse(s.pausedAt)) / 1000);
    if (logs.length) logs[logs.length - 1] = { ...logs.at(-1), resumedAt: at, durationSeconds };
    Object.assign(patch, { status: 'active', pausedAt: null, pauseLogs: logs, totalPausedSeconds: s.totalPausedSeconds + durationSeconds });
  } else if (action === 'extend') {
    patch.durationMinutes = s.durationMinutes + integer(b.addMinutes, 1, 720);
  } else {
    check(!s.bookingId && !s.billingSlip && s.rateSegments?.length && !b.markPaid, 'Finish bookings and open item bills online');
    const calc = calculateSegmentBillingPaise({ segments: s.rateSegments, startedAt: new Date(s.startedAt),
      endedAt: when, totalPausedSeconds: s.totalPausedSeconds, pausedAt: s.pausedAt ? new Date(s.pausedAt) : null,
      billingRule: v.billingRule, graceMinutes: v.graceMinutes, pauseBillingMode: v.pauseBillingMode, taxRatePercent: v.taxRatePercent });
    const { totalPaise, taxPaise, wallSeconds, pausedSeconds, activeSeconds } = calc;
    const subtotalPaise = calc.playSubtotalPaise + calc.controllerSubtotalPaise;
    Object.assign(patch, { status: 'completed', endedAt: at, activeSeconds, totalPausedSeconds: pausedSeconds,
      pausedAt: null, billedAmountPaise: totalPaise, billedAmountInr: inr(totalPaise) });
    const invoice = { id, slipNumber: 'PC-' + id, venueId, sessionId: s.id, shiftId: state.shiftId ?? null,
      stationName: t.name, stationType: t.stationType, customerName: s.customerName, issuedBy: actorEmail,
      issuedAt: at, saleDate: at, startedAt: s.startedAt, endedAt: at, wallSeconds, pausedSeconds, activeSeconds,
      hourlyRateInr: s.hourlyRateInr, halfHourRateInr: s.halfHourRateInr, billingRule: v.billingRule,
      subtotalPaise, taxPaise, totalPaise, subtotalInr: inr(subtotalPaise), taxInr: inr(taxPaise), totalInr: inr(totalPaise),
      paymentStatus: 'unpaid', paymentMethod: 'pending', paidPaise: 0 };
    const items = [calc.playSubtotalPaise, calc.controllerSubtotalPaise].map((amount, i) => ({
      itemType: i ? 'controller' : 'play', description: i ? 'Extra controllers' : 'Play time',
      unitPricePaise: amount, totalPaise: amount })).filter(item => item.totalPaise > 0);
    return { before: [...before, totalPaise, invoice.shiftId], patch, invoice, items, status: 'ready',
      result: { session: { ...s, ...patch }, billingSlip: { ...invoice, items, payments: [] } } };
  }
  return { before, patch, status: (patch.status ?? s.status) === 'paused' ? 'paused' : 'occupied', result: { ...s, ...patch } };
}
