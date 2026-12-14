import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { resolveMaxCentersEntitlement } from '../access/access.service';
import { AuditService } from '../audit/audit.service';

export const MEMBERSHIP_GST_PERCENT = 18;
export type MembershipPlanKey = 'single' | 'owner';

function formatInrPaise(paise: number) {
  return (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildPlanSpec(params: {
  key: MembershipPlanKey;
  name: string;
  tagline: string;
  badge?: string;
  maxVenues: number;
  maxStations: number;
  baseAmountInr: number;
  features: string[];
}) {
  const baseAmountPaise = params.baseAmountInr * 100;
  const gstAmountPaise = Math.round((baseAmountPaise * MEMBERSHIP_GST_PERCENT) / 100);
  const totalAmountPaise = baseAmountPaise + gstAmountPaise;
  return {
    ...params,
    gstRatePercent: MEMBERSHIP_GST_PERCENT,
    baseAmountPaise,
    gstAmountPaise,
    totalAmountPaise,
    gstAmountDisplay: formatInrPaise(gstAmountPaise),
    totalAmountDisplay: formatInrPaise(totalAmountPaise),
  };
}

export const MEMBERSHIP_PLANS = {
  single: buildPlanSpec({
    key: 'single',
    name: 'Single Game Center',
    tagline: 'Everything needed to run 1 gaming lounge',
    maxVenues: 1,
    maxStations: 50,
    baseAmountInr: 5999,
    features: [
      'Manage 1 Game Center',
      'Custom PS5, Pool & Carrom stations',
      '2D floor plan designer',
      'Pause-excluded billing slips (INR)',
    ],
  }),
  owner: buildPlanSpec({
    key: 'owner',
    name: 'Arena Owner Pass',
    tagline: 'Owner access for managing multiple game centers',
    badge: 'Up to 4 Centers',
    maxVenues: 4,
    maxStations: 200,
    baseAmountInr: 11999,
    features: [
      'Manage up to 4 Game Centers',
      'Instant center switcher & creation',
      '2D floor plan & custom pricing per branch',
      'Windows Counter sync & priority support',
    ],
  }),
};

export const PLATFORM_PLAN_PRESETS: Record<
  string,
  { maxStations: number; maxCenters: number; priceInr: number; features: string[] }
> = {
  Pilot: {
    maxStations: 15,
    maxCenters: 1,
    priceInr: 15000,
    features: ['Windows Counter', 'Basic Offline Buffer', 'Single Cashier'],
  },
  'Pro Arcade': {
    maxStations: 30,
    maxCenters: 1,
    priceInr: 45000,
    features: [
      'Windows Counter',
      'Offline Sync Outbox',
      'Split Tender',
      'UPI Auto-Reconcile',
      'Audit Export',
    ],
  },
  Enterprise: {
    maxStations: 100,
    maxCenters: 4,
    priceInr: 95000,
    features: [
      'Windows Counter',
      'Offline Sync Outbox',
      'Split Tender',
      'UPI Auto-Reconcile',
      'Multi-Venue Analytics',
      'Priority SLA',
    ],
  },
};

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  resolveMaxCenters(sub?: { maxCenters?: number | null; plan?: string | null; features?: string[] | null } | null) {
    return resolveMaxCentersEntitlement(sub);
  }

  getAllMembershipPlans() {
    return [MEMBERSHIP_PLANS.single, MEMBERSHIP_PLANS.owner];
  }

  async getPlatformSubscriptions() {
    return this.prisma.subscription.findMany({
      include: {
        organization: {
          select: { name: true, slug: true, contactEmail: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async setSubscriptionStatus(
    id: string,
    status: string,
    actor: { email: string; role: string },
  ) {
    if (!['active', 'suspended', 'trial'].includes(status)) {
      throw new BadRequestException('Invalid status');
    }
    const sub = await this.prisma.subscription.update({
      where: { id },
      data: { status },
      include: { organization: true },
    });

    await this.prisma.organization.update({
      where: { id: sub.orgId },
      data: { status },
    });

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: sub.orgId,
      action: 'subscription.status_change',
      entityType: 'Subscription',
      entityId: id,
      details: `Updated subscription status for ${sub.organization.name} to ${status}.`,
      reason: status === 'suspended' ? 'Suspended access via portal' : 'Restored / trial access enabled',
    });

    return sub;
  }

  async updateSubscription(
    id: string,
    body: unknown,
    actor: { email: string; role: string },
  ) {
    const existing = await this.prisma.subscription.findUnique({
      where: { id },
      include: { organization: true },
    });
    if (!existing) throw new NotFoundException('Subscription not found');

    const input = body as {
      plan?: string;
      status?: string;
      maxStations?: number;
      maxCenters?: number;
      priceInr?: number;
      features?: string[];
    };

    const data: Record<string, unknown> = {};
    if (input.plan?.trim()) {
      data.plan = input.plan.trim();
      const preset = PLATFORM_PLAN_PRESETS[input.plan.trim()];
      if (preset && input.maxStations === undefined) data.maxStations = preset.maxStations;
      if (preset && input.maxCenters === undefined) data.maxCenters = preset.maxCenters;
      if (preset && input.priceInr === undefined) data.priceInr = preset.priceInr;
      if (preset && !input.features) data.features = preset.features;
    }
    if (input.status && ['active', 'suspended', 'trial'].includes(input.status)) {
      data.status = input.status;
    }
    if (typeof input.maxStations === 'number' && input.maxStations > 0) {
      data.maxStations = Math.round(input.maxStations);
    }
    if (typeof input.maxCenters === 'number' && input.maxCenters > 0) {
      data.maxCenters = Math.round(input.maxCenters);
    }
    if (typeof input.priceInr === 'number' && input.priceInr >= 0) {
      data.priceInr = Math.round(input.priceInr);
    }
    if (Array.isArray(input.features)) {
      data.features = input.features.filter((f) => typeof f === 'string' && f.trim()).slice(0, 20);
    }

    const updated = await this.prisma.subscription.update({
      where: { id },
      data,
      include: { organization: true },
    });

    if (data.status) {
      await this.prisma.organization.update({
        where: { id: existing.orgId },
        data: { status: data.status as string },
      });
    }

    await this.audit.record({
      actorEmail: actor.email,
      actorRole: actor.role,
      orgId: existing.orgId,
      action: 'subscription.update',
      entityType: 'Subscription',
      entityId: id,
      details: `Updated plan details for ${updated.organization.name} to ${updated.plan} (${updated.status}).`,
      reason: 'Subscription package edited via super-admin',
    });

    return updated;
  }
}
