import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { indiaDayStart } from '../expenses/expense-day';

function maskPhone(phone?: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

const UNPAID = ['awaiting_payment', 'unpaid', 'partial'];

@Injectable()
export class CentersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async getDashboard(principal: CenterPrincipal) {
    const venueId = principal.venueId;

    const [
      venue,
      orgCenters,
      stations,
      activeSessions,
      recentSessions,
      unpaidSlips,
      otherSlips,
      openShift,
      bookings,
      queueEntries,
      products,
      customers,
      passes,
      equipmentIssues,
      rateRules,
      tournaments,
      todayPayments,
    ] = await Promise.all([
      this.prisma.venue.findUnique({
        relationLoadStrategy: 'join',
        where: { id: venueId },
        include: {
          organization: {
            select: {
              id: true,
              name: true,
              status: true,
              ownershipStatus: true,
              subscription: {
                select: {
                  plan: true,
                  status: true,
                  maxCenters: true,
                  maxStations: true,
                  features: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.venue.findMany({
        where: { orgId: principal.orgId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          district: true,
          state: true,
          stationCount: true,
          status: true,
        },
      }),
      this.prisma.station.findMany({
        relationLoadStrategy: 'join',
        where: { venueId },
        orderBy: { name: 'asc' },
        include: {
          sessions: {
            where: { status: { in: ['active', 'paused'] } },
            orderBy: { startedAt: 'desc' },
            take: 1,
            include: { billingSlip: { include: { items: true, payments: true } } },
          },
        },
      }),
      this.prisma.session.findMany({
        relationLoadStrategy: 'join',
        where: { venueId, status: { in: ['active', 'paused'] } },
        orderBy: { startedAt: 'desc' },
        include: {
          station: { select: { id: true, name: true, stationType: true } },
        },
      }),
      this.prisma.session.findMany({
        relationLoadStrategy: 'join',
        where: { venueId },
        orderBy: { startedAt: 'desc' },
        take: 30,
        include: {
          station: { select: { id: true, name: true, stationType: true } },
          billingSlip: true,
        },
      }),
      this.prisma.billingSlip.findMany({
        relationLoadStrategy: 'join',
        // Every bill still to collect, however old: it must not drop off the list behind newer ones.
        where: { venueId, paymentStatus: { in: UNPAID } },
        orderBy: { issuedAt: 'desc' },
        include: { items: true, payments: true, session: { select: { groupName: true, rateSegments: true } } },
      }),
      this.prisma.billingSlip.findMany({
        relationLoadStrategy: 'join',
        where: { venueId, paymentStatus: { notIn: ['merged_into_group', ...UNPAID] } },
        orderBy: { issuedAt: 'desc' },
        take: 60,
        include: { items: true, payments: true, session: { select: { groupName: true, rateSegments: true } } },
      }),
      this.prisma.shift.findFirst({
        relationLoadStrategy: 'join',
        where: { venueId, status: 'open' },
        orderBy: { openedAt: 'desc' },
        include: { cashMovements: { orderBy: { createdAt: 'desc' } } },
      }),
      this.prisma.booking.findMany({
        relationLoadStrategy: 'join',
        // From yesterday on: old bookings would otherwise fill the list and hide new ones.
        where: { venueId, endTime: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
        orderBy: { startTime: 'asc' },
        include: { station: { select: { id: true, name: true, stationType: true } } },
        take: 200,
      }),
      this.prisma.queueEntry.findMany({
        where: { venueId, status: 'waiting' },
        orderBy: { arrivedAt: 'asc' },
      }),
      this.prisma.product.findMany({
        where: { venueId },
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.customerProfile.findMany({
        where: { venueId },
        orderBy: [{ visitCount: 'desc' }, { createdAt: 'desc' }],
        take: 1000,
      }),
      this.prisma.playerPass.findMany({
        relationLoadStrategy: 'join',
        where: { venueId },
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true, phone: true } } },
        take: 80,
      }),
      this.prisma.equipmentIssue.findMany({
        relationLoadStrategy: 'join',
        where: { venueId },
        orderBy: { createdAt: 'desc' },
        include: { station: { select: { id: true, name: true, stationType: true } } },
        take: 50,
      }),
      this.prisma.rateRule.findMany({
        where: { venueId },
        orderBy: { stationType: 'asc' },
      }),
      this.prisma.tournament.findMany({
        relationLoadStrategy: 'join',
        where: { venueId },
        orderBy: { startsAt: 'desc' },
        include: { entries: true },
      }),
      this.prisma.counterPayment.groupBy({
        by: ['isRefund'],
        where: { venueId, collectedAt: { gte: indiaDayStart(new Date()) } },
        _sum: { amountPaise: true },
      }),
    ]);

    if (!venue) throw new NotFoundException('Center not found');

    const billingSlips = [...unpaidSlips, ...otherSlips].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());

    const readyStations = stations.filter((s) => s.status === 'ready').length;
    const occupiedStations = stations.filter((s) => s.status === 'occupied').length;
    const pausedStations = stations.filter((s) => s.status === 'paused').length;
    const maintenanceStations = stations.filter((s) => s.status === 'maintenance').length;
    // Money received since midnight in India, minus refunds: the same figure as "Today" on the Money screen.
    const todayRevenueInr =
      todayPayments.reduce(
        (sum, p) => sum + (p.isRefund ? -1 : 1) * (p._sum.amountPaise ?? 0),
        0,
      ) / 100;
    const unpaidSlipsCount = unpaidSlips.length;

    return {
      admin: {
        id: principal.adminId,
        name: principal.name,
        email: principal.email,
        role: principal.role,
        canonicalRole: principal.canonicalRole,
        permissions: principal.permissions,
        venueId: principal.venueId,
        orgId: principal.orgId,
      },
      center: { ...venue, managerPinHash: undefined },
      centers: orgCenters,
      maxCenters: principal.maxCenters,
      kpis: {
        totalStations: stations.length,
        readyStations,
        occupiedStations,
        pausedStations,
        maintenanceStations,
        activeSessionsCount: activeSessions.length,
        todayRevenueInr,
        unpaidSlipsCount,
      },
      stations,
      activeSessions,
      recentSessions,
      billingSlips,
      openShift,
      bookings,
      queueEntries,
      products,
      customers,
      passes,
      equipmentIssues,
      rateRules,
      tournaments,
    };
  }

  async getSettings(principal: CenterPrincipal) {
    const venue = await this.prisma.venue.findUnique({
      where: { id: principal.venueId },
      include: {
        organization: {
          select: { name: true, status: true, subscription: true },
        },
      },
    });
    if (!venue) throw new NotFoundException('Center not found');
    return { ...venue, managerPinHash: undefined };
  }

  async updateSettings(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'center:manage_settings');
    const venueId = principal.venueId;
    const input = body as {
      name?: string;
      address?: string;
      country?: string;
      state?: string;
      district?: string;
      phone?: string;
      email?: string;
      timezone?: string;
      openingTime?: string;
      closingTime?: string;
      taxRatePercent?: number;
      billingRule?: string;
    };

    const data: Record<string, unknown> = {};
    if (input.name?.trim()) data.name = input.name.trim();
    if (input.address !== undefined) data.address = input.address?.trim() || null;
    if (input.country?.trim()) data.country = input.country.trim();
    if (input.state !== undefined) data.state = input.state?.trim() || null;
    if (input.district !== undefined) data.district = input.district?.trim() || null;
    if (input.phone !== undefined) data.phone = input.phone?.trim() || null;
    if (input.email !== undefined) data.email = input.email?.trim().toLowerCase() || null;
    if (input.timezone?.trim()) data.timezone = input.timezone.trim();
    if (input.openingTime?.trim()) data.openingTime = input.openingTime.trim();
    if (input.closingTime?.trim()) data.closingTime = input.closingTime.trim();
    if (input.billingRule && ['slab_30m', 'pro_rata'].includes(input.billingRule)) {
      data.billingRule = input.billingRule;
    }
    if (typeof input.taxRatePercent === 'number') {
      if (input.taxRatePercent < 0 || input.taxRatePercent > 28) {
        throw new BadRequestException('Tax rate must be between 0% and 28%.');
      }
      data.taxRatePercent = Math.round(input.taxRatePercent);
    }

    const updated = await this.prisma.venue.update({
      where: { id: venueId },
      data,
    });

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId,
      action: 'center.settings_update',
      entityType: 'Venue',
      entityId: venueId,
      details: `Updated center settings for "${updated.name}" (billing: ${updated.billingRule}, tax: ${updated.taxRatePercent}%).`,
      reason: 'Center settings updated by center admin',
    });

    return { ...updated, managerPinHash: undefined };
  }

  async getPublicCustomerDisplay(venueId: string) {
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId },
      select: { id: true, name: true, status: true },
    });
    if (!venue) throw new NotFoundException('Center not found.');

    const [stations, queue] = await Promise.all([
      this.prisma.station.findMany({
        where: { venueId },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          stationType: true,
          status: true,
          sessions: {
            where: { status: { in: ['active', 'paused'] } },
            take: 1,
            select: {
              customerName: true,
              startedAt: true,
              durationMinutes: true,
              totalPausedSeconds: true,
              status: true,
              sessionMode: true,
            },
          },
        },
      }),
      this.prisma.queueEntry.findMany({
        where: { venueId, status: 'waiting' },
        orderBy: { arrivedAt: 'asc' },
        select: {
          id: true,
          customerName: true,
          customerPhone: true,
          partySize: true,
          preferredType: true,
          arrivedAt: true,
        },
      }),
    ]);

    return {
      centerName: venue.name,
      stations,
      queue: queue.map((q) => ({
        id: q.id,
        customerName: q.customerName,
        maskedPhone: maskPhone(q.customerPhone),
        partySize: q.partySize,
        preferredType: q.preferredType,
        arrivedAt: q.arrivedAt,
      })),
    };
  }
}
