import type { Prisma } from '@prisma/client';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Headers,
  Optional,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { OAuth2Client } from 'google-auth-library';
import {
  consumeGoogleProof,
  recordSecurityEvent,
  securityContextFromRequest,
  throttle,
} from '../../common/crypto/challenge';
import {
  confirmEnrollment,
  enrollment,
  generateRecoveryCodes,
  verifyFactor,
} from '../../common/crypto/factors';
import { newPasswordHash, verifyPassword } from '../../common/crypto/password';
import { PrismaService } from '../../database/prisma.service';
import {
  AccessService,
  digestToken,
  extractBearerDigest,
} from '../access/access.service';
import { MailerService } from '../onboarding/mailer.service';

@Controller('v1')
export class SecurityController {
  constructor(
    private readonly db: PrismaService,
    private readonly mailer: MailerService,
    @Optional() private readonly access?: AccessService,
  ) {}

  private getAccess() {
    return this.access ?? new AccessService(this.db);
  }

  private target(rows: { tokenHash: string }[], current: string, id: string) {
    const found = rows.find((row) => digestToken(row.tokenHash) === id);
    if (id === 'others') return { not: current };
    if (!found || found.tokenHash === current) {
      throw new BadRequestException('Select a different session.');
    }
    return found.tokenHash;
  }

  private async summary(
    subject: string,
    rows: {
      tokenHash: string;
      lastSeen: Date;
      startedAt: Date;
      stepUpAt?: Date | null;
      deviceLabel?: string | null;
      ipPrefix?: string | null;
    }[],
    current: string,
  ) {
    const [factor, events] = await Promise.all([
      this.db.loginFactor.findUnique({
        where: { subject },
        select: { recovery: true },
      }),
      this.db.loginEvent.findMany({
        where: { subject },
        orderBy: { at: 'desc' },
        take: 25,
      }),
    ]);
    const currentRow = rows.find((r) => r.tokenHash === current);
    const stepUpBase = currentRow?.stepUpAt ?? currentRow?.startedAt;
    const stepUpValid = Boolean(
      stepUpBase && Date.now() - stepUpBase.getTime() < 10 * 60_000,
    );

    return {
      mfa: !!factor,
      remaining: factor?.recovery.length ?? 0,
      stepUpValid,
      sessions: rows.map((row) => ({
        id: digestToken(row.tokenHash),
        current: row.tokenHash === current,
        lastSeen: row.lastSeen,
        startedAt: row.startedAt,
        deviceLabel: row.deviceLabel ?? 'Web / Desktop client',
        ipPrefix: row.ipPrefix ?? null,
      })),
      events,
    };
  }

