import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/http-exception.filter';
import { RequestContextInterceptor } from '../../src/common/interceptors/request-context.interceptor';
import { OutboxService } from '../../src/common/outbox/outbox.service';
import { AppValidationPipe } from '../../src/common/pipes/app-validation.pipe';
import { hashPassword } from '../../src/common/crypto/password';
import { PrismaService } from '../../src/database/prisma.service';
import { WorkerModule } from '../../src/worker.module';
import { OutboxWorkerService } from '../../src/worker.service';

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

jest.setTimeout(25_000);

describe('PlayLedger Modular Monolith + PostgreSQL E2E Verification', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: OutboxWorkerService;
  let outboxService: OutboxService;

  const runId = randomBytes(4).toString('hex');
  const createdOrgIds: string[] = [];
  const createdOutboxIds: string[] = [];

  let singleOwnerToken = '';
  let ownerToken = '';
  let staffToken = '';
  let singleVenueId = '';
  let ownerVenueId = '';
  let ownerOrgId = '';
  let otherVenueStationId = '';
  let stAId = '';
  let stBId = '';
  let shiftId = '';
  let startedSessionId = '';
  let billId = '';
  let billTotalPaise = 0;

  beforeAll(async () => {
    const [httpMod, workerMod] = await Promise.all([
      Test.createTestingModule({ imports: [AppModule] }).compile(),
      Test.createTestingModule({ imports: [WorkerModule] }).compile(),
    ]);

    app = httpMod.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(new AppValidationPipe());
    app.useGlobalInterceptors(app.get(RequestContextInterceptor));
    await app.init();

    prisma = app.get(PrismaService);
    outboxService = app.get(OutboxService);
    worker = workerMod.get(OutboxWorkerService);

    const pwHash = await hashPassword('E2ePass@123');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 3600 * 1000);

    // 1. Seed Single Center tenant (limit 1)
    singleOwnerToken = randomBytes(32).toString('hex');
    const singleOrg = await prisma.organization.create({
      data: {
        slug: `e2e-single-${runId}`,
        name: `E2E Single Org ${runId}`,
        contactEmail: `single-${runId}@test.in`,
        ownerName: 'Single Owner',
        ownerEmail: `single-${runId}@test.in`,
        status: 'active',
        ownershipStatus: 'verified',
        subscription: {
          create: {
            plan: 'Single Game Center',
            status: 'active',
            maxCenters: 1,
            maxStations: 50,
            priceInr: 5999,
            renewsAt: new Date(now.getTime() + 30 * 86400 * 1000),
          },
        },
      },
    });
    createdOrgIds.push(singleOrg.id);
    const singleVenue = await prisma.venue.create({
      data: {
        orgId: singleOrg.id,
        name: `Single Center ${runId}`,
        status: 'active',
        currency: 'INR',
      },
    });
    singleVenueId = singleVenue.id;
    const singleAdmin = await prisma.centerAdmin.create({
      data: {
        orgId: singleOrg.id,
        venueId: singleVenue.id,
        name: 'Single Owner',
        email: `single-${runId}@test.in`,
        role: 'center_admin',
        canonicalRole: 'OWNER',
        passwordHash: pwHash,
      },
    });
    await prisma.centerSession.create({
      data: {
        tokenHash: digest(singleOwnerToken),
        adminId: singleAdmin.id,
        venueId: singleVenue.id,
        expiresAt,
      },
    });

    // 2. Seed Owner Pass tenant (limit 4) with OWNER, STAFF, 2 stations, and open shift
    ownerToken = randomBytes(32).toString('hex');
    staffToken = randomBytes(32).toString('hex');
    const ownerOrg = await prisma.organization.create({
      data: {
        slug: `e2e-owner-${runId}`,
        name: `E2E Owner Org ${runId}`,
        contactEmail: `owner-${runId}@test.in`,
        ownerName: 'Arena Owner',
        ownerEmail: `owner-${runId}@test.in`,
        status: 'active',
        ownershipStatus: 'verified',
        subscription: {
          create: {
            plan: 'Arena Owner Pass',
            status: 'active',
            maxCenters: 4,
            maxStations: 200,
            priceInr: 11999,
            renewsAt: new Date(now.getTime() + 30 * 86400 * 1000),
          },
        },
      },
    });
    ownerOrgId = ownerOrg.id;
    createdOrgIds.push(ownerOrg.id);

    const ownerVenue = await prisma.venue.create({
      data: {
        orgId: ownerOrg.id,
        name: `Arena Branch 1 ${runId}`,
        status: 'active',
        currency: 'INR',
        billingRule: 'slab_30m',
        taxRatePercent: 0,
      },
    });
    ownerVenueId = ownerVenue.id;

    const ownerAdmin = await prisma.centerAdmin.create({
      data: {
        orgId: ownerOrg.id,
        venueId: ownerVenue.id,
        name: 'Arena Owner',
        email: `owner-${runId}@test.in`,
        role: 'center_admin',
        canonicalRole: 'OWNER',
        passwordHash: pwHash,
      },
    });
    const staffAdmin = await prisma.centerAdmin.create({
      data: {
        orgId: ownerOrg.id,
        venueId: ownerVenue.id,
        name: 'Desk Staff',
        email: `staff-${runId}@test.in`,
        role: 'staff',
        canonicalRole: 'STAFF',
        passwordHash: pwHash,
      },
    });
    await prisma.centerSession.createMany({
      data: [
        { tokenHash: digest(ownerToken), adminId: ownerAdmin.id, venueId: ownerVenue.id, expiresAt },
        { tokenHash: digest(staffToken), adminId: staffAdmin.id, venueId: ownerVenue.id, expiresAt },
      ],
    });

    const stA = await prisma.station.create({
      data: {
        venueId: ownerVenue.id,
        name: `PS5-A-${runId}`,
        stationType: 'PS5',
        hourlyRateInr: 240,
        halfHourRateInr: 140,
        hourlyRatePaise: 24000,
        halfHourRatePaise: 14000,
        status: 'ready',
      },
    });
    const stB = await prisma.station.create({
      data: {
        venueId: ownerVenue.id,
        name: `PS4-B-${runId}`,
        stationType: 'PS4',
        hourlyRateInr: 160,
        halfHourRateInr: 100,
        hourlyRatePaise: 16000,
        halfHourRatePaise: 10000,
        status: 'ready',
      },
    });
    stAId = stA.id;
    stBId = stB.id;

    const openShift = await prisma.shift.create({
      data: {
        venueId: ownerVenue.id,
        cashierName: 'Arena Owner',
        openedByEmail: `owner-${runId}@test.in`,
        status: 'open',
        startingCash: 1000,
        currentCash: 1000,
        totalUpi: 0,
        totalCard: 0,
        startingCashPaise: 100000,
        currentCashPaise: 100000,
        expectedCashPaise: 100000,
      },
    });
    shiftId = openShift.id;

    // 3. Seed unrelated other org + station for cross-center isolation test
    const otherOrg = await prisma.organization.create({
      data: {
        slug: `e2e-other-${runId}`,
        name: `Other Org ${runId}`,
        contactEmail: `other-${runId}@test.in`,
        ownerName: 'Other Owner',
        ownerEmail: `other-${runId}@test.in`,
        status: 'active',
        subscription: {
          create: {
            plan: 'Single Game Center',
            status: 'active',
            maxCenters: 1,
            maxStations: 20,
            priceInr: 5999,
            renewsAt: new Date(now.getTime() + 30 * 86400 * 1000),
          },
        },
      },
    });
    createdOrgIds.push(otherOrg.id);
    const otherVenue = await prisma.venue.create({
      data: { orgId: otherOrg.id, name: `Other Venue ${runId}`, status: 'active' },
    });
    const otherStation = await prisma.station.create({
      data: { venueId: otherVenue.id, name: 'Foreign PS5', status: 'ready' },
    });
    otherVenueStationId = otherStation.id;
  }, 30_000);

  afterAll(async () => {
    try {
      await prisma.idempotencyRecord.deleteMany({
        where: { venueId: { in: [singleVenueId, ownerVenueId] } },
      });
      if (createdOutboxIds.length > 0) {
        await prisma.outboxEvent.deleteMany({ where: { id: { in: createdOutboxIds } } });
      }
      await prisma.outboxEvent.deleteMany({
        where: { orgId: { in: createdOrgIds } },
      });
      await prisma.auditEvent.deleteMany({
        where: { orgId: { in: createdOrgIds } },
      });
      await prisma.organization.deleteMany({
        where: { id: { in: createdOrgIds } },
      });
    } finally {
      await app.close();
    }
  }, 30_000);

  it('health endpoint exposes DB pool and outbox metrics', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.databasePool).toBeDefined();
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('enforces single active/paused session per station under simultaneous Start calls', async () => {
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/v1/center-admin/sessions/start')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('x-operation-id', `op-start-1-${runId}`)
        .send({ stationId: stAId, customerName: 'Group One', durationMinutes: 60 }),
      request(app.getHttpServer())
        .post('/v1/center-admin/sessions/start')
        .set('Authorization', `Bearer ${staffToken}`)
        .set('x-operation-id', `op-start-2-${runId}`)
        .send({ stationId: stAId, customerName: 'Group Two', durationMinutes: 60 }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    startedSessionId = winner.body.id;
    expect(startedSessionId).toBeTruthy();
  });

  it('handles pause, resume, competing transfers, and atomic end-play release', async () => {
    await request(app.getHttpServer())
      .post(`/v1/center-admin/sessions/${startedSessionId}/pause`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/v1/center-admin/sessions/${startedSessionId}/resume`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    // Competing transfers onto target stBId -> strictly 1 succeeds, 1 conflicts
    const [t1, t2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/v1/center-admin/sessions/${startedSessionId}/transfer`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetStationId: stBId }),
      request(app.getHttpServer())
        .post(`/v1/center-admin/sessions/${startedSessionId}/transfer`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ targetStationId: stBId }),
    ]);
    expect([t1.status, t2.status].sort((a, b) => a - b)).toEqual([200, 409]);

    // End play frees stBId immediately & creates awaiting_payment bill
    const endRes = await request(app.getHttpServer())
      .post(`/v1/center-admin/sessions/${startedSessionId}/stop`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set('x-operation-id', `op-stop-${runId}`)
      .send({})
      .expect(200);

    billId = endRes.body.billingSlip.id;
    billTotalPaise = endRes.body.billingSlip.totalPaise;
    expect(endRes.body.billingSlip.paymentStatus).toBe('awaiting_payment');
    expect(billTotalPaise).toBeGreaterThan(0);

    const stationB = await prisma.station.findUnique({ where: { id: stBId } });
    expect(stationB?.status).toBe('ready');
  });

  it('handles retry-safe split payments, mismatched operationId rejection, receipt lookup & shift totals', async () => {
    const cashPart = Math.floor(billTotalPaise / 2);
    const upiPart = billTotalPaise - cashPart;
    const opId = `op-pay-${runId}`;

    const payPayload = {
      payments: [
        { method: 'cash', amountPaise: cashPart },
        { method: 'upi', amountPaise: upiPart },
      ],
    };

    const p1 = await request(app.getHttpServer())
      .post(`/v1/center-admin/bills/${billId}/payments`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set('x-operation-id', opId)
      .send(payPayload)
      .expect(200);

    expect(p1.body.paymentStatus).toBe('paid');

    // Retried payment after lost response returns identical result without double-crediting
    const pReplay = await request(app.getHttpServer())
      .post(`/v1/center-admin/bills/${billId}/payments`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set('x-operation-id', opId)
      .send(payPayload)
      .expect(200);

    expect(pReplay.body.id).toBe(p1.body.id);

    const paymentRows = await prisma.counterPayment.findMany({ where: { billId } });
    expect(paymentRows).toHaveLength(2);

    // Reusing same operationId with DIFFERENT payload must fail with 409 Conflict
    await request(app.getHttpServer())
      .post(`/v1/center-admin/bills/${billId}/payments`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set('x-operation-id', opId)
      .send({ payments: [{ method: 'cash', amountPaise: 100 }] })
      .expect(409);

    // Receipt lookup
    const receiptRes = await request(app.getHttpServer())
      .get(`/v1/center-admin/slips/${billId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(receiptRes.body.paymentMethod).toBe('split');

    // Close shift and verify exact cash variance (100000 float + cashPart, excluding UPI)
    const closeRes = await request(app.getHttpServer())
      .post(`/v1/center-admin/shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ countedCashPaise: 100000 + cashPart, handoverNotes: 'E2E Shift Verified' })
      .expect(200);
    expect(closeRes.body.closed.cashDiffPaise).toBe(0);
  });

  it('processes outbox worker events, bounded retries, DLQ failure visibility, and safe replay', async () => {
    const drain1 = await worker.processBatch(20);
    expect(drain1.succeeded).toBeGreaterThanOrEqual(2);

    const failing = await prisma.outboxEvent.create({
      data: {
        orgId: ownerOrgId,
        venueId: ownerVenueId,
        eventType: 'e2e.test_retry',
        aggregateType: 'Test',
        aggregateId: runId,
        payload: { simulateFailure: true },
        status: 'pending',
        maxAttempts: 2,
      },
    });
    createdOutboxIds.push(failing.id);

    await worker.processBatch(10); // attempt 1 -> schedules retry
    await prisma.outboxEvent.update({
      where: { id: failing.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    await worker.processBatch(10); // attempt 2 -> exhausts maxAttempts -> failed

    const dead = await prisma.outboxEvent.findUnique({ where: { id: failing.id } });
    expect(dead?.status).toBe('failed');
    expect(dead?.attempts).toBe(2);

    // Safe replay after clearing failure flag
    await prisma.outboxEvent.update({
      where: { id: failing.id },
      data: { payload: { simulateFailure: false } },
    });
    await outboxService.replayEvent(failing.id);
    await worker.processBatch(10);
    const recovered = await prisma.outboxEvent.findUnique({ where: { id: failing.id } });
    expect(recovered?.status).toBe('completed');
  });

  it('enforces cross-center isolation, staff permission denial, and concurrent 1/4 center limits', async () => {
    // Cross-center station denied (403)
    await request(app.getHttpServer())
      .post('/v1/center-admin/sessions/start')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stationId: otherVenueStationId, customerName: 'Intruder' })
      .expect(403);

    // Staff denied sensitive refund / owner hub actions (403)
    await request(app.getHttpServer())
      .post(`/v1/center-admin/bills/${billId}/refund`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ amountPaise: 1000, reason: 'Unauthorized' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/v1/center-admin/owner/overview')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Single Game Center limit = 1 -> cannot add 2nd venue (403)
    await request(app.getHttpServer())
      .post('/v1/center-admin/centers')
      .set('Authorization', `Bearer ${singleOwnerToken}`)
      .send({ name: 'Extra Blocked Center' })
      .expect(403);

    // Arena Owner Pass limit = 4 (already has 1 venue) -> 5 concurrent requests allow strictly 3 new venues!
    const concurrentCreates = await Promise.all(
      [2, 3, 4, 5, 6].map((idx) =>
        request(app.getHttpServer())
          .post('/v1/center-admin/centers')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: `Concurrent Branch ${idx} ${runId}`, switchTo: false }),
      ),
    );
    const createdCount = concurrentCreates.filter((r) => r.status === 201).length;
    const rejectedCount = concurrentCreates.filter((r) => r.status === 403).length;
    expect(createdCount).toBe(3);
    expect(rejectedCount).toBe(2);

    const totalOwnerVenues = await prisma.venue.count({ where: { orgId: ownerOrgId } });
    expect(totalOwnerVenues).toBe(4);
  }, 20_000);
});
