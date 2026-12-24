import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';

@Injectable()
export class BusinessesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async getCenters(principal: CenterPrincipal) {
    const centers = await this.prisma.venue.findMany({
      where: { orgId: principal.orgId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        district: true,
        state: true,
        country: true,
        phone: true,
        stationCount: true,
        status: true,
      },
    });
    return {
      activeVenueId: principal.venueId,
      maxCenters: principal.maxCenters,
      centers,
    };
  }

  async createCenter(body: unknown, principal: CenterPrincipal) {
    this.access.assertOwner(principal);

    const input = body as {
      name?: unknown;
      country?: unknown;
      state?: unknown;
      district?: unknown;
      phone?: unknown;
      email?: unknown;
      address?: unknown;
      openingTime?: unknown;
      closingTime?: unknown;
      billingRule?: unknown;
      taxRatePercent?: unknown;
      switchTo?: unknown;
    } | null;

    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 120) {
      throw new BadRequestException('Please enter a valid gaming center name.');
    }
    const country =
      typeof input?.country === 'string' && input.country.trim()
        ? input.country.trim()
        : principal.venue.country || 'India';
    const state =
      typeof input?.state === 'string'
        ? input.state.trim() || null
        : principal.venue.state;
    const district =
      typeof input?.district === 'string'
        ? input.district.trim() || null
        : principal.venue.district;
    const phone =
      typeof input?.phone === 'string'
        ? input.phone.trim() || null
        : principal.venue.phone;
    const email =
      typeof input?.email === 'string' && input.email.trim()
        ? input.email.trim().toLowerCase()
        : principal.email;
    const explicitAddr =
      typeof input?.address === 'string' ? input.address.trim() || null : null;
    const address =
      explicitAddr ||
      [district, state, country].filter(Boolean).join(', ') ||
      null;
    const openingTime =
      typeof input?.openingTime === 'string' && input.openingTime.trim()
        ? input.openingTime.trim()
        : '09:00';
    const closingTime =
      typeof input?.closingTime === 'string' && input.closingTime.trim()
        ? input.closingTime.trim()
        : '23:00';
    const billingRule =
      input?.billingRule === 'pro_rata' ? 'pro_rata' : 'slab_30m';
    const taxRatePercent =
      typeof input?.taxRatePercent === 'number' &&
      input.taxRatePercent >= 0 &&
      input.taxRatePercent <= 28
        ? Math.round(input.taxRatePercent)
        : 0;
    const switchTo = input?.switchTo !== false;

    const venue = await this.prisma.$transaction(async (tx) => {
      // Concurrency-safe row lock + entitlement verification
      const { existingCount, maxCenters } =
        await this.access.enforceCenterLimitInTx(tx, principal.orgId);

      const created = await tx.venue.create({
        data: {
          orgId: principal.orgId,
          name,
          address,
          country,
          state,
          district,
          phone,
          email,
          openingTime,
          closingTime,
          currency: 'INR',
          billingRule,
          taxRatePercent,
          // List price at all hours until the owner turns on busy-hour prices.
          peakMultiplierPct: 100,
          weekendMultiplierPct: 100,
          status: 'active',
          openShift: true,
          stationCount: 0,
        },
      });

      await tx.shift.create({
        data: {
          venueId: created.id,
          cashierName: principal.name,
          openedByEmail: principal.email,
          status: 'open',
          startingCash: 0,
          currentCash: 0,
          totalUpi: 0,
          totalCard: 0,
          startingCashPaise: 0,
          currentCashPaise: 0,
          expectedCashPaise: 0,
        },
      });

      if (switchTo) {
        await tx.centerSession.update({
          where: { tokenHash: principal.tokenHash },
          data: { venueId: created.id },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorEmail: principal.email,
          actorRole: principal.canonicalRole,
          orgId: principal.orgId,
          venueId: created.id,
          action: 'center.created_by_owner',
          entityType: 'Venue',
          entityId: created.id,
          details: `Created branch "${name}" (${existingCount + 1}/${maxCenters} centers) under Arena Owner Pass.`,
          reason: 'Multi-center owner branch creation',
        },
      });

      return created;
    });

    return {
      created: true,
      venue,
    };
  }

  async switchActiveCenter(venueId: string, principal: CenterPrincipal) {
    this.access.assertOwner(principal);
    const target = await this.prisma.venue.findUnique({
      where: { id: venueId },
      select: { id: true, name: true, orgId: true },
    });

    if (!target || target.orgId !== principal.orgId) {
      throw new ForbiddenException(
        'Access denied: center belongs to a different organization.',
      );
    }

    await this.prisma.centerSession.update({
      where: { tokenHash: principal.tokenHash },
      data: { venueId: target.id },
    });

    return {
      switched: true,
      activeVenueId: target.id,
      centerName: target.name,
    };
  }

  async getOwnerOverview(principal: CenterPrincipal) {
    this.access.assertOwner(principal);
    const org = principal.venue.organization;
    const sub = org.subscription;

    const [venues, staffMembers, activeSessions, payments] = await Promise.all([
      this.prisma.venue.findMany({
        where: { orgId: principal.orgId },
        orderBy: { createdAt: 'asc' },
        include: {
          _count: {
            select: { stations: true, centerAdmins: true },
          },
        },
      }),
      this.prisma.centerAdmin.findMany({
        where: { orgId: principal.orgId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          canonicalRole: true,
          enabled: true,
          venueId: true,
          createdAt: true,
          venue: { select: { name: true } },
        },
      }),
      this.prisma.session.groupBy({
        by: ['venueId'],
        where: {
          venue: { orgId: principal.orgId },
          status: { in: ['active', 'paused'] },
        },
        _count: { _all: true },
      }),
      // Money received minus refunds, part payments included: the same count as the Dashboard.
      this.prisma.counterPayment.groupBy({
        by: ['venueId', 'isRefund'],
        where: { venue: { orgId: principal.orgId } },
        _sum: { amountPaise: true },
      }),
    ]);

    const activeByVenue = new Map(activeSessions.map((a) => [a.venueId, a._count._all]));
    const revByVenue = new Map<string, number>();
    for (const p of payments) {
      const inr = ((p.isRefund ? -1 : 1) * (p._sum.amountPaise ?? 0)) / 100;
      revByVenue.set(p.venueId, (revByVenue.get(p.venueId) ?? 0) + inr);
    }

    return {
      admin: {
        id: principal.adminId,
        name: principal.name,
        email: principal.email,
        role: principal.role,
        canonicalRole: principal.canonicalRole,
        activeVenueId: principal.venueId,
      },
      organization: {
        id: org.id,
        name: org.name,
        status: org.status,
        ownershipStatus: org.ownershipStatus,
      },
      plan: sub?.plan || 'Arena Owner Pass',
      maxCenters: principal.maxCenters,
      centers: venues.map((v) => ({
        id: v.id,
        name: v.name,
        country: v.country,
        state: v.state,
        district: v.district,
        address: v.address,
        phone: v.phone,
        email: v.email,
        openingTime: v.openingTime,
        closingTime: v.closingTime,
        billingRule: v.billingRule,
        taxRatePercent: v.taxRatePercent,
        status: v.status,
        stationCount: v._count.stations,
        staffCount: v._count.centerAdmins,
        activeSessionCount: activeByVenue.get(v.id) ?? 0,
        revenueInr: revByVenue.get(v.id) ?? 0,
      })),
      staff: staffMembers.map((s) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        canonicalRole: s.canonicalRole,
        enabled: s.enabled,
        venueId: s.venueId,
        venueName: s.venue.name,
        createdAt: s.createdAt,
      })),
    };
  }
}