  @Post('super-admin/security')
  async platform(
    @Headers('authorization') auth: string,
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
  ) {
    const ctx = securityContextFromRequest(req);
    const access = this.getAccess();
    const principal = await access.resolvePlatformPrincipal(auth);
    const owner = { adminId: principal.id };
    const subject = 'platform:' + principal.id;
    const tokenHash = extractBearerDigest(auth);
    const now = new Date();
    const rows = await this.db.platformSession.findMany({
      where: {
        ...owner,
        expiresAt: { gt: now },
        lastSeen: { gt: new Date(Date.now() - 900_000) },
      },
    });

    const action = typeof body?.action === 'string' ? body.action : 'view';
    if (action === 'revoke') {
      const target = this.target(rows, tokenHash, String(body?.target || ''));
      await this.db.platformSession.deleteMany({
        where: { ...owner, tokenHash: target },
      });
      await recordSecurityEvent(this.db, {
        subject,
        action: 'Platform session revoked',
        outcome: 'info',
        ctx,
      });
      return { ok: true };
    }

    if (action === 'view') {
      const canViewCenter = ['SYSTEM_ADMIN', 'SUPPORT_L2'].includes(principal.role);
      const overview = canViewCenter
        ? await this.buildPlatformSecurityOverview(body)
        : undefined;
      return {
        ...(await this.summary(subject, rows, tokenHash)),
        hasPassword: true,
        overview,
      };
    }

    const admin = await this.db.platformAdmin.findUniqueOrThrow({
      where: { id: principal.id, enabled: true },
    });
    await throttle(this.db, 'reauth-platform', admin.email, 6);

    if (
      typeof body?.password !== 'string' ||
      body.password.length > 128 ||
      !(await verifyPassword(body.password, admin.passwordHash))
    ) {
      await recordSecurityEvent(this.db, {
        subject,
        action: 'Platform reauthentication failed',
        outcome: 'failure',
        ctx,
      });
      throw new UnauthorizedException('Confirm your password.');
    }

    const existing = await this.db.loginFactor.findUnique({ where: { subject } });
    if (action === 'setup' && !existing) {
      return enrollment(subject, admin.email);
    }

    let codes: string[] | undefined;
    const changes: Prisma.PrismaPromise<unknown>[] = [];

    if (action === 'confirm' && !existing) {
      const result = confirmEnrollment(
        subject,
        String(body.ticket || ''),
        String(body.factor || ''),
      );
      codes = result.codes;
      changes.push(this.db.loginFactor.create({ data: result.data }));
    } else {
      await verifyFactor(this.db, subject, body.factor);

      if (action === 'step_up') {
        await access.markStepUp(tokenHash, true);
        await recordSecurityEvent(this.db, {
          subject,
          action: 'Platform step-up verified',
          outcome: 'success',
          ctx,
        });
        return { ok: true, stepUpValid: true };
      }

      if (action === 'password') {
        const newPw = String(body.newPassword || '');
        if (body.password === newPw) {
          throw new BadRequestException('Choose a different password.');
        }
        const passwordHash = await newPasswordHash(newPw);
        changes.push(
          this.db.platformAdmin.update({
            where: { id: admin.id, passwordHash: admin.passwordHash },
            data: { passwordHash },
          }),
        );
      } else if (action === 'regenerate_codes' && existing) {
        const regenerated = generateRecoveryCodes();
        codes = regenerated.codes;
        changes.push(
          this.db.loginFactor.update({
            where: { subject, secret: existing.secret },
            data: { recovery: regenerated.hashes },
          }),
        );
      } else if (action === 'disable') {
        throw new ForbiddenException('MFA is mandatory for platform administrators.');
      } else {
        throw new BadRequestException('Refresh your security settings.');
      }
    }

    await this.db.$transaction([
      ...changes,
      this.db.platformSession.deleteMany({
        where: { adminId: admin.id, tokenHash: { not: tokenHash } },
      }),
    ]);
    await recordSecurityEvent(this.db, {
      subject,
      action: 'Platform security change: ' + action,
      outcome: 'success',
      ctx,
    });
    await this.mailer.notify(
      admin.email,
      'Your PlayLedger Super Admin security settings changed.',
      [`Action: ${action}`],
    );
    return { ok: true, codes };
  }

  private async buildPlatformSecurityOverview(filters: Record<string, unknown>) {
    const now = new Date();
    const last24h = new Date(Date.now() - 24 * 3600_000);

    const where: Prisma.LoginEventWhereInput = {};
    const actionFilter =
      typeof filters?.filterAction === 'string'
        ? filters.filterAction.trim()
        : '';
    const subjectFilter =
      typeof filters?.filterSubject === 'string'
        ? filters.filterSubject.trim()
        : '';
    const outcomeFilter =
      typeof filters?.filterOutcome === 'string'
        ? filters.filterOutcome.trim()
        : '';
    const fromStr =
      typeof filters?.from === 'string' ? filters.from.trim() : '';
    const toStr = typeof filters?.to === 'string' ? filters.to.trim() : '';

    if (actionFilter) {
      where.action = { contains: actionFilter, mode: 'insensitive' };
    }
    if (subjectFilter) {
      where.subject = { contains: subjectFilter, mode: 'insensitive' };
    }
    if (['success', 'failure', 'warning', 'info'].includes(outcomeFilter)) {
      where.outcome = outcomeFilter;
    }
    if (fromStr || toStr) {
      const atFilter: Prisma.DateTimeFilter = {};
      const fromDate = fromStr ? new Date(fromStr) : null;
      const toDate = toStr ? new Date(toStr) : null;
      if (fromDate && !Number.isNaN(fromDate.getTime())) atFilter.gte = fromDate;
      if (toDate && !Number.isNaN(toDate.getTime())) atFilter.lte = toDate;
      if (Object.keys(atFilter).length > 0) where.at = atFilter;
    }

    const page = Math.max(1, Number(filters?.page || 1) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(filters?.pageSize || 20) || 20));

