import { ConflictException, ForbiddenException } from '@nestjs/common';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { calculateSegmentBillingPaise, preview65MinuteRatePaise } from '../pricing/billing';
import { PricingService } from '../pricing/pricing.service';
import { ShiftsService } from '../shifts/shifts.service';
import { SessionsService } from './sessions.service';

function makePrincipal(venueId: string, role: 'OWNER' | 'CENTER_ADMIN' | 'STAFF' = 'OWNER'): CenterPrincipal {
  return {
    tokenHash: `hash_${venueId}`,
    adminId: `adm_${venueId}`,
    name: `Staff ${venueId}`,
    email: `${venueId}@playledger.in`,
    role: role === 'OWNER' ? 'center_admin' : role.toLowerCase(),
    canonicalRole: role,
    permissions:
      role === 'OWNER'
        ? [
            'business:manage_centers',
            'business:switch_center',
            'business:view_owner_reports',
            'team:manage',
            'center:manage_settings',
            'station:manage',
            'floor_plan:edit',
            'pricing:manage',
            'session:operate',
            'booking:operate',
            'billing:collect',
            'billing:refund_or_discount',
            'inventory:manage',
            'player:manage',
            'shift:operate',
            'reports:center_view',
          ]
        : ['session:operate', 'billing:collect', 'shift:operate'],
    orgId: 'org_1',
    venueId,
    maxCenters: 4,
    ownershipStatus: 'verified',
    venue: {
      id: venueId,
      name: `Center ${venueId}`,
      orgId: 'org_1',
      status: 'active',
      taxRatePercent: 0,
      billingRule: 'slab_30m',
      graceMinutes: 5,
      pauseBillingMode: 'exclude',
      peakStartHour: 17,
      peakEndHour: 22,
      peakMultiplierPct: 100,
      weekendMultiplierPct: 100,
      extraControllerRatePaise: 5000,
      organization: {
        id: 'org_1',
        name: 'PlayLedger Org',
        status: 'active',
        subscription: { plan: 'Arena Owner Pass', maxCenters: 4, status: 'active' },
      },
    },
  };
}

