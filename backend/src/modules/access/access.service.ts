import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  type AppPermission,
  type CanonicalRole,
  getPermissionsForRole,
  hasPermission,
  resolveCanonicalRole,
} from './permissions';

export interface CenterPrincipal {
  tokenHash: string;
  adminId: string;
  name: string;
  email: string;
  role: string; // legacy wire role preserved for existing frontend contracts
  canonicalRole: CanonicalRole;
  permissions: AppPermission[];
  orgId: string;
  venueId: string;
  maxCenters: number;
  ownershipStatus: string;
  venue: any;
}

export interface PlatformPrincipal {
  id: bigint;
  email: string;
  name: string;
  role: string;
  canonicalRole: 'SUPER_ADMIN';
}

export function digestToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function extractBearerDigest(
  authorization: string | undefined,
  errMsg = 'Missing or invalid session token.',
): string {
  if (!authorization || !/^Bearer [a-f0-9]{64}$/.test(authorization)) {
    throw new UnauthorizedException(errMsg);
  }
  return digestToken(authorization.slice(7));
}

export function resolveMaxCentersEntitlement(
  sub?: { maxCenters?: number | null; plan?: string | null; features?: string[] | null } | null,
): number {
  if (!sub) return 1;
  if (typeof sub.maxCenters === 'number' && sub.maxCenters >= 1) {
    return sub.maxCenters;
  }
  const plan = (sub.plan || '').toLowerCase();
  if (plan.includes('owner') || plan.includes('enterprise')) return 4;
  if (sub.features?.some((f) => f.toLowerCase().includes('4 game centers'))) return 4;
  return 1;
}

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireFresh(authorization: string | undefined, platform: boolean) {
    const cutoff = new Date(Date.now() - 10 * 60_000);
    const where = {
      tokenHash: extractBearerDigest(authorization),
      OR: [{ stepUpAt: { gt: cutoff } }, { stepUpAt: null, startedAt: { gt: cutoff } }],
    };
    const recent = platform
      ? await this.prisma.platformSession.findFirst({ where })
      : await this.prisma.centerSession.findFirst({ where });
    if (!recent) {
      throw new ForbiddenException(
        'Recent verification required. Confirm your credentials in Security settings or sign in again.',
      );
    }
  }

  async markStepUp(tokenHash: string, platform: boolean) {
    const now = new Date();
    if (platform) {
      await this.prisma.platformSession.updateMany({
        where: { tokenHash },
        data: { stepUpAt: now, lastSeen: now },
      });
    } else {
      await this.prisma.centerSession.updateMany({
        where: { tokenHash },
        data: { stepUpAt: now, lastSeen: now },
      });
    }
  }

  async resolvePlatformPrincipal(authorization?: string): Promise<PlatformPrincipal> {
    const tokenHash = extractBearerDigest(authorization);
    const session = await this.prisma.platformSession.findUnique({
      where: {
        tokenHash,
        expiresAt: { gt: new Date() },
        admin: { enabled: true },
      },
      select: {
        lastSeen: true,
        admin: { select: { id: true, email: true, name: true, role: true } },
      },
    });
    if (!session) throw new UnauthorizedException();
    if (session.lastSeen && Date.now() - session.lastSeen.getTime() > 900_000) {
      await this.prisma.platformSession.deleteMany({ where: { tokenHash } });
      throw new UnauthorizedException('Session timed out due to inactivity.');
    }
    if (session.lastSeen && Date.now() - session.lastSeen.getTime() > 60_000) {
      const touched = await this.prisma.platformSession.updateMany({
        where: { tokenHash, lastSeen: { gt: new Date(Date.now() - 900_000) } },
        data: { lastSeen: new Date() },
      });
      if (!touched.count) throw new UnauthorizedException();
    }
    if (
      Math.random() < 0.01 &&
      typeof this.prisma.platformSession.deleteMany === 'function'
    ) {
      void Promise.resolve(
        this.prisma.platformSession.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        }),
      ).catch(() => undefined);
    }
    return {
      ...session.admin,
      canonicalRole: 'SUPER_ADMIN',
    };
  }

  async resolveCenterPrincipal(
    authorization?: string,
    requireMembership = true,
  ): Promise<CenterPrincipal> {
    const tokenHash = extractBearerDigest(
      authorization,
      'Missing or invalid center session token.',
    );
    const session = await this.prisma.centerSession.findUnique({
      relationLoadStrategy: 'join', // one round trip to the far-away database, not one per relation
      where: {
        tokenHash,
        expiresAt: { gt: new Date() },
        admin: { enabled: true },
      },
      include: {
        admin: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            canonicalRole: true,
            orgId: true,
            venueId: true,
            venue: {
              include: {
                organization: {
                  include: { subscription: true },
                },
              },
            },
          },
        },
      },
    });
    if (!session) throw new UnauthorizedException('Session expired or invalid.');

    if (session.lastSeen && Date.now() - session.lastSeen.getTime() > 3_600_000) {
      await this.prisma.centerSession.deleteMany({ where: { tokenHash } });
      throw new UnauthorizedException('Session timed out due to inactivity.');
    }
    if (session.lastSeen && Date.now() - session.lastSeen.getTime() > 60_000) {
      const touched = await this.prisma.centerSession.updateMany({
        where: { tokenHash, lastSeen: { gt: new Date(Date.now() - 3_600_000) } },
        data: { lastSeen: new Date() },
      });
      if (!touched.count) throw new UnauthorizedException();
    }
    if (
      Math.random() < 0.01 &&
      typeof this.prisma.centerSession.deleteMany === 'function'
    ) {
      void Promise.resolve(
        this.prisma.centerSession.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        }),
      ).catch(() => undefined);
    }
    const canonicalRole = resolveCanonicalRole({
      role: session.admin.role,
      canonicalRole: session.admin.canonicalRole,
      email: session.admin.email,
      ownerEmail: session.admin.venue?.organization?.ownerEmail,
    });

    // Only business-level OWNER (or legacy owner center_admin) may hold a switched active center
    if (
      canonicalRole === 'OWNER' &&
      session.venueId &&
      session.venueId !== session.admin.venueId
    ) {
      const switchedVenue = await this.prisma.venue.findFirst({
        where: { id: session.venueId, orgId: session.admin.orgId },
        include: {
          organization: {
            include: { subscription: true },
          },
        },
      });
      if (switchedVenue) {
        session.admin.venueId = switchedVenue.id;
        session.admin.venue = switchedVenue;
      }
    }

    const org = session.admin.venue?.organization;
    const sub = org?.subscription;
    const subscriptionStatus = sub?.status ?? org?.status ?? 'unpurchased';
    // Honor platform suspension even for a previously issued center session.
    if (subscriptionStatus === 'suspended' || org?.status === 'suspended' || session.admin.venue?.status === 'suspended') {
      throw new ForbiddenException('Membership suspended. Contact platform support.');
    }
    const membershipActive =
      subscriptionStatus !== 'unpurchased' && org?.status !== 'unpurchased';

    if (requireMembership && !membershipActive) {
      throw new ForbiddenException(
        'MEMBERSHIP_REQUIRED: Complete your PlayLedger membership purchase to access the dashboard.',
      );
    }

    const maxCenters = resolveMaxCentersEntitlement(sub);

    return {
      tokenHash,
      adminId: session.admin.id,
      name: session.admin.name,
      email: session.admin.email,
      role: session.admin.role,
      canonicalRole,
      permissions: getPermissionsForRole(canonicalRole),
      orgId: session.admin.orgId,
      venueId: session.admin.venueId,
      maxCenters,
      ownershipStatus: org?.ownershipStatus ?? 'verified',
      venue: session.admin.venue,
    };
  }

  assertPermission(principal: CenterPrincipal, permission: AppPermission) {
    if (!hasPermission(principal.canonicalRole, permission)) {
      throw new ForbiddenException(
        `Role "${principal.canonicalRole}" does not have permission "${permission}".`,
      );
    }
  }

  assertOwner(principal: CenterPrincipal) {
    if (principal.canonicalRole !== 'OWNER' && principal.role !== 'center_admin') {
      throw new ForbiddenException('Only the Arena Owner can access this workspace.');
    }
  }

  assertAuthorizedManager(principal: CenterPrincipal) {
    if (principal.canonicalRole === 'STAFF' || principal.role === 'staff') {
      throw new ForbiddenException(
        'Manager or Owner authorization is required for this sensitive action.',
      );
    }
  }

  assertSameOrg(recordOrgId: string | null | undefined, principal: CenterPrincipal) {
    if (!recordOrgId || recordOrgId !== principal.orgId) {
      throw new ForbiddenException(
        'Access denied: record belongs to a different organization.',
      );
    }
  }

  assertSameCenter(recordVenueId: string | null | undefined, principal: CenterPrincipal) {
    if (!recordVenueId || recordVenueId !== principal.venueId) {
      throw new ForbiddenException(
        'Access denied: record belongs to a different gaming center.',
      );
    }
  }

  /**
   * Serializes center creation for an organization inside the caller's DB transaction
   * using SELECT ... FOR UPDATE on the organization row so concurrent requests cannot
   * exceed the 1-center or 4-center subscription entitlement limit.
   */
  async enforceCenterLimitInTx(tx: any, orgId: string): Promise<{ existingCount: number; maxCenters: number }> {
    if (typeof tx.$queryRawUnsafe === 'function') {
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "organizations" WHERE "id" = $1 FOR UPDATE`,
        orgId,
      );
    }

    const [org, existingCount] = await Promise.all([
      tx.organization.findUnique({
        where: { id: orgId },
        include: { subscription: true },
      }),
      tx.venue.count({ where: { orgId } }),
    ]);

    const maxCenters = resolveMaxCentersEntitlement(org?.subscription);
    if (existingCount >= maxCenters) {
      throw new ForbiddenException(
        maxCenters === 1
          ? 'Your Single Game Center membership supports 1 center.'
          : `Your Arena Owner Pass limit of ${maxCenters} game centers has been reached.`,
      );
    }

    return { existingCount, maxCenters };
  }
}