    const [
      pendingMail,
      failedMail,
      enrolled,
      totalCenterAdmins,
      totalPlatformAdmins,
      loginSuccess24h,
      loginFailure24h,
      suspicious24h,
      otpRequests24h,
      recoveryEvents24h,
      devicesRegistered,
      devicesRevoked,
      activeCenterSessions,
      activePlatformSessions,
      rateLimitBuckets,
      totalEvents,
      recent,
    ] = await Promise.all([
      this.db.securityMail.count({ where: { deadLettered: false } }),
      this.db.securityMail.count({ where: { deadLettered: true } }),
      this.db.loginFactor.count(),
      this.db.centerAdmin.count(),
      this.db.platformAdmin.count(),
      this.db.loginEvent.count({
        where: { at: { gte: last24h }, outcome: 'success' },
      }),
      this.db.loginEvent.count({
        where: { at: { gte: last24h }, outcome: 'failure' },
      }),
      this.db.loginEvent.count({
        where: {
          at: { gte: last24h },
          OR: [{ outcome: 'warning' }, { riskSignals: { not: undefined } }],
        },
      }),
      this.db.emailOtp.count({
        where: {
          createdAt: { gte: last24h },
          purpose: { in: ['center_register', 'center_password_reset'] },
        },
      }),
      this.db.loginEvent.count({
        where: {
          at: { gte: last24h },
          action: { contains: 'recovery', mode: 'insensitive' },
        },
      }),
      this.db.device.count({ where: { status: { not: 'revoked' } } }),
      this.db.device.count({ where: { status: 'revoked' } }),
      this.db.centerSession.count({
        where: { expiresAt: { gt: now }, lastSeen: { gt: new Date(Date.now() - 3_600_000) } },
      }),
      this.db.platformSession.count({
        where: { expiresAt: { gt: now }, lastSeen: { gt: new Date(Date.now() - 900_000) } },
      }),
      this.db.authThrottle.count({ where: { expiresAt: { gt: now } } }),
      this.db.loginEvent.count({ where }),
      this.db.loginEvent.findMany({
        where,
        take: pageSize,
        skip: (page - 1) * pageSize,
        orderBy: { at: 'desc' },
      }),
    ]);

