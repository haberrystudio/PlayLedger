import { indiaDay } from '../expenses/expense-day';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly outbox: OutboxService,
  ) {}

  async getReportsSummary(
    query: { from?: string; to?: string; venueId?: string },
    principal: CenterPrincipal,
  ) {
    this.access.assertAuthorizedManager(principal);

    let targetVenueIds = [principal.venueId];
    if (query.venueId === 'all' && principal.canonicalRole === 'OWNER') {
      const orgVenues = await this.prisma.venue.findMany({
        where: { orgId: principal.orgId },
        select: { id: true },
      });
      targetVenueIds = orgVenues.map((v) => v.id);
    } else if (query.venueId && query.venueId !== 'all') {
      if (principal.canonicalRole !== 'OWNER' && query.venueId !== principal.venueId) {
        throw new ForbiddenException('Center staff cannot read another center report.');
      }
      const check = await this.prisma.venue.findFirst({
        where: { id: query.venueId, orgId: principal.orgId },
        select: { id: true },
      });
      if (!check) throw new ForbiddenException('Access denied for requested center.');
      targetVenueIds = [check.id];
    }

    const fromDate = query.from ? new Date(query.from) : new Date(Date.now() - 7 * 86400 * 1000);
    const toDate = query.to ? new Date(query.to) : new Date();

    // The period before this one, same length, for "up or down" comparisons.
    const spanMs = Math.max(1, toDate.getTime() - fromDate.getTime());
    const prevFrom = new Date(fromDate.getTime() - spanMs);

    const expenses = await this.prisma.expense.aggregate({
      where: {
        venueId: { in: targetVenueIds },
        deletedAt: null,
        spentOn: { gte: indiaDay(fromDate), lte: indiaDay(toDate) },
      },
      _sum: { amountPaise: true },
    });

    const [
      billsBySaleDate,
      paymentsByCollectionDate,
      closedShifts,
      openIssues,
      repeatCustomers,
      previousPayments,
      cashOuts,
    ] = await Promise.all([
        this.prisma.billingSlip.findMany({
          where: {
            venueId: { in: targetVenueIds },
            saleDate: { gte: fromDate, lte: toDate },
            paymentStatus: { notIn: ['draft_open', 'merged_into_group'] },
          },
          include: { items: true },
        }),
        this.prisma.counterPayment.findMany({
          where: {
            venueId: { in: targetVenueIds },
            collectedAt: { gte: fromDate, lte: toDate },
          },
        }),
        this.prisma.shift.findMany({
          where: {
            venueId: { in: targetVenueIds },
            status: 'closed',
            closedAt: { gte: fromDate, lte: toDate },
          },
        }),
        this.prisma.equipmentIssue.count({
          where: { venueId: { in: targetVenueIds }, status: { in: ['open', 'in_repair'] } },
        }),
        this.prisma.customerProfile.count({
          where: { venueId: { in: targetVenueIds }, visitCount: { gte: 2 } },
        }),
        this.prisma.counterPayment.findMany({
          where: {
            venueId: { in: targetVenueIds },
            collectedAt: { gte: prevFrom, lt: fromDate },
          },
          select: { amountPaise: true, isRefund: true },
        }),
        this.prisma.cashMovement.findMany({
          where: {
            venueId: { in: targetVenueIds },
            type: 'cash_out',
            createdAt: { gte: fromDate, lte: toDate },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);

    const totalSalesPaise = billsBySaleDate.reduce((s, b) => s + b.totalPaise, 0);
    const unpaidBalancePaise = billsBySaleDate
      .filter((b) => ['awaiting_payment', 'unpaid', 'partial'].includes(b.paymentStatus))
      .reduce((s, b) => s + Math.max(0, b.totalPaise - b.paidPaise), 0);

    const grossCollectionsPaise = paymentsByCollectionDate
      .filter((p) => !p.isRefund)
      .reduce((s, p) => s + p.amountPaise, 0);
    const refundsPaise = paymentsByCollectionDate
      .filter((p) => p.isRefund)
      .reduce((s, p) => s + p.amountPaise, 0);

    const methodBreakdown = { cash: 0, upi: 0, card: 0, pass_credit: 0 };
    for (const p of paymentsByCollectionDate) {
      if (p.isRefund) continue;
      if (p.paymentMethod in methodBreakdown) {
        methodBreakdown[p.paymentMethod as keyof typeof methodBreakdown] += p.amountPaise;
      }
    }

    const totalCashDifferencePaise = closedShifts.reduce(
      (s, sh) => s + (sh.cashDiffPaise ?? 0),
      0,
    );

    const shopSalesMap = new Map<string, { name: string; qty: number; revenuePaise: number }>();
    const peakHoursMap = new Map<number, number>();

    for (const b of billsBySaleDate) {
      const hr = new Date(b.saleDate).getHours();
      peakHoursMap.set(hr, (peakHoursMap.get(hr) ?? 0) + 1);
      for (const it of b.items) {
        if (it.itemType === 'product') {
          const cur = shopSalesMap.get(it.description) || {
            name: it.description,
            qty: 0,
            revenuePaise: 0,
          };
          cur.qty += it.quantity;
          cur.revenuePaise += it.totalPaise;
          shopSalesMap.set(it.description, cur);
        }
      }
    }

    // Day buckets use Indian time (UTC+5:30), where the shops are.
    const dayKey = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
    const dailyMap = new Map<string, { collectedPaise: number; salesPaise: number }>();
    const touch = (key: string) => {
      const cur = dailyMap.get(key) ?? { collectedPaise: 0, salesPaise: 0 };
      dailyMap.set(key, cur);
      return cur;
    };
    for (const p of paymentsByCollectionDate) {
      touch(dayKey(p.collectedAt)).collectedPaise += p.isRefund ? -p.amountPaise : p.amountPaise;
    }
    for (const b of billsBySaleDate) touch(dayKey(b.saleDate)).salesPaise += b.totalPaise;
    // Fill empty days so the chart has no gaps (up to 92 days).
    const dailyStart = new Date(fromDate.getTime() + 330 * 60000);
    const dailyEnd = new Date(toDate.getTime() + 330 * 60000);
    for (let t = Date.UTC(dailyStart.getUTCFullYear(), dailyStart.getUTCMonth(), dailyStart.getUTCDate()), i = 0;
      t <= dailyEnd.getTime() && i < 92; t += 86400000, i++) {
      touch(new Date(t).toISOString().slice(0, 10));
    }
    const daily = Array.from(dailyMap.entries())
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const gameMap = new Map<string, { stationType: string; salesPaise: number; bills: number }>();
    let playSalesPaise = 0;
    let shopSalesPaise = 0;
    for (const b of billsBySaleDate) {
      const key = b.billType === 'shop' ? 'Shop' : b.stationType || 'Other';
      const cur = gameMap.get(key) ?? { stationType: key, salesPaise: 0, bills: 0 };
      cur.salesPaise += b.totalPaise;
      cur.bills += 1;
      gameMap.set(key, cur);
      for (const it of b.items) {
        if (it.itemType === 'product') shopSalesPaise += it.totalPaise;
        else if (it.itemType === 'play' || it.itemType === 'controller') playSalesPaise += it.totalPaise;
      }
    }
    const previousNetPaise = previousPayments.reduce(
      (s, p) => s + (p.isRefund ? -p.amountPaise : p.amountPaise),
      0,
    );

    return {
      range: { from: fromDate, to: toDate, centerCount: targetVenueIds.length },
      daily,
      byGame: Array.from(gameMap.values()).sort((a, b) => b.salesPaise - a.salesPaise),
      playSalesPaise,
      shopSalesPaise,
      previousNetCollectionsPaise: previousNetPaise,
      cashOutTotalPaise: cashOuts.reduce((s, m) => s + m.amountPaise, 0),
      expensesPaise: expenses._sum.amountPaise ?? 0,
      cashOuts: cashOuts.slice(0, 8).map((m) => ({
        reason: m.reason,
        amountPaise: m.amountPaise,
        at: m.createdAt,
      })),
      totalSalesPaise,
      grossCollectionsPaise,
      refundsPaise,
      netCollectionsPaise: grossCollectionsPaise - refundsPaise,
      unpaidBalancePaise,
      cashDifferencePaise: totalCashDifferencePaise,
      openEquipmentIssues: openIssues,
      repeatVisitorsCount: repeatCustomers,
      methodBreakdown,
      topShopProducts: Array.from(shopSalesMap.values()).sort(
        (a, b) => b.revenuePaise - a.revenuePaise,
      ),
      peakHours: Array.from(peakHoursMap.entries())
        .map(([hour, sessions]) => ({ hour, sessions }))
        .sort((a, b) => a.hour - b.hour),
    };
  }

  async syncOfflineActions(body: unknown, principal: CenterPrincipal) {
    const venueId = principal.venueId;
    const input = body as {
      pcId?: string;
      actions?: Array<{
        idempotencyKey: string;
        actionType: string;
        payload: Record<string, unknown>;
      }>;
    };

    const pcId = input.pcId?.trim();
    if (!pcId) throw new BadRequestException('Designated counter PC ID is required.');

    if (principal.venue.pcCounterId && principal.venue.pcCounterId !== pcId) {
      throw new ForbiddenException(
        `This center is bound to designated Counter PC "${principal.venue.pcCounterId}".`,
      );
    }

    if (!principal.venue.pcCounterId) {
      await this.prisma.venue.update({
        where: { id: venueId },
        data: { pcCounterId: pcId, lastSyncAt: new Date() },
      });
    } else {
      await this.prisma.venue.update({
        where: { id: venueId },
        data: { lastSyncAt: new Date() },
      });
    }

    const results: Array<{ idempotencyKey: string; status: 'applied' | 'duplicate' }> = [];
    for (const act of input.actions || []) {
      const existing = await this.prisma.offlineSyncLog.findUnique({
        where: { idempotencyKey: act.idempotencyKey },
      });
      if (existing) {
        results.push({ idempotencyKey: act.idempotencyKey, status: 'duplicate' });
        continue;
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.offlineSyncLog.create({
          data: {
            venueId,
            pcId,
            idempotencyKey: act.idempotencyKey,
            actionType: act.actionType,
            payload: (act.payload || {}) as object,
            status: 'applied',
          },
        });
        await this.outbox.enqueue(tx, {
          orgId: principal.orgId,
          venueId,
          eventType: 'offline_sync.reconciled',
          aggregateType: 'OfflineSyncLog',
          aggregateId: act.idempotencyKey,
          payload: { pcId, actionType: act.actionType, idempotencyKey: act.idempotencyKey },
        });
      });
      results.push({ idempotencyKey: act.idempotencyKey, status: 'applied' });
    }

    return { pcId, syncedCount: results.length, results };
  }
}