describe('Sessions, Billing Idempotency, Transfers & Center Isolation (Unit)', () => {
  it('computes multi-segment transfer pricing, pause exclusion, extra controllers, and 65-min preview', () => {
    const t0 = new Date('2026-12-09T14:00:00.000Z');
    const t1 = new Date('2026-12-09T14:30:00.000Z');
    const t2 = new Date('2026-12-09T15:05:00.000Z');

    const result = calculateSegmentBillingPaise({
      startedAt: t0,
      endedAt: t2,
      segments: [
        {
          stationId: 'st_ps5',
          stationName: 'PS5 Pod 1',
          stationType: 'PS5',
          startedAt: t0.toISOString(),
          endedAt: t1.toISOString(),
          hourlyRatePaise: 24000,
          halfHourRatePaise: 14000,
          extraControllerPaise: 5000,
          extraControllers: 1,
          playerCount: 2,
          perPlayerPricing: false,
        },
        {
          stationId: 'st_ps4',
          stationName: 'PS4 Pod 2',
          stationType: 'PS4',
          startedAt: t1.toISOString(),
          endedAt: t2.toISOString(),
          hourlyRatePaise: 16000,
          halfHourRatePaise: 9000,
          extraControllerPaise: 5000,
          extraControllers: 1,
          playerCount: 2,
          perPlayerPricing: false,
        },
      ],
      totalPausedSeconds: 300,
      graceMinutes: 5,
      billingRule: 'slab_30m',
      pauseBillingMode: 'exclude',
      taxRatePercent: 0,
    });

    expect(result.playSubtotalPaise).toBeGreaterThanOrEqual(23000);
    expect(result.controllerSubtotalPaise).toBe(10000);
    expect(
      preview65MinuteRatePaise({
        hourlyRatePaise: 24000,
        halfHourRatePaise: 14000,
        graceMinutes: 5,
        billingRule: 'slab_30m',
      }),
    ).toBe(24000);
  });

  it('prevents two staff from starting the same PS5 simultaneously via atomic lock', async () => {
    let stationStatus = 'ready';
    const prismaMock: any = {
      station: {
        findUnique: jest.fn(async () => ({
          id: 'st_ps5_1',
          venueId: 'venue_1',
          name: 'PS5 Pod 1',
          stationType: 'PS5',
          status: 'ready',
          hourlyRateInr: 240,
          halfHourRateInr: 140,
          hourlyRatePaise: 24000,
          halfHourRatePaise: 14000,
          extraControllerPaise: 5000,
          perPlayerPricing: false,
        })),
      },
      auditEvent: { create: jest.fn(async () => ({})) },
      idempotencyRecord: { findUnique: jest.fn(async () => null) },
      $transaction: jest.fn(async (fn: any) =>
        fn({
          station: {
            updateMany: jest.fn(async () => {
              if (stationStatus === 'ready') {
                stationStatus = 'occupied';
                return { count: 1 };
              }
              return { count: 0 };
            }),
          },
          session: {
            findFirst: jest.fn(async () => null),
            create: jest.fn(async ({ data }: any) => ({
              id: 'sess_1',
              ...data,
              station: { id: 'st_ps5_1', name: 'PS5 Pod 1', stationType: 'PS5' },
            })),
          },
          auditEvent: { create: jest.fn(async () => ({})) },
        }),
      ),
    };

    const access = new AccessService(prismaMock);
    const audit = new AuditService(prismaMock);
    const pricing = new PricingService(prismaMock, access, audit);
    const idemp = new IdempotencyService(prismaMock);
    const outbox = new OutboxService(prismaMock);
    const service = new SessionsService(prismaMock, access, pricing, audit, idemp, outbox);
    const principal = makePrincipal('venue_1');

    const [first, second] = await Promise.allSettled([
      service.startSession({ stationId: 'st_ps5_1', customerName: 'Group A', durationMinutes: 60 }, principal),
      service.startSession({ stationId: 'st_ps5_1', customerName: 'Group B', durationMinutes: 60 }, principal),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    if (second.status === 'rejected') {
      expect(second.reason).toBeInstanceOf(ConflictException);
    }
  });

  it('replays retry-safe payment cleanly with same operationId and rejects mismatched payload', async () => {
    const idemStore = new Map<string, any>();
    const slipsDb: Record<string, any> = {
      slip_1: {
        id: 'slip_1',
        slipNumber: 'PL-1001',
        venueId: 'venue_1',
        paymentStatus: 'awaiting_payment',
        discountPaise: 0,
        depositAppliedPaise: 0,
        subtotalPaise: 24000,
        totalPaise: 24000,
        paidPaise: 0,
        refundedPaise: 0,
        items: [],
        payments: [],
      },
    };
    const paymentsDb: any[] = [];
    const shiftDb: any = {
      id: 'shift_1',
      venueId: 'venue_1',
      status: 'open',
      expectedCashPaise: 100000,
      currentCashPaise: 100000,
      totalUpiPaise: 0,
      totalCardPaise: 0,
      currentCash: 1000,
      totalUpi: 0,
      totalCard: 0,
      cashMovements: [],
    };
    const outboxEvents: any[] = [];

    const prismaMock: any = {
      idempotencyRecord: {
        findUnique: jest.fn(async ({ where }: any) => {
          const k = `${where.scopeKey_operationId.scopeKey}|${where.scopeKey_operationId.operationId}`;
          return idemStore.get(k) ?? null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const k = `${data.scopeKey}|${data.operationId}`;
          const rec = { id: 'idemp_1', ...data };
          idemStore.set(k, rec);
          return rec;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const k = `${where.scopeKey_operationId.scopeKey}|${where.scopeKey_operationId.operationId}`;
          const rec = idemStore.get(k);
          if (rec) Object.assign(rec, data);
          return rec;
        }),
      },
      billingSlip: {
        findUnique: jest.fn(async ({ where }: any) => ({
          ...slipsDb[where.id],
          items: [],
          payments: paymentsDb,
        })),
      },
      shift: {
        findFirst: jest.fn(async () => shiftDb),
        findUnique: jest.fn(async () => shiftDb),
        update: jest.fn(async ({ data }: any) => Object.assign(shiftDb, data)),
      },
      session: { count: jest.fn(async () => 0) },
      auditEvent: { create: jest.fn(async () => ({})) },
      $transaction: jest.fn(async (fn: any) =>
        fn({
          billingSlip: {
            updateMany: jest.fn(async ({where}:any)=>{
              const row=slipsDb[where.id];
              return {count:Number(!!row && row.venueId===where.venueId && row.paidPaise===where.paidPaise &&
                row.totalPaise===where.totalPaise && where.paymentStatus.in.includes(row.paymentStatus))};
            }),
            findUnique: jest.fn(async ({ where }: any) => ({
              ...slipsDb[where.id],
              items: [],
              payments: paymentsDb,
            })),
            update: jest.fn(async ({ where, data }: any) =>
              Object.assign(slipsDb[where.id], data),
            ),
          },
          counterPayment: {
            create: jest.fn(async ({ data }: any) => {
              const p = { id: `pay_${paymentsDb.length + 1}`, isRefund: false, ...data };
              paymentsDb.push(p);
              return p;
            }),
          },
          shift: {
            update: jest.fn(async ({ data }: any) => {
              if (data.status === 'closed') return Object.assign(shiftDb, data);
              if (data.expectedCashPaise?.increment) {
                shiftDb.expectedCashPaise += data.expectedCashPaise.increment;
              }
              if (data.totalUpiPaise?.increment) {
                shiftDb.totalUpiPaise += data.totalUpiPaise.increment;
              }
              return shiftDb;
            }),
          },
          auditEvent: { create: jest.fn(async () => ({})) },
          outboxEvent: {
            create: jest.fn(async ({ data }: any) => {
              outboxEvents.push(data);
              return data;
            }),
          },
        }),
      ),
    };

    const access = new AccessService(prismaMock);
    const audit = new AuditService(prismaMock);
    const idemp = new IdempotencyService(prismaMock);
    const outbox = new OutboxService(prismaMock);
    const billing = new BillingService(prismaMock, access, audit, idemp, outbox);
    const shifts = new ShiftsService(prismaMock, access, audit);
    const principal = makePrincipal('venue_1');

    const payload = {
      payments: [
        { method: 'cash' as const, amountPaise: 14000 },
        { method: 'upi' as const, amountPaise: 10000 },
      ],
    };

    const first = await billing.collectBillPayments('slip_1', payload, principal, 'op-pay-001');
    const replay = await billing.collectBillPayments('slip_1', payload, principal, 'op-pay-001');

    expect(first.paymentStatus).toBe('paid');
    expect(replay.paymentStatus).toBe('paid');
    expect(paymentsDb).toHaveLength(2); // NEVER duplicated on retry!
    expect(outboxEvents).toHaveLength(1);
    expect(shiftDb.expectedCashPaise).toBe(114000);
    expect(shiftDb.totalUpiPaise).toBe(10000);

    // Reusing same operationId with a different amount must reject with 409 ConflictException
    await expect(
      billing.collectBillPayments(
        'slip_1',
        { payments: [{ method: 'cash', amountPaise: 5000 }] },
        principal,
        'op-pay-001',
      ),
    ).rejects.toThrow(ConflictException);

    const closed = await shifts.closeShiftWithCount(
      'shift_1',
      { countedCashPaise: 114000 },
      principal,
    );
    expect(closed.closed.cashDiffPaise).toBe(0);
  });

  it('enforces cross-center isolation for station access and reports', async () => {
    const prismaMock: any = {
      station: {
        findUnique: jest.fn(async () => ({
          id: 'st_b1',
          venueId: 'venue_B',
          name: 'Other Center PS5',
          status: 'ready',
        })),
      },
    };
    const access = new AccessService(prismaMock);
    const audit = new AuditService(prismaMock);
    const pricing = new PricingService(prismaMock, access, audit);
    const idemp = new IdempotencyService(prismaMock);
    const outbox = new OutboxService(prismaMock);
    const sessions = new SessionsService(prismaMock, access, pricing, audit, idemp, outbox);

    await expect(
      sessions.startSession({ stationId: 'st_b1', customerName: 'Test' }, makePrincipal('venue_A')),
    ).rejects.toThrow(ForbiddenException);
  });
});
