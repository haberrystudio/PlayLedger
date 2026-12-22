import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PricingService } from '../pricing/pricing.service';
import { SessionsService } from './sessions.service';

const MIN = 60_000;

/** A tiny in-memory database: enough of Prisma for starting, ending and paying a session. */
function makeDb() {
  const t: Record<string, any[]> = {
    station: [{ id: 'st', venueId: 'v1', name: 'Pool 1', stationType: 'Pool', status: 'ready', hourlyRateInr: 150, halfHourRateInr: 80, hourlyRatePaise: 15000, halfHourRatePaise: 8000, peakHourlyPaise: null, weekendHourlyPaise: null, extraControllerPaise: 0, perPlayerPricing: false }],
    customerProfile: [
      { id: 'c1', venueId: 'v1', name: 'Rahul', phone: '9800000000', visitCount: 0, loyaltyPoints: 0 },
      { id: 'c2', venueId: 'v2', name: 'Other centre', phone: null, visitCount: 0, loyaltyPoints: 0 },
    ],
    shift: [{ id: 'sh', venueId: 'v1', status: 'open', currentCashPaise: 0, expectedCashPaise: 0, totalUpiPaise: 0, totalCardPaise: 0, currentCash: 0, totalUpi: 0, totalCard: 0 }],
    session: [], billingSlip: [], counterPayment: [], billLineItem: [], auditEvent: [], outboxEvent: [],
  };
  const test = (v: any, want: any): boolean => {
    if (want === null || typeof want !== 'object' || want instanceof Date) return v === want;
    if ('in' in want) return want.in.includes(v);
    if ('gt' in want) return v != null && v > want.gt;
    return false;
  };
  const match = (row: any, where: any = {}) => Object.entries(where).every(([k, w]) => test(row[k], w));
  const apply = (row: any, data: any) => {
    for (const [k, v] of Object.entries<any>(data)) {
      if (v && typeof v === 'object' && 'increment' in v) row[k] = (row[k] ?? 0) + v.increment;
      else if (v && typeof v === 'object' && 'decrement' in v) row[k] = (row[k] ?? 0) - v.decrement;
      else if (v !== undefined) row[k] = v;
    }
    return row;
  };
  const full = (name: string, row: any) => {
    if (!row) return null;
    if (name === 'billingSlip') {
      return { ...row, items: t.billLineItem.filter((i) => i.billId === row.id), payments: t.counterPayment.filter((p) => p.billId === row.id) };
    }
    if (name === 'session') {
      return { ...row, station: t.station[0], venue: null, billingSlip: full('billingSlip', t.billingSlip.find((b) => b.sessionId === row.id)) };
    }
    return { ...row };
  };
  const defaults: Record<string, any> = {
    session: { totalPausedSeconds: 0, pausedAt: null },
    billingSlip: { paidPaise: 0, refundedPaise: 0, discountPaise: 0, depositAppliedPaise: 0 },
    counterPayment: { isRefund: false },
  };
  const db: any = {};
  for (const name of Object.keys(t)) {
    const find = async ({ where }: any) => full(name, t[name].find((r) => match(r, where)));
    db[name] = {
      findUnique: find,
      findFirst: find,
      findMany: async ({ where }: any) => t[name].filter((r) => match(r, where)).map((r) => full(name, r)),
      create: async ({ data }: any) => {
        const row = { id: `${name}_${t[name].length + 1}`, ...defaults[name], ...data };
        t[name].push(row);
        return full(name, row);
      },
      update: async ({ where, data }: any) => full(name, apply(t[name].find((r) => match(r, where)), data)),
      updateMany: async ({ where, data }: any) => {
        const rows = t[name].filter((r) => match(r, where));
        rows.forEach((r) => apply(r, data));
        return { count: rows.length };
      },
    };
  }
  db.$transaction = (fn: any) => fn(db);
  return { db, t };
}

function setup() {
  const { db, t } = makeDb();
  const access = new AccessService(db);
  const audit = new AuditService(db);
  const idem = new IdempotencyService(db);
  const outbox = new OutboxService(db);
  const sessions = new SessionsService(db, access, new PricingService(db, access, audit), audit, idem, outbox);
  const billing = new BillingService(db, access, audit, idem, outbox);
  const principal: any = {
    email: 'staff@test.in', canonicalRole: 'OWNER', orgId: 'o1', venueId: 'v1',
    venue: { id: 'v1', status: 'active', taxRatePercent: 0, billingRule: 'slab_30m', graceMinutes: 0, pauseBillingMode: 'exclude', peakStartHour: 0, peakEndHour: 0, peakMultiplierPct: 100, weekendMultiplierPct: 100, extraControllerRatePaise: 0, organization: { status: 'active', subscription: { status: 'active' } } },
  };
  return { t, access, sessions, billing, principal };
}

