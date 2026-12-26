import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { newPasswordHash } from '../../common/crypto/password';
import { MetricsService } from '../../common/metrics/metrics.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../database/prisma.service';
import type { PlatformPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { PLATFORM_PLAN_PRESETS } from '../subscriptions/subscriptions.service';

function formatInr(amount: number, withDecimals = true): string {
  return (
    '₹' +
    amount.toLocaleString('en-IN', {
      minimumFractionDigits: withDecimals ? 2 : 0,
      maximumFractionDigits: withDecimals ? 2 : 0,
    })
  );
}

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly metrics: MetricsService,
    private readonly outbox: OutboxService,
  ) {}

  async overview(actor: PlatformPrincipal) {
    const [
      adminCount,
      activeOrgs,
      suspendedOrgs,
      trialOrgs,
      ambiguousOwnershipCount,
      openShifts,
      activeSessions,
      offlineDevices,
      unresolvedSyncs,
      totalDevices,
      subscriptions,
      shifts,
      billingSlips,
      recentAudits,
      totalVenues,
      totalStations,
      totalCenterAdmins,
    ] = await Promise.all([
      this.prisma.platformAdmin.count({ where: { enabled: true } }),
      this.prisma.organization.count({ where: { status: 'active' } }),
      this.prisma.organization.count({ where: { status: 'suspended' } }),
      this.prisma.organization.count({ where: { status: 'trial' } }),
      this.prisma.organization.count({ where: { ownershipStatus: 'ambiguous_review' } }),
      this.prisma.venue.count({ where: { openShift: true } }),
      this.prisma.session.count({ where: { status: { in: ['active', 'paused'] } } }),
      this.prisma.device.count({ where: { OR:[{status:{in:['offline','stale','revoked']}},{lastHeartbeatAt:{lt:new Date(Date.now()-120000)}}] } }),
      this.prisma.device.count({ where: { lastSyncStatus: 'unresolved_error' } }),
      this.prisma.device.count(),
      this.prisma.subscription.findMany({
        include: { organization: { select: { name: true } } },
      }),
      this.prisma.shift.findMany({ where: { status: 'open' } }),
      this.prisma.billingSlip.findMany({
        orderBy: { issuedAt: 'desc' },
        take: 100,
        include: { venue: { select: { name: true } } },
      }),
      this.prisma.auditEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.venue.count(),
      this.prisma.station.count(),
      this.prisma.centerAdmin.count({ where: { enabled: true } }),
    ]);

    const subscriptionMrrInr = subscriptions
      .filter((s) => s.status === 'active' || s.status === 'trial')
      .reduce((sum, s) => sum + s.priceInr, 0);

    const shiftCashInr = shifts.reduce((sum, s) => sum + s.currentCash, 0);
    const shiftUpiInr = shifts.reduce((sum, s) => sum + s.totalUpi, 0);
    const shiftCardInr = shifts.reduce((sum, s) => sum + s.totalCard, 0);

    const paidSlips = billingSlips.filter((s) => s.paymentStatus === 'paid');
    const unpaidSlips = billingSlips.filter((s) => s.paymentStatus !== 'paid');
    const slipsTotalInr = billingSlips.reduce((sum, s) => sum + s.totalInr, 0);

    const venueCollectionsInr = shiftCashInr + shiftUpiInr + shiftCardInr;
    const totalPlatformFlowInr = subscriptionMrrInr + venueCollectionsInr;

    const now = new Date();
    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const yearlyBuckets: { month: string; value: number; dateLabel: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mIdx = d.getMonth();
      const y = d.getFullYear();
      const slipSum = billingSlips
        .filter((s) => {
          const sd = new Date(s.issuedAt);
          return sd.getMonth() === mIdx && sd.getFullYear() === y;
        })
        .reduce((sum, s) => sum + s.totalInr, 0);
      const mrrContribution = i === 0 ? subscriptionMrrInr : Math.round(subscriptionMrrInr * 0.65);
      const val = slipSum + (i <= 2 ? mrrContribution : 0);
      yearlyBuckets.push({
        month: monthNames[mIdx],
        value: val,
        dateLabel: `${monthNames[mIdx]} ${y}`,
      });
    }

    const maxYearly = Math.max(1, ...yearlyBuckets.map((b) => b.value));
    const yearlyChartData = yearlyBuckets.map((b, idx) => ({
      month: b.month,
      dateLabel: b.dateLabel,
      value: b.value,
      height: Math.max(14, Math.round((b.value / maxYearly) * 92)),
      active: idx === yearlyBuckets.length - 1,
    }));

    const monthlyBuckets: { month: string; value: number; dateLabel: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dayKey = d.toISOString().slice(0, 10);
      const slipSum = billingSlips
        .filter((s) => new Date(s.issuedAt).toISOString().slice(0, 10) === dayKey)
        .reduce((sum, s) => sum + s.totalInr, 0);
      const label = `${d.getDate()} ${monthNames[d.getMonth()]}`;
      monthlyBuckets.push({
        month: label,
        dateLabel: dayKey,
        value: slipSum,
      });
    }

    const maxMonthly = Math.max(1, ...monthlyBuckets.map((b) => b.value));
    const monthlyChartData = monthlyBuckets.map((b, idx) => ({
      month: b.month,
      dateLabel: b.dateLabel,
      value: b.value,
      height: b.value > 0 ? Math.max(18, Math.round((b.value / maxMonthly) * 92)) : 12,
      active: idx === monthlyBuckets.length - 1,
    }));

    const latestMonth = yearlyChartData[yearlyChartData.length - 1];

    const slipActivities = billingSlips.slice(0, 8).map((slip) => ({
      id: `slip-${slip.id}`,
      activity: `${slip.stationName} • ${slip.customerName}`,
      icon: 'monitor',
      orderId: slip.slipNumber,
      date: new Date(slip.issuedAt).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
      }),
      time: new Date(slip.issuedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit',
      }),
      price: formatInr(slip.totalInr, false),
      status: slip.paymentStatus === 'paid' ? 'Completed' : 'Pending',
      timestamp: new Date(slip.issuedAt).getTime(),
    }));

    const auditActivities = recentAudits.slice(0, 6).map((evt) => ({
      id: `audit-${evt.id}`,
      activity: `${evt.entityType}: ${evt.action}`,
      icon: 'server',
      orderId: evt.entityId ? evt.entityId.slice(0, 8).toUpperCase() : 'PLATFORM',
      date: new Date(evt.createdAt).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
      }),
      time: new Date(evt.createdAt).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit',
      }),
      price: evt.actorRole,
      status: 'Audited',
      timestamp: new Date(evt.createdAt).getTime(),
    }));

    const recentActivities = [...slipActivities, ...auditActivities]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 10);

    return {
      email: actor.email,
      name: actor.name,
      role: actor.role,
      canonicalRole: actor.canonicalRole,
      adminCount,
      kpis: {
        activeBusinesses: activeOrgs,
        suspendedBusinesses: suspendedOrgs,
        trialBusinesses: trialOrgs,
        ambiguousOwnershipCount,
        venuesWithOpenShifts: openShifts,
        totalVenues,
        totalStations,
        totalCenterAdmins,
        sessionsInProgress: activeSessions,
        offlineCounters: offlineDevices,
        totalDevices,
        unresolvedSyncIssues: unresolvedSyncs,
      },
      metrics: {
        balance: {
          title: 'Platform & Venue Flow',
          subtitle: `${subscriptions.length} SaaS plans • ${paidSlips.length} settled slips`,
          amount: formatInr(totalPlatformFlowInr),
          change: `${activeOrgs + trialOrgs} Active Orgs`,
          changeType: 'positive',
          trend: 'up',
        },
        savings: {
          title: 'Live Venues & Shifts',
          subtitle: `${openShifts}/${totalVenues} centers with open shifts`,
          amount: `${openShifts} Open Shifts`,
          change: `${activeSessions} active sessions`,
          changeType: 'positive',
          trend: 'up',
        },
        investments: {
          title: 'Counter Devices Health',
          subtitle: `${totalDevices - offlineDevices}/${totalDevices} counters online`,
          amount: offlineDevices > 0 ? `${offlineDevices} Offline` : '100% Online',
          change: unresolvedSyncs > 0 ? `${unresolvedSyncs} Sync issue` : 'All synced',
          changeType: unresolvedSyncs > 0 ? 'negative' : 'positive',
          trend: unresolvedSyncs > 0 ? 'down' : 'up',
        },
      },
      wallets: [
        {
          id: 'inr-saas',
          currency: 'INR (SaaS MRR)',
          countryCode: 'IN',
          symbol: '₹',
          amount: formatInr(subscriptionMrrInr),
          limit: `${activeOrgs} Live • ${trialOrgs} Trial Plans`,
          status: subscriptionMrrInr > 0 ? 'Active' : 'Inactive',
        },
        {
          id: 'inr-upi',
          currency: 'INR (UPI Settlements)',
          countryCode: 'IN',
          symbol: '₹',
          amount: formatInr(shiftUpiInr),
          limit: `Across ${openShifts} active venue shifts`,
          status: shiftUpiInr > 0 ? 'Active' : 'Inactive',
        },
        {
          id: 'inr-cash',
          currency: 'INR (Till Cash)',
          countryCode: 'IN',
          symbol: '₹',
          amount: formatInr(shiftCashInr),
          limit: 'Counter drawer cash recorded',
          status: shiftCashInr > 0 ? 'Active' : 'Inactive',
        },
        {
          id: 'inr-card',
          currency: 'INR (Card & Slips)',
          countryCode: 'IN',
          symbol: '₹',
          amount: formatInr(shiftCardInr),
          limit: `${paidSlips.length} Paid • ${unpaidSlips.length} Unpaid Slips`,
          status: shiftCardInr > 0 ? 'Active' : 'Inactive',
        },
      ],
      cashFlow: {
        total: formatInr(totalPlatformFlowInr),
        slipsTotal: formatInr(slipsTotalInr),
        period: 'Yearly',
        currency: 'INR',
        highlight: {
          date: latestMonth?.dateLabel ?? 'Current Month',
          cashflow: formatInr(latestMonth?.value ?? 0),
          inflow: `${billingSlips.length} Slips`,
        },
        chartData: yearlyChartData,
        yearlyChartData,
        monthlyChartData,
      },
      recentActivities,
    };
  }

  async getOrganizations() {
    return this.prisma.organization.findMany({
      include: {
        venues: {
          orderBy: { createdAt: 'desc' },
          include: {
            centerAdmins: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                canonicalRole: true,
                enabled: true,
                venueId: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
            },
            _count: {
              select: { stations: true, devices: true, billingSlips: true },
            },
          },
        },
        subscription: true,
        ownerInvitation: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createOrganization(body: unknown, actor: PlatformPrincipal) {
    const input = body as {
      name?: string;
      ownerName?: string;
      ownerEmail?: string;
      venueName?: string;
      venueAddress?: string;
      venuePhone?: string;
      plan?: string;
      centerAdminName?: string;
      centerAdminEmail?: string;
      centerAdminPassword?: string;
    };

    const name = input.name?.trim();
    const ownerName = input.ownerName?.trim() || 'Owner';
    const ownerEmail = input.ownerEmail?.trim().toLowerCase();
    const venueName = input.venueName?.trim();
    const venueAddress = input.venueAddress?.trim();
    const venuePhone = input.venuePhone?.trim();
    const plan = input.plan && PLATFORM_PLAN_PRESETS[input.plan] ? input.plan : 'Pro Arcade';
    const preset = PLATFORM_PLAN_PRESETS[plan];

    if (!name || !ownerEmail) {
      throw new BadRequestException('Organization name and owner email are required.');
    }

    const baseSlug =
      name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'org';
    const existingSlug = await this.prisma.organization.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${randomBytes(2).toString('hex')}` : baseSlug;

    const caEmail = input.centerAdminEmail?.trim().toLowerCase();
    const caPassword = input.centerAdminPassword;
    if (caEmail) {
      if (!caPassword || caPassword.length < 8) {
        throw new BadRequestException('Center admin password must be at least 8 characters.');
      }
      const existingAdmin = await this.prisma.centerAdmin.findUnique({ where: { email: caEmail } });
      if (existingAdmin) {
        throw new ConflictException('A center admin with this email already exists.');
      }
    }

    const organization = await this.prisma.organization.create({
      data: {
        slug,
        name,
        contactEmail: ownerEmail,
        ownerName,
        ownerEmail,
        status: plan === 'Pilot' ? 'trial' : 'active',
        ownershipStatus: caEmail && caEmail !== ownerEmail ? 'ambiguous_review' : 'verified',
        subscription: {
          create: {
            plan,
            status: plan === 'Pilot' ? 'trial' : 'active',
            maxCenters: preset.maxCenters,
            maxStations: preset.maxStations,
            features: preset.features,
            priceInr: preset.priceInr,
            renewsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        },
        ownerInvitation: {
          create: { email: ownerEmail, status: 'sent' },
        },
        venues: venueName
          ? {
              create: {
                name: venueName,
                address: venueAddress || 'Primary Location',
                phone: venuePhone || null,
                email: ownerEmail,
                timezone: 'Asia/Kolkata',
                status: 'active',
                stationCount: 0,
              },
            }
          : undefined,
      },
      include: { venues: true, subscription: true },
    });

    if (caEmail && caPassword && organization.venues[0]) {
      await this.prisma.centerAdmin.create({
        data: {
          orgId: organization.id,
          venueId: organization.venues[0].id,
          name: input.centerAdminName?.trim() || ownerName,
          email: caEmail,
          role: 'center_admin',
          canonicalRole: caEmail === ownerEmail ? 'OWNER' : 'CENTER_ADMIN',
          passwordHash: await newPasswordHash(caPassword),
          enabled: true,
        },
      });
    }

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: organization.id,
      action: 'organization.create',
      entityType: 'Organization',
      entityId: organization.id,
      details: `Created organization ${organization.name} (${plan}) for ${ownerEmail}${venueName ? ` with center ${venueName}` : ''}.`,
      reason: 'Provisioned via Super Admin Portal',
    });

    return organization;
  }

  async updateOrganization(id: string, body: unknown, actor: PlatformPrincipal) {
    const input = body as {
      name?: string;
      ownerName?: string;
      ownerEmail?: string;
      contactEmail?: string;
      status?: string;
    };

    const existing = await this.prisma.organization.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Organization not found');

    if (input.status && !['active', 'suspended', 'trial'].includes(input.status)) {
      throw new BadRequestException('Invalid organization status');
    }

    const updated = await this.prisma.organization.update({
      where: { id },
      data: {
        ...(input.name?.trim() ? { name: input.name.trim() } : {}),
        ...(input.ownerName?.trim() ? { ownerName: input.ownerName.trim() } : {}),
        ...(input.ownerEmail?.trim() ? { ownerEmail: input.ownerEmail.trim().toLowerCase() } : {}),
        ...(input.contactEmail?.trim() ? { contactEmail: input.contactEmail.trim().toLowerCase() } : {}),
        ...(input.status ? { status: input.status } : {}),
      },
      include: { venues: true, subscription: true },
    });

    if (input.status) {
      await this.prisma.subscription.updateMany({
        where: { orgId: id },
        data: { status: input.status },
      });
    }

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: id,
      action: 'organization.update',
      entityType: 'Organization',
      entityId: id,
      details: `Updated organization ${updated.name} (status: ${updated.status}).`,
      reason: 'Super Admin organization lifecycle update',
    });

    return updated;
  }

  async createVenueForOrg(orgId: string, body: unknown, actor: PlatformPrincipal) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    const input = body as {
      name?: string;
      address?: string;
      phone?: string;
      email?: string;
      timezone?: string;
      openingTime?: string;
      closingTime?: string;
      billingRule?: string;
      taxRatePercent?: number;
    };

    const name = input.name?.trim();
    if (!name) throw new BadRequestException('Center / venue name is required.');

    const venue = await this.prisma.venue.create({
      data: {
        orgId,
        name,
        address: input.address?.trim() || null,
        phone: input.phone?.trim() || null,
        email: input.email?.trim().toLowerCase() || org.contactEmail,
        timezone: input.timezone?.trim() || 'Asia/Kolkata',
        openingTime: input.openingTime?.trim() || '09:00',
        closingTime: input.closingTime?.trim() || '23:00',
        billingRule: input.billingRule === 'pro_rata' ? 'pro_rata' : 'slab_30m',
        taxRatePercent:
          typeof input.taxRatePercent === 'number' &&
          input.taxRatePercent >= 0 &&
          input.taxRatePercent <= 28
            ? Math.round(input.taxRatePercent)
            : 0,
        status: 'active',
      },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId,
      venueId: venue.id,
      action: 'venue.create',
      entityType: 'Venue',
      entityId: venue.id,
      details: `Added center "${venue.name}" under ${org.name}.`,
      reason: 'Super Admin center expansion',
    });

    return venue;
  }

  async updateVenue(id: string, body: unknown, actor: PlatformPrincipal) {
    const existing = await this.prisma.venue.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Center not found');

    const input = body as {
      name?: string;
      address?: string;
      phone?: string;
      email?: string;
      timezone?: string;
      status?: string;
      openingTime?: string;
      closingTime?: string;
      billingRule?: string;
      taxRatePercent?: number;
    };

    if (input.status && !['active', 'suspended'].includes(input.status)) {
      throw new BadRequestException('Invalid venue status');
    }

    const updated = await this.prisma.venue.update({
      where: { id },
      data: {
        ...(input.name?.trim() ? { name: input.name.trim() } : {}),
        ...(input.address !== undefined ? { address: input.address.trim() || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
        ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() || null } : {}),
        ...(input.timezone?.trim() ? { timezone: input.timezone.trim() } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.openingTime?.trim() ? { openingTime: input.openingTime.trim() } : {}),
        ...(input.closingTime?.trim() ? { closingTime: input.closingTime.trim() } : {}),
        ...(input.billingRule && ['slab_30m', 'pro_rata'].includes(input.billingRule)
          ? { billingRule: input.billingRule }
          : {}),
        ...(typeof input.taxRatePercent === 'number' &&
        input.taxRatePercent >= 0 &&
        input.taxRatePercent <= 28
          ? { taxRatePercent: Math.round(input.taxRatePercent) }
          : {}),
      },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: existing.orgId,
      venueId: id,
      action: 'venue.update',
      entityType: 'Venue',
      entityId: id,
      details: `Updated center "${updated.name}" (status: ${updated.status}).`,
      reason: 'Super Admin center settings update',
    });

    return updated;
  }

  async getCenterAdmins() {
    return this.prisma.centerAdmin.findMany({
      select: {
        id: true,
        orgId: true,
        venueId: true,
        name: true,
        email: true,
        role: true,
        canonicalRole: true,
        enabled: true,
        createdAt: true,
        organization: { select: { name: true } },
        venue: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCenterAdmin(venueId: string, body: unknown, actor: PlatformPrincipal) {
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId },
      include: { organization: { select: { id: true, name: true } } },
    });
    if (!venue) throw new NotFoundException('Center not found');

    const input = body as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    };

    const name = input.name?.trim();
    const email = input.email?.trim().toLowerCase();
    const password = input.password;
    const role = input.role === 'manager' ? 'manager' : 'center_admin';

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Valid name and email are required.');
    }
    if (!password || password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    const exists = await this.prisma.centerAdmin.findUnique({ where: { email } });
    if (exists) {
      throw new ConflictException('A center admin with this email already exists.');
    }

    const created = await this.prisma.centerAdmin.create({
      data: {
        orgId: venue.orgId,
        venueId: venue.id,
        name,
        email,
        role,
        canonicalRole: role === 'manager' ? 'CENTER_ADMIN' : 'OWNER',
        passwordHash: await newPasswordHash(password),
        enabled: true,
      },
      select: {
        id: true,
        orgId: true,
        venueId: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        createdAt: true,
      },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: venue.orgId,
      venueId: venue.id,
      action: 'center_admin.create',
      entityType: 'CenterAdmin',
      entityId: created.id,
      details: `Created ${role} account ${created.email} for center "${venue.name}" (${venue.organization.name}).`,
      reason: 'Super Admin provisioned center administrator',
    });

    return created;
  }

  async updateCenterAdmin(id: string, body: unknown, actor: PlatformPrincipal) {
    const existing = await this.prisma.centerAdmin.findUnique({
      where: { id },
      include: { venue: { select: { name: true } } },
    });
    if (!existing) throw new NotFoundException('Center admin not found');

    const input = body as {
      name?: string;
      role?: string;
      enabled?: boolean;
      password?: string;
    };

    const data: Record<string, unknown> = {};
    if (input.name?.trim()) data.name = input.name.trim();
    if (input.role && ['center_admin', 'manager', 'staff'].includes(input.role)) {
      data.role = input.role;
      data.canonicalRole =
        input.role === 'staff'
          ? 'STAFF'
          : input.role === 'manager'
            ? 'CENTER_ADMIN'
            : 'OWNER';
    }
    if (typeof input.enabled === 'boolean') data.enabled = input.enabled;
    if (input.password) {
      if (input.password.length < 8 || input.password.length > 128) {
        throw new BadRequestException('Password must be 8-128 characters.');
      }
      data.passwordHash = await newPasswordHash(input.password);
    }

    const updated = await this.prisma.centerAdmin.update({
      where: { id },
      data,
      select: {
        id: true,
        orgId: true,
        venueId: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        createdAt: true,
      },
    });

    if (input.enabled === false || input.password || data.role) {
      await this.prisma.centerSession.deleteMany({ where: { adminId: id } });
    }

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: existing.orgId,
      venueId: existing.venueId,
      action: 'center_admin.update',
      entityType: 'CenterAdmin',
      entityId: id,
      details: `Updated center admin ${updated.email} (enabled: ${updated.enabled}, role: ${updated.role}).`,
      reason: input.password
        ? 'Password reset by Super Admin'
        : 'Access status / role updated by Super Admin',
    });

    return updated;
  }

  async getVenues() {
    return this.prisma.venue.findMany({
      include: {
        organization: { select: { id: true, name: true, status: true } },
        devices: true,
        stations: {
          orderBy: { name: 'asc' },
          include: {
            sessions: {
              where: { status: { in: ['active', 'paused'] } },
              take: 1,
            },
          },
        },
        shifts: { orderBy: { openedAt: 'desc' }, take: 5 },
        billingSlips: { orderBy: { issuedAt: 'desc' }, take: 15 },
        centerAdmins: {
          select: { id: true, name: true, email: true, role: true, enabled: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDevices() {
    const rows = await this.prisma.device.findMany({
      include: {
        venue: { include: { organization: { select: { name: true } } } },
      },
      orderBy: { lastHeartbeatAt: 'desc' },
    });
    return rows.map(d=>({...d,status:d.status!=='revoked' && Date.now()-d.lastHeartbeatAt.getTime()>120000?'stale':d.status}));
  }

  async setDeviceAccess(id:string,active:boolean,actor:PlatformPrincipal) {
    if (typeof active!=='boolean') throw new BadRequestException();
    return this.prisma.$transaction(async tx=>{
      const device = await tx.device.update({where:{id},data:{status:active?'stale':'revoked'}});
      await this.audit.record({actorEmail:actor.email,actorRole:actor.role,venueId:device.venueId,
        action:active?'device.activated':'device.revoked',entityType:'Device',entityId:id,
        details:'Counter access changed for '+device.machineId},tx);
      return device;
    });
  }

  async registerDevice(body: unknown, actor: PlatformPrincipal) {
    const input = body as {
      venueId?: string;
      name?: string;
      machineId?: string;
      deviceType?: string;
      appVersion?: string;
    };
    if (!input.venueId || !input.name?.trim() || !input.machineId?.trim()) {
      throw new BadRequestException('Venue, device name, and machine ID are required.');
    }
    const venue = await this.prisma.venue.findUnique({ where: { id: input.venueId } });
    if (!venue) throw new NotFoundException('Venue not found');

    const raw = input.machineId.trim();
    const machineId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(raw)
      ? venue.id + ':' + raw.toLowerCase() : raw.toUpperCase();
    const dup = await this.prisma.device.findUnique({ where: { machineId } });
    if (dup) throw new ConflictException('Machine ID is already enrolled.');

    const device = await this.prisma.device.create({
      data: {
        venueId: input.venueId,
        name: input.name.trim(),
        machineId,
        deviceType: input.deviceType === 'station_agent' ? 'station_agent' : 'counter',
        appVersion: input.appVersion?.trim() || 'v1.2.4',
        status: 'healthy',
        lastSyncStatus: 'ok',
      },
      include: { venue: { include: { organization: { select: { name: true } } } } },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: venue.orgId,
      venueId: venue.id,
      action: 'device.enroll',
      entityType: 'Device',
      entityId: device.id,
      details: `Paired device ${device.machineId} (${device.name}) to ${venue.name}.`,
      reason: 'Enrolled via Super Admin Portal',
    });

    return device;
  }

  async resolveDeviceSync(id:string,actor:PlatformPrincipal) {
    return this.prisma.$transaction(async tx=>{
      const device = await tx.device.update({where:{id,status:{not:'revoked'},lastSyncStatus:'unresolved_error'},
        data:{lastSyncStatus:'retry_requested'}});
      await this.audit.record({actorEmail:actor.email,actorRole:actor.role,venueId:device.venueId,
        action:'device.retry_requested',entityType:'Device',entityId:id,details:'Retry on next heartbeat after administrator review.'},tx);
      return device;
    });
  }

  async getAuditEvents() {
    return this.audit.listRecent({ limit: 100 });
  }

  async getPlatformAdmins() {
    const admins = await this.prisma.platformAdmin.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return admins.map((a) => ({ ...a, id: a.id.toString() }));
  }

  async createPlatformAdmin(body: unknown, actor: PlatformPrincipal) {
    const input = body as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    };

    const name = input.name?.trim() || 'Platform Operator';
    const email = input.email?.trim().toLowerCase();
    const password = input.password;
    const role = ['SYSTEM_ADMIN', 'SUPPORT_L2', 'BILLING_OPS'].includes(input.role || '')
      ? input.role!
      : 'SUPPORT_L2';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Valid work email is required.');
    }
    if (!password || password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    const exists = await this.prisma.platformAdmin.findUnique({ where: { email } });
    if (exists) {
      throw new ConflictException('Platform admin with this email already exists.');
    }

    const created = await this.prisma.platformAdmin.create({
      data: {
        name,
        email,
        role,
        passwordHash: await newPasswordHash(password),
        enabled: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        createdAt: true,
      },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'platform_admin.create',
      entityType: 'PlatformAdmin',
      entityId: created.id.toString(),
      details: `Created platform staff account ${created.email} with role ${created.role}.`,
      reason: 'Staff onboarding via Super Admin Portal',
    });

    return { ...created, id: created.id.toString() };
  }

  async updatePlatformAdmin(idStr: string, body: unknown, actor: PlatformPrincipal) {
    let adminId: bigint;
    try {
      adminId = BigInt(idStr);
    } catch {
      throw new BadRequestException('Invalid platform admin id.');
    }

    const target = await this.prisma.platformAdmin.findUnique({ where: { id: adminId } });
    if (!target) throw new NotFoundException('Platform admin not found.');

    const input = body as {
      name?: string;
      role?: string;
      enabled?: boolean;
      password?: string;
    };

    if (target.id === actor.id && input.role && input.role !== actor.role) {
      throw new BadRequestException('Another system administrator must change your role.');
    }
    if (input.enabled === false && target.id === actor.id) {
      throw new BadRequestException('You cannot disable your own active admin account.');
    }

    const data: Record<string, unknown> = {};
    if (input.name?.trim()) data.name = input.name.trim();
    if (input.role && ['SYSTEM_ADMIN', 'SUPPORT_L2', 'BILLING_OPS'].includes(input.role)) {
      data.role = input.role;
    }
    if (typeof input.enabled === 'boolean') data.enabled = input.enabled;
    if (input.password) {
      if (input.password.length < 8 || input.password.length > 128) {
        throw new BadRequestException('Password must be 8-128 characters.');
      }
      data.passwordHash = await newPasswordHash(input.password);
    }

    const updated = await this.prisma.platformAdmin.update({
      where: { id: adminId },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        createdAt: true,
      },
    });

    if (input.enabled === false || input.password || data.role) {
      await this.prisma.platformSession.deleteMany({ where: { adminId } });
    }

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'platform_admin.update',
      entityType: 'PlatformAdmin',
      entityId: updated.id.toString(),
      details: `Updated platform staff ${updated.email} (role: ${updated.role}, enabled: ${updated.enabled}).`,
      reason: 'Staff access control policy adjustment',
    });

    return { ...updated, id: updated.id.toString() };
  }

  async getReleases() {
    const [releases,versions] = await Promise.all([
      this.prisma.release.findMany({ orderBy: { releasedAt:'desc' } }),
      this.prisma.device.groupBy({by:['appVersion'],where:{status:{not:'revoked'}},_count:true}),
    ]);
    return releases.map(r=>({...r,updatedCount:versions.filter(v=>v.appVersion.replace(/^v/,'')===r.version.replace(/^v/,'')).reduce((n,v)=>n+v._count,0)}));
  }

  async createRelease(body: unknown, actor: PlatformPrincipal) {
    const input = body as {
      channel?: string;
      version?: string;
      downloadUrl?: string;
      checksumSha256?: string;
      releaseNotes?: string;
      eligibleCount?: number;
    };

    if (!input.version?.trim() || !input.releaseNotes?.trim()) {
      throw new BadRequestException('Version and release notes are required.');
    }

    if (!/^v?\d+\.\d+\.\d+$/.test(input.version.trim()) || !/^https:\/\/[^\s]+$/i.test(input.downloadUrl??'') ||
        !/^[0-9a-f]{64}$/i.test(input.checksumSha256??''))
      throw new BadRequestException('Supply version, HTTPS download and installer SHA-256.');
    const channel = input.channel === 'pilot' ? 'pilot' : 'stable';
    const eligibleCount =
      typeof input.eligibleCount === 'number' && input.eligibleCount > 0
        ? Math.round(input.eligibleCount)
        : await this.prisma.device.count();

    const release = await this.prisma.release.create({
      data: {
        channel,
        version: input.version.trim(),
        platform: 'windows_x64',
        downloadUrl: input.downloadUrl!,
        checksumSha256: input.checksumSha256!.toLowerCase(),
        isPaused: false,
        releaseNotes: input.releaseNotes.trim(),
        eligibleCount,
        updatedCount: 0,
      },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'release.publish',
      entityType: 'Release',
      entityId: release.id,
      details: `Published Windows Counter ${release.version} to ${release.channel} channel.`,
      reason: 'New release rollout initiated',
    });

    return release;
  }

  async toggleReleasePause(id: string, actor: PlatformPrincipal) {
    const release = await this.prisma.release.findUnique({ where: { id } });
    if (!release) throw new NotFoundException('Release not found');

    const updated = await this.prisma.release.update({
      where: { id },
      data: { isPaused: !release.isPaused },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: updated.isPaused ? 'release.pause' : 'release.resume',
      entityType: 'Release',
      entityId: id,
      details: `${updated.isPaused ? 'Paused' : 'Resumed'} deployment rollout for Windows Counter ${updated.version} on ${updated.channel} channel.`,
      reason: updated.isPaused
        ? 'Safety pause during operational audit'
        : 'Resumed rollout',
    });

    return updated;
  }

  async getOperationalMetrics() {
    const [outboxBacklog, poolHealth, apiMetrics, failedOnboardingPayments] =
      await Promise.all([
        this.outbox.getBacklogStats(),
        Promise.resolve(this.prisma.getPoolHealth()),
        Promise.resolve(this.metrics.getSnapshot()),
        this.prisma.auditEvent.count({
          where: { action: 'center_admin.membership_payment_failed' },
        }),
      ]);

    return {
      timestamp: new Date().toISOString(),
      databasePool: poolHealth,
      workerOutbox: outboxBacklog,
      api: apiMetrics,
      failedOnboardingPayments,
    };
  }
}
