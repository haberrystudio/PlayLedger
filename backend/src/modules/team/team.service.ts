import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { newPasswordHash } from '../../common/crypto/password';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { MailerService } from '../onboarding/mailer.service';

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    @Optional() private readonly mailer?: MailerService,
  ) {}

  async getStaff(principal: CenterPrincipal) {
    this.access.assertOwner(principal);
    const list = await this.prisma.centerAdmin.findMany({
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
    });
    return list.map((s) => ({
      ...s,
      venueName: s.venue.name,
    }));
  }

  async createStaff(body: unknown, principal: CenterPrincipal) {
    this.access.assertOwner(principal);

    const input = body as {
      venueId?: unknown;
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
    } | null;

    const venueId = typeof input?.venueId === 'string' ? input.venueId.trim() : '';
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    const email =
      typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const role = input?.role === 'manager' || input?.role === 'CENTER_ADMIN' ? 'manager' : 'staff';
    const canonicalRole = role === 'manager' ? 'CENTER_ADMIN' : 'STAFF';

    if (!venueId) {
      throw new BadRequestException(
        'Please assign this staff member to a game center.',
      );
    }
    if (!name || name.length > 100) {
      throw new BadRequestException('Please enter a valid staff name.');
    }
    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      throw new BadRequestException(
        'Please enter a valid login ID (email address).',
      );
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    const venue = await this.prisma.venue.findFirst({
      where: { id: venueId, orgId: principal.orgId },
      select: { id: true, name: true },
    });
    if (!venue) {
      throw new ForbiddenException(
        'Selected game center does not belong to your organization.',
      );
    }

    const existing = await this.prisma.centerAdmin.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'A login account with this email already exists.',
      );
    }

    const passwordHash = await newPasswordHash(password);
    const created = await this.prisma.centerAdmin.create({
      data: {
        orgId: principal.orgId,
        venueId: venue.id,
        name,
        email,
        role,
        canonicalRole,
        passwordHash,
        enabled: true,
      },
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
    });

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId: venue.id,
      action: 'center.staff_created',
      entityType: 'CenterAdmin',
      entityId: created.id,
      details: `Created ${role} account "${name}" (${email}) for "${venue.name}".`,
      reason: 'Owner created branch staff login credentials',
    });

    void this.mailer?.sendEmployeeInvitation({
      to: email,
      staffName: name,
      centerName: venue.name,
      roleLabel: canonicalRole === 'CENTER_ADMIN' ? 'Manager' : 'Staff',
      invitedBy: principal.name,
    });

    return {
      ...created,
      venueName: venue.name,
    };
  }

  async updateStaff(staffId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertOwner(principal);

    const target = await this.prisma.centerAdmin.findUnique({
      where: { id: staffId },
      include: { venue: { select: { name: true } } },
    });
    if (!target || target.orgId !== principal.orgId) {
      throw new NotFoundException(
        'Staff account not found in your organization.',
      );
    }
    if (target.id === principal.adminId && (body as any)?.enabled === false) {
      throw new BadRequestException('You cannot suspend your own owner account.');
    }

    const input = body as {
      enabled?: unknown;
      venueId?: unknown;
      role?: unknown;
      password?: unknown;
      name?: unknown;
    } | null;

    const data: Record<string, unknown> = {};
    if (typeof input?.enabled === 'boolean') data.enabled = input.enabled;
    if (typeof input?.name === 'string' && input.name.trim()) {
      data.name = input.name.trim().slice(0, 100);
    }
    if (
      target.role !== 'center_admin' &&
      (input?.role === 'staff' ||
        input?.role === 'manager' ||
        input?.role === 'CENTER_ADMIN' ||
        input?.role === 'STAFF')
    ) {
      const normalized =
        input.role === 'manager' || input.role === 'CENTER_ADMIN'
          ? 'manager'
          : 'staff';
      data.role = normalized;
      data.canonicalRole = normalized === 'manager' ? 'CENTER_ADMIN' : 'STAFF';
    }
    if (typeof input?.venueId === 'string' && input.venueId.trim()) {
      const nextVenue = await this.prisma.venue.findFirst({
        where: { id: input.venueId.trim(), orgId: principal.orgId },
        select: { id: true },
      });
      if (!nextVenue) {
        throw new ForbiddenException(
          'Target center does not belong to your organization.',
        );
      }
      data.venueId = nextVenue.id;
    }
    if (typeof input?.password === 'string' && input.password.length > 0) {
      if (input.password.length < 8 || input.password.length > 128) {
        throw new BadRequestException('New password must be 8-128 characters.');
      }
      data.passwordHash = await newPasswordHash(input.password);
    }

    const updated = await this.prisma.centerAdmin.update({
      where: { id: staffId },
      data,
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
    });

    if (
      data.enabled === false ||
      data.passwordHash ||
      data.venueId ||
      data.role ||
      data.canonicalRole
    ) {
      await this.prisma.centerSession.deleteMany({ where: { adminId: staffId } });
    }

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId: updated.venueId,
      action: 'center.staff_updated',
      entityType: 'CenterAdmin',
      entityId: staffId,
      details: `Updated staff "${updated.name}" (${updated.email}) — enabled: ${updated.enabled}, role: ${updated.role}, branch: "${updated.venue.name}".`,
      reason: 'Owner updated staff permissions or credentials',
    });

    return {
      ...updated,
      venueName: updated.venue.name,
    };
  }
}