describe('Starting a session with an advance, an earlier start or a member', () => {
  it('saves a split advance as real payments, then collects only what is left', async () => {
    const { t, sessions, billing, principal } = setup();
    const s = await sessions.startSession(
      { stationId: 'st', sessionMode: 'open', startedMinutesAgo: 50, advancePayments: [{ method: 'cash', amountPaise: 3000 }, { method: 'upi', amountPaise: 2000 }] },
      principal,
    );
    expect(Date.now() - s.startedAt.getTime()).toBeGreaterThanOrEqual(50 * MIN);
    expect(t.billingSlip[0]).toMatchObject({ paymentStatus: 'draft_open', paidPaise: 5000, paymentMethod: 'split' });
    expect(t.shift[0]).toMatchObject({ expectedCashPaise: 3000, totalUpiPaise: 2000 });

    // 50 minutes is charged as one hour: ₹150, with ₹50 already paid.
    const { billingSlip } = await sessions.endPlayAndIssueBill(s.id, principal);
    expect(billingSlip).toMatchObject({ totalPaise: 15000, paidPaise: 5000, paymentStatus: 'partial' });

    const settled = await billing.settleSlip(billingSlip.id, { paymentMethod: 'cash' }, principal);
    expect(settled).toMatchObject({ paidPaise: 15000, paymentStatus: 'paid' });
    expect(t.shift[0].expectedCashPaise).toBe(13000);
    expect(t.counterPayment.map((p) => p.amountPaise)).toEqual([3000, 2000, 10000]);
  });

  it('marks the bill paid when the advance covers it, counts the visit, and allows the extra to go back', async () => {
    const { t, sessions, billing, principal } = setup();
    const s = await sessions.startSession(
      { stationId: 'st', customerId: 'c1', customerName: 'ignored', sessionMode: 'open', startedMinutesAgo: 20, advancePayments: [{ method: 'cash', amountPaise: 20000 }] },
      principal,
    );
    expect(s).toMatchObject({ customerId: 'c1', customerName: 'Rahul', customerPhone: '9800000000' });
    const refund = { amountPaise: 12000, method: 'cash' as const, reason: 'Advance was more than the bill' };
    await expect(billing.refundBillPayment(t.billingSlip[0].id, refund, principal)).rejects.toThrow('End the session first');

    const { billingSlip } = await sessions.endPlayAndIssueBill(s.id, principal);
    expect(billingSlip).toMatchObject({ totalPaise: 8000, paidPaise: 20000, paymentStatus: 'paid' });
    expect(t.customerProfile[0].visitCount).toBe(1);

    const after = await billing.refundBillPayment(billingSlip.id, refund, principal);
    expect(after).toMatchObject({ paymentStatus: 'paid', refundedPaise: 12000 });
    expect(t.shift[0].expectedCashPaise).toBe(8000);
  });

  it('carries an advance into a group bill', async () => {
    const { t, sessions, billing, principal } = setup();
    const ids: string[] = [];
    for (const advancePayments of [[{ method: 'upi', amountPaise: 3000 }], []]) {
      const s = await sessions.startSession({ stationId: 'st', sessionMode: 'open', advancePayments }, principal);
      s.startedAt = t.session.at(-1).startedAt = new Date(Date.now() - 20 * MIN);
      t.session.at(-1).rateSegments[0].startedAt = s.startedAt.toISOString();
      ids.push((await sessions.endPlayAndIssueBill(s.id, principal)).billingSlip.id);
    }
    const group = await billing.createGroupBill({ billIds: ids }, principal);
    expect(group).toMatchObject({ totalPaise: 16000, paidPaise: 3000, paymentStatus: 'partial' });
  });

  it('refuses bad input before anything is saved', async () => {
    const { t, sessions, principal } = setup();
    const start = (extra: object) => sessions.startSession({ stationId: 'st', ...extra }, principal);
    await expect(start({ advancePayments: [{ method: 'cash', amountPaise: -500 }] })).rejects.toThrow('advance');
    await expect(start({ advancePayments: [{ method: 'card', amountPaise: 500 }] })).rejects.toThrow('advance');
    await expect(start({ startedMinutesAgo: 721 })).rejects.toThrow('12 hours');
    await expect(start({ startedMinutesAgo: -5 })).rejects.toThrow('12 hours');
    await expect(start({ customerId: 'c2' })).rejects.toThrow('Member not found');
    t.session.push({ id: 'old', stationId: 'st', status: 'completed', endedAt: new Date(Date.now() - 10 * MIN) });
    await expect(start({ startedMinutesAgo: 30 })).rejects.toThrow('ended at');
    expect(t.counterPayment).toHaveLength(0);
    expect(t.station[0].status).toBe('ready');
  });

  it('needs the collect permission to take an advance', async () => {
    const { t, access, sessions, principal } = setup();
    // Every role may collect today, so refuse it here to prove the check is made.
    jest.spyOn(access, 'assertPermission').mockImplementation((_who, permission) => {
      if (permission === 'billing:collect') throw new Error('No permission to collect');
    });
    await expect(
      sessions.startSession({ stationId: 'st', advancePayments: [{ method: 'cash', amountPaise: 500 }] }, principal),
    ).rejects.toThrow('No permission to collect');
    expect(t.session).toHaveLength(0);
  });
});