    return {
      pendingMail,
      failedMail,
      enrolled,
      totalAdmins: totalCenterAdmins + totalPlatformAdmins,
      loginSuccess24h,
      loginFailure24h,
      suspicious24h,
      otpRequests24h,
      recoveryEvents24h,
      devicesRegistered,
      devicesRevoked,
      activeCenterSessions,
      activePlatformSessions,
      rateLimitBuckets,
      page,
      pageSize,
      totalEvents,
      recent,
    };
  }

  @Post('center-admin/security')
  async center(
    @Headers('authorization') auth: string,
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
  ) {
    const ctx = securityContextFromRequest(req);
    const access = this.getAccess();
    const principal = await access.resolveCenterPrincipal(auth, false);
    const id = principal.adminId;
    const subject = 'center:' + id;
    const tokenHash = extractBearerDigest(auth);
    const admin = await this.db.centerAdmin.findUniqueOrThrow({
      where: { id, enabled: true },
    });
    const rows = await this.db.centerSession.findMany({
      where: {
        adminId: id,
        expiresAt: { gt: new Date() },
        lastSeen: { gt: new Date(Date.now() - 3_600_000) },
      },
    });

    const action = typeof body?.action === 'string' ? body.action : 'view';
    const canManageDevices = ['OWNER', 'CENTER_ADMIN'].includes(
      principal.canonicalRole,
    );

    if (action === 'view') {
      const devices = canManageDevices
        ? await this.db.device.findMany({
            where: {
              venue: { orgId: principal.orgId },
            },
            orderBy: { lastHeartbeatAt: 'desc' },
            select: {
              id: true,
              name: true,
              machineId: true,
              deviceType: true,
              appVersion: true,
              status: true,
              lastHeartbeatAt: true,
              lastSyncStatus: true,
              venueId: true,
              venue: { select: { name: true } },
            },
          })
        : [];
      return {
        ...(await this.summary(subject, rows, tokenHash)),
        google: !!admin.googleSub,
        hasPassword: admin.hasPassword,
        canManageDevices,
        devices: devices.map((d) => ({
          id: d.id,
          name: d.name,
          machineId: d.machineId.split(':')[1] || d.machineId,
          deviceType: d.deviceType,
          appVersion: d.appVersion,
          status: d.status,
          lastHeartbeatAt: d.lastHeartbeatAt,
          lastSyncStatus: d.lastSyncStatus,
          venueName: d.venue.name,
        })),
      };
    }

    if (action === 'revoke') {
      const target = this.target(rows, tokenHash, String(body?.target || ''));
      await this.db.centerSession.deleteMany({
        where: { adminId: id, tokenHash: target },
      });
      await recordSecurityEvent(this.db, {
        subject,
        action: 'Session revoked',
        outcome: 'info',
        tenantId: admin.orgId,
        venueId: admin.venueId,
        ctx,
      });
      return { ok: true };
    }

    await throttle(this.db, 'reauth', admin.email, 6);

    const existing = await this.db.loginFactor.findUnique({ where: { subject } });
    const currentRow = rows.find((r) => r.tokenHash === tokenHash);
    const recentStepUp = Boolean(
      currentRow?.stepUpAt &&
        Date.now() - currentRow.stepUpAt.getTime() < 5 * 60_000,
    );

    if (admin.hasPassword) {
      if (
        typeof body?.password !== 'string' ||
        body.password.length > 128 ||
        !(await verifyPassword(body.password, admin.passwordHash))
      ) {
        if (!recentStepUp || action === 'password' || action === 'step_up') {
          await recordSecurityEvent(this.db, {
            subject,
            action: 'Security reauthentication failed',
            outcome: 'failure',
            tenantId: admin.orgId,
            venueId: admin.venueId,
            ctx,
          });
          throw new UnauthorizedException('Confirm your current password.');
        }
      }
    } else if (!recentStepUp && action !== 'step_up') {
      // Google-only users without a password must establish a fresh step-up or verify MFA.
      throw new UnauthorizedException(
        'Confirm your identity in Security settings (or set a password via recovery) before making security changes.',
      );
    }

    if (action === 'setup' && !existing) {
      return enrollment(subject, admin.email);
    }

    let codes: string[] | undefined;
    const changes: Prisma.PrismaPromise<unknown>[] = [];

    if (action === 'confirm' && !existing) {
      const result = confirmEnrollment(
        subject,
        String(body.ticket || ''),
        String(body.factor || ''),
      );
      codes = result.codes;
      changes.push(this.db.loginFactor.create({ data: result.data }));
    } else {
      if (admin.hasPassword || existing) {
        await verifyFactor(this.db, subject, body.factor);
      }

      if (action === 'step_up') {
        if (!admin.hasPassword && typeof body.idToken === 'string') {
          await this.verifyGoogleIdentityForAdmin(admin, body.idToken, body.proof);
        }
        await access.markStepUp(tokenHash, false);
        await recordSecurityEvent(this.db, {
          subject,
          action: 'Step-up verification completed',
          outcome: 'success',
          tenantId: admin.orgId,
          venueId: admin.venueId,
          ctx,
        });
        return { ok: true, stepUpValid: true };
      }

      if (action === 'revoke_device') {
        if (!canManageDevices) {
          throw new ForbiddenException('Manager or Owner authorization required.');
        }
        const deviceId = String(body.deviceId || '').trim();
        const device = await this.db.device.findFirst({
          where: { id: deviceId, venue: { orgId: principal.orgId } },
          include: { venue: { select: { id: true, pcCounterId: true, name: true } } },
        });
        if (!device) {
          throw new BadRequestException('Desktop device not found in your organization.');
        }
        const rawMachine = device.machineId.includes(':')
          ? device.machineId.split(':')[1]
          : device.machineId;

        await this.db.$transaction([
          this.db.device.update({
            where: { id: device.id },
            data: { status: 'revoked', lastSyncStatus: 'revoked' },
          }),
          ...(device.venue.pcCounterId === rawMachine
            ? [
                this.db.venue.update({
                  where: { id: device.venueId },
                  data: { pcCounterId: null },
                }),
              ]
            : []),
          this.db.auditEvent.create({
            data: {
              actorEmail: admin.email,
              actorRole: principal.canonicalRole,
              orgId: admin.orgId,
              venueId: device.venueId,
              action: 'device.revoked_by_owner',
              entityType: 'Device',
              entityId: device.id,
              details: `Revoked counter device ${device.name} (${rawMachine}) at ${device.venue.name}.`,
              reason: 'Owner revoked counter device from Security settings',
            },
          }),
        ]);
        await recordSecurityEvent(this.db, {
          subject,
          action: `Desktop device revoked (${device.name})`,
          outcome: 'warning',
          tenantId: admin.orgId,
          venueId: device.venueId,
          ctx,
        });
        await this.mailer.notify(
          admin.email,
          `Counter device "${device.name}" was revoked and can no longer sync with PlayLedger.`,
        );
        return { ok: true };
      }

      if (action === 'password') {
        const newPw = String(body.newPassword || '');
        const passwordHash = await newPasswordHash(newPw);
        if (admin.hasPassword && body.password === newPw) {
          throw new BadRequestException('Choose a different password.');
        }
        changes.push(
          this.db.centerAdmin.update({
            where: { id, passwordHash: admin.passwordHash, enabled: true },
            data: { passwordHash, hasPassword: true },
          }),
        );
        changes.push(
          this.db.emailOtp.deleteMany({
            where: {
              email: admin.email,
              purpose: { in: ['center_password_reset', 'center_password_reset_token'] },
              usedAt: null,
            },
          }),
        );
      } else if (action === 'disable' && existing) {
        changes.push(
          this.db.loginFactor.delete({
            where: { subject, secret: existing.secret },
          }),
        );
      } else if (action === 'regenerate_codes' && existing) {
        const regenerated = generateRecoveryCodes();
        codes = regenerated.codes;
        changes.push(
          this.db.loginFactor.update({
            where: { subject, secret: existing.secret },
            data: { recovery: regenerated.hashes },
          }),
        );
      } else if (action === 'unlink' && admin.googleSub) {
        if (!admin.hasPassword) {
          throw new BadRequestException(
            'Set a password via password recovery before unlinking Google.',
          );
        }
        changes.push(
          this.db.centerAdmin.update({
            where: { id, googleSub: admin.googleSub },
            data: { googleSub: null },
          }),
        );
      } else if (action === 'link' && !admin.googleSub) {
        const googleSub = await this.verifyGoogleIdentityForAdmin(
          admin,
          body.idToken,
          body.proof,
        );
        const alreadyLinked = await this.db.centerAdmin.findUnique({
          where: { googleSub },
          select: { id: true },
        });
        if (alreadyLinked) {
          throw new ConflictException(
            'This Google account is already linked to another PlayLedger profile.',
          );
        }
        changes.push(
          this.db.centerAdmin.update({
            where: {
              id,
              passwordHash: admin.passwordHash,
              email: admin.email,
              AND: [{ googleSub: null }],
            },
            data: { googleSub },
          }),
        );
      } else {
        throw new BadRequestException('Refresh your security settings.');
      }
    }

    await this.db.$transaction([
      ...changes,
      this.db.centerSession.deleteMany({
        where: { adminId: id, tokenHash: { not: tokenHash } },
      }),
    ]);

    await recordSecurityEvent(this.db, {
      subject,
      action: 'Security change: ' + action,
      outcome: 'success',
      tenantId: admin.orgId,
      venueId: admin.venueId,
      ctx,
    });
    await this.mailer.notify(
      admin.email,
      'Your PlayLedger account security settings changed.',
      [`Action: ${action}`],
    );
    return { ok: true, codes };
  }

  private async verifyGoogleIdentityForAdmin(
    admin: { email: string },
    rawIdToken: unknown,
    proof: unknown,
  ): Promise<string> {
    const audience = process.env.GOOGLE_CLIENT_ID?.trim();
    if (
      !audience ||
      typeof rawIdToken !== 'string' ||
      rawIdToken.length > 8192
    ) {
      throw new BadRequestException('Valid Google sign-in token required.');
    }
    const ticket = await new OAuth2Client()
      .verifyIdToken({ idToken: rawIdToken, audience })
      .catch(() => null);
    const profile = ticket?.getPayload();
    await consumeGoogleProof(this.db, profile?.nonce, proof);
    if (
      !profile?.sub ||
      profile.email_verified !== true ||
      profile.email?.trim().toLowerCase() !== admin.email
    ) {
      throw new UnauthorizedException('Choose your PlayLedger email.');
    }
    return profile.sub;
  }
}
