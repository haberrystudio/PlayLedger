import { ForbiddenException, ConflictException } from '@nestjs/common';
import { balance, posting } from './ledger';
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

  async getPlatformSubscriptions(actor?: { role: string }) {
    const accounts = await this.prisma.subscription.findMany({
      include: {
        organization: {
          select: { name: true, slug: true, contactEmail: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!actor || !['SYSTEM_ADMIN', 'BILLING_OPS'].includes(actor.role)) return accounts;
    const totals = await this.prisma.$queryRaw<Array<{
      id: string; due: number; received: number; offers: number;
    }>>`
      SELECT e."subscriptionId" AS id,
        sum(CASE WHEN e.kind = 'charge' THEN e.amount ELSE -e.amount END)::float8 AS due,
        sum(CASE WHEN e.kind = 'payment' THEN e.amount ELSE 0 END)::float8 AS received,
        sum(CASE WHEN e.kind = 'offer' THEN e.amount ELSE 0 END)::float8 AS offers
      FROM membership_entries e
      WHERE e.kind <> 'reverse' AND NOT EXISTS (
        SELECT 1 FROM membership_entries r WHERE r.target = e.id
      )
      GROUP BY e."subscriptionId"
    `;
    const byId = new Map(totals.map(row => [row.id, row]));
    return accounts.map(account => ({
      ...account, billing: byId.get(account.id) ?? { due: 0, received: 0, offers: 0 },
    }));
  }

  private authorize(actor: { role: string }) {
    if (!['SYSTEM_ADMIN', 'BILLING_OPS'].includes(actor.role)) throw new ForbiddenException();
  }

  async ledger(id: string, actor: { role: string }) {
    this.authorize(actor);
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException();
    const [entries, events] = await Promise.all([
      this.prisma.membershipEntry.findMany({
        where: { subscriptionId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.auditEvent.findMany({
        where: { orgId: sub.orgId, action: { in: [
          'center_admin.membership_purchased', 'center_admin.membership_payment_failed',
          'subscription.renew', 'subscription.logout', 'subscription.status_change',
        ] } },
        orderBy: { createdAt: 'desc' }, take: 50,
        select: { id: true, details: true, createdAt: true, actorEmail: true, reason: true },
      }),
    ]);
    return { entries, events, due: balance(entries), sub };
  }

  async post(id: string, input: Record<string, unknown>, actor: { role: string; email: string }) {
    this.authorize(actor);
    const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
    const requestId = input?.requestId;
    if (reason.length < 4 || reason.length > 250 || typeof requestId !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(requestId)) {
      throw new BadRequestException('Supply a reason (4–250 characters) and request ID.');
    }
    try {
      await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM subscriptions WHERE id = ${id} FOR UPDATE`;
        const sub = await tx.subscription.findUnique({ where: { id } });
        if (!sub) throw new NotFoundException();
        const entries = await tx.membershipEntry.findMany({ where: { subscriptionId: id } });
        if (entries.some(e => e.requestId === requestId)) return;
        if (entries.length !== input.version || sub.updatedAt.toISOString() !== input.updatedAt) {
          throw new ConflictException('Account changed. Refresh before continuing.');
        }
        let details: string;
        if (input.kind === 'renew') {
          const date = String(input.date);
          const renewsAt = new Date(date + 'T00:00:00+05:30');
          if (!/^20\d\d-\d\d-\d\d$/.test(date) || !(renewsAt.getTime() > Date.now()) ||
              new Date(renewsAt.getTime() + 19800000).toISOString().slice(0, 10) !== date) {
            throw new BadRequestException('Choose a future renewal date.');
          }
          await tx.subscription.update({ where: { id }, data: { renewsAt } });
          details = 'Renewal moved from ' + sub.renewsAt.toISOString() + ' to ' + date + ' IST';
        } else if (input.kind === 'logout') {
          if (actor.role !== 'SYSTEM_ADMIN') throw new ForbiddenException();
          const result = await tx.centerSession.deleteMany({ where: { admin: { orgId: sub.orgId } } });
          details = 'Revoked ' + result.count + ' center sign-ins';
        } else {
          const entry = posting(entries, input);
          const saved = await tx.membershipEntry.create({ data: {
            ...entry, subscriptionId: id, actor: actor.email, reason, requestId,
          } });
          details = saved.kind + ' INR ' + (saved.amount / 100).toFixed(2) + ' • ' + saved.id +
            (saved.target ? ' against ' + saved.target : '');
        }
        await tx.auditEvent.create({ data: {
          orgId: sub.orgId, actorEmail: actor.email, actorRole: actor.role, requestId,
          action: 'subscription.' + String(input.kind), entityType: 'Subscription', entityId: id,
          details, reason,
        } });
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException('Receipt or request already recorded. Refresh the ledger.');
      }
      throw error;
    }
    return this.ledger(id, actor);
  }

  async setSubscriptionStatus(
    id: string,
    status: string,
    actor: { email: string; role: string },
  ) {
    this.authorize(actor);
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
    this.authorize(actor);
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
