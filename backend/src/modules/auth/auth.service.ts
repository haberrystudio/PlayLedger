import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  activeChallenge,
  challengeFailure,
  challengeHash,
  consumeGoogleProof,
  cooldown,
  limitVolume,
  progressiveDelay,
  recordSecurityEvent,
  throttle,
  type RequestSecurityContext,
} from '../../common/crypto/challenge';
import {
  confirmEnrollment,
  enrollment,
  verifyFactorDetailed,
} from '../../common/crypto/factors';
import {
  hashPassword,
  newPasswordHash,
  shouldUpgrade,
  verifyPassword,
} from '../../common/crypto/password';
import { PrismaService } from '../../database/prisma.service';
import {
  digestToken,
  extractBearerDigest,
  resolveMaxCentersEntitlement,
} from '../access/access.service';
import { MailerService } from '../onboarding/mailer.service';
import { UsersService } from '../users/users.service';

const CENTER_SESSION_SECONDS = 12 * 60 * 60;
const PLATFORM_SESSION_SECONDS = 8 * 60 * 60;
const DUMMY_PASSWORD = `scrypt-v2:${'0'.repeat(32)}:${'0'.repeat(128)}`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly mailer: MailerService,
  ) {}

  private async detectRiskSignals(
    subject: string,
    ctx?: RequestSecurityContext,
  ): Promise<string[]> {
    if (!ctx || !this.prisma?.loginEvent?.findMany) return [];
    const recent = await this.prisma.loginEvent
      .findMany({
        where: { subject, outcome: 'success' },
        orderBy: { at: 'desc' },
        take: 10,
        select: { deviceLabel: true, ipPrefix: true },
      })
      .catch(() => [] as Array<{ deviceLabel: string | null; ipPrefix: string | null }>);
    if (!recent.length) return [];
    const signals: string[] = [];
    const knownDevice = recent.some(
      (r) => r.deviceLabel && r.deviceLabel === ctx.deviceLabel,
    );
    const knownOrigin = recent.some(
      (r) => r.ipPrefix && ctx.ipPrefix && r.ipPrefix === ctx.ipPrefix,
    );
    if (!knownDevice) signals.push('unfamiliar_device');
    if (ctx.ipPrefix && !knownOrigin) signals.push('unfamiliar_network');
    return signals;
  }

  private async secondFactor(
    subject: string,
    email: string,
    code: unknown,
    ctx?: RequestSecurityContext,
    tenant?: { orgId?: string | null; venueId?: string | null },
  ) {
    let result: { usedRecovery: boolean };
    try {
      result = await verifyFactorDetailed(this.prisma, subject, code);
    } catch (error) {
      await recordSecurityEvent(this.prisma, {
        subject,
        action: 'Factor verification failed',
        outcome: 'failure',
        tenantId: tenant?.orgId,
        venueId: tenant?.venueId,
        ctx,
      });
      throw error;
    }

    const riskSignals = await this.detectRiskSignals(subject, ctx);
    await recordSecurityEvent(this.prisma, {
      subject,
      action: result.usedRecovery
        ? 'Login verified with recovery code'
        : 'Login verified',
      outcome: result.usedRecovery ? 'warning' : 'success',
      tenantId: tenant?.orgId,
      venueId: tenant?.venueId,
      ctx,
      riskSignals,
    });

    if (result.usedRecovery) {
      await this.mailer.notify(
        email,
        'A single-use recovery code was used to sign in to your PlayLedger account.',
        ctx ? [`Device: ${ctx.deviceLabel}`] : [],
      );
    } else if (riskSignals.includes('unfamiliar_device')) {
      await this.mailer.notify(
        email,
        'A new sign-in from an unfamiliar device or browser was verified on your PlayLedger account.',
        ctx ? [`Device: ${ctx.deviceLabel}`] : [],
      );
    }
  }

  async centerLogin(body: unknown, ctx?: RequestSecurityContext) {
    const input = body as {
      email?: unknown;
      password?: unknown;
      factor?: unknown;
      mfaToken?: unknown;
    } | null;

    if (typeof input?.mfaToken === 'string' && input.mfaToken.trim()) {
      return this.completeCenterMfaChallenge(
        input.mfaToken.trim(),
        input.factor,
        ctx,
      );
    }

    if (
      typeof input?.email !== 'string' ||
      typeof input.password !== 'string'
    ) {
      throw new BadRequestException('Email and password are required.');
    }
    const email = input.email.trim().toLowerCase();
    if (
      !email ||
      email.length > 254 ||
      !input.password ||
      input.password.length > 128
    ) {
      throw new BadRequestException('Invalid sign-in input.');
    }
    if (ctx?.ip && ctx.ip !== 'unknown') {
      await throttle(this.prisma, 'login-ip', ctx.ipPrefix || ctx.ip, 40);
    }
    const hits = await throttle(this.prisma, 'login', email, 10);
    await progressiveDelay(hits);

    const admin = await this.users.findCenterAccountByEmail(email);
    const valid = await verifyPassword(
      input.password,
      admin?.passwordHash ?? DUMMY_PASSWORD,
    );

    if (!admin || !valid || !admin.enabled) {
      if (admin) {
        await recordSecurityEvent(this.prisma, {
          subject: 'center:' + admin.id,
          action: admin.enabled ? 'Password rejected' : 'Disabled account login blocked',
          outcome: 'failure',
          tenantId: admin.orgId,
          venueId: admin.venueId,
          ctx,
        });
      }
      throw new UnauthorizedException('Invalid email or password.');
    }

    const factorRow = await this.prisma.loginFactor.findUnique({
      where: { subject: 'center:' + admin.id },
      select: { subject: true },
    });
    const suppliedCode = typeof input.factor === 'string' ? input.factor.trim() : '';
    if (factorRow && !suppliedCode) {
      const mfaToken = await this.issueMfaChallenge({
        purpose: 'center_mfa_challenge',
        email,
        subject: 'center:' + admin.id,
        adminId: admin.id,
      });
      return { mfaRequired: true as const, mfaToken };
    }

    await this.secondFactor('center:' + admin.id, email, input.factor, ctx, {
      orgId: admin.orgId,
      venueId: admin.venueId,
    });
    if (shouldUpgrade(admin.passwordHash)) {
      await this.prisma.centerAdmin.updateMany({
        where: { id: admin.id, passwordHash: admin.passwordHash },
        data: { passwordHash: await hashPassword(input.password) },
      });
    }
    return this.createCenterSessionResponse(admin, ctx);
  }

  private async issueMfaChallenge(params: {
    purpose: 'center_mfa_challenge' | 'platform_mfa_challenge' | 'platform_mfa_enroll';
    email: string;
    subject: string;
    adminId: string;
  }) {
    const token = randomBytes(32).toString('hex');
    await this.prisma.$transaction([
      this.prisma.emailOtp.deleteMany({
        where: { email: params.subject, purpose: params.purpose, usedAt: null },
      }),
      this.prisma.emailOtp.create({
        data: {
          email: params.subject,
          purpose: params.purpose,
          codeHash: digestToken(token),
          payload: {
            email: params.email,
            subject: params.subject,
            adminId: params.adminId,
          },
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      }),
    ]);
    return token;
  }

  private async completeCenterMfaChallenge(
    mfaToken: string,
    factor: unknown,
    ctx?: RequestSecurityContext,
  ) {
    if (!/^[a-f0-9]{64}$/.test(mfaToken)) {
      throw new UnauthorizedException('Invalid or expired verification challenge.');
    }
    const record = await this.prisma.emailOtp.findFirst({
      where: {
        purpose: 'center_mfa_challenge',
        codeHash: digestToken(mfaToken),
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Verification challenge expired. Sign in again.');
    }
    const payload = record.payload as { adminId?: string; email?: string };
    const admin = payload.adminId
      ? await this.users.findCenterAccountById(payload.adminId)
      : null;
    if (!admin || !admin.enabled) {
      throw new UnauthorizedException('Account unavailable.');
    }
    await throttle(this.prisma, 'mfa-challenge', admin.email, 8);
    await this.secondFactor('center:' + admin.id, admin.email, factor, ctx, {
      orgId: admin.orgId,
      venueId: admin.venueId,
    });
    await this.prisma.emailOtp
      .update({
        where: activeChallenge(record.id),
        data: { usedAt: new Date() },
      })
      .catch(challengeFailure);
    return this.createCenterSessionResponse(admin, ctx);
  }

  private async createCenterSessionResponse(
    admin: NonNullable<Awaited<ReturnType<UsersService['findCenterAccountByEmail']>>>,
    ctx?: RequestSecurityContext,
  ) {
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.centerSession.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.prisma.centerSession.create({
        data: {
          tokenHash: digestToken(token),
          adminId: admin.id,
          venueId: admin.venueId,
          stepUpAt: now,
          deviceLabel: ctx?.deviceLabel ?? null,
          ipPrefix: ctx?.ipPrefix ?? null,
          expiresAt: new Date(now.getTime() + CENTER_SESSION_SECONDS * 1000),
        },
      }),
    ]);

    const subscriptionStatus =
      admin.organization.subscription?.status ?? admin.organization.status ?? 'unpurchased';
    const membershipActive =
      subscriptionStatus !== 'unpurchased' && admin.organization.status !== 'unpurchased';
    const maxCenters = resolveMaxCentersEntitlement(admin.organization.subscription);

    return {
      token,
      maxAge: CENTER_SESSION_SECONDS,
      membershipActive,
      subscriptionStatus,
      maxCenters,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        canonicalRole: this.users.getCanonicalRole(admin),
        venueId: admin.venueId,
        venueName: admin.venue.name,
        orgId: admin.orgId,
        orgName: admin.organization.name,
      },
    };
  }

  private getGoogleAudiences(): string[] {
    return [
      process.env.GOOGLE_CLIENT_ID?.trim(),
    ].filter((value): value is string => Boolean(value));
  }

  private async exchangeDesktopGoogleCode(params: {
    code: string;
    redirectUri: string;
    codeVerifier: string;
  }): Promise<{ idToken: string; audience: string }> {
    const clientId = process.env.GOOGLE_DESKTOP_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_DESKTOP_CLIENT_SECRET?.trim();
    if (!clientId) {
      throw new InternalServerErrorException(
        'Google desktop authentication is not configured (GOOGLE_DESKTOP_CLIENT_ID missing).',
      );
    }
    if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/callback$/.test(params.redirectUri)) {
      throw new BadRequestException('Invalid desktop OAuth redirect URI.');
    }
    if (!params.code || params.code.length > 2048 || !/^[A-Za-z0-9._~-]{43,128}$/.test(params.codeVerifier)) {
      throw new BadRequestException('Invalid desktop OAuth authorization code.');
    }

    const body = new URLSearchParams({
      code: params.code,
      client_id: clientId,
      redirect_uri: params.redirectUri,
      code_verifier: params.codeVerifier,
      grant_type: 'authorization_code',
    });
    if (clientSecret) {
      body.set('client_secret', clientSecret);
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });

    const tokenPayload = (await tokenRes.json().catch(() => null)) as
      | { id_token?: string; error?: string; error_description?: string }
      | null;
    if (!tokenRes.ok || !tokenPayload?.id_token) {
      throw new UnauthorizedException(
        'Could not complete Google desktop sign-in.',
      );
    }

    return { idToken: tokenPayload.id_token, audience: clientId };
  }

  async googleAuth(body: unknown, ctx?: RequestSecurityContext) {
    const input = body as {
      factor?: unknown;
      proof?: unknown;
      idToken?: unknown;
      code?: unknown;
      redirectUri?: unknown;
      codeVerifier?: unknown;
    } | null;

    limitVolume('google-start', 100);
    if (ctx?.ip && ctx.ip !== 'unknown') {
      await throttle(this.prisma, 'google-ip', ctx.ipPrefix || ctx.ip, 40);
    }
    let idToken = '';
    let audiences = this.getGoogleAudiences();

    if (typeof input?.code === 'string' && input.code.trim()) {
      if (
        typeof input.redirectUri !== 'string' ||
        typeof input.codeVerifier !== 'string'
      ) {
        throw new BadRequestException(
          'Desktop Google sign-in requires code, redirectUri, and codeVerifier.',
        );
      }
      const exchanged = await this.exchangeDesktopGoogleCode({
        code: input.code.trim(),
        redirectUri: input.redirectUri.trim(),
        codeVerifier: input.codeVerifier.trim(),
      });
      idToken = exchanged.idToken;
      audiences = [exchanged.audience];
    } else if (typeof input?.idToken === 'string' && input.idToken.trim()) {
      idToken = input.idToken.trim();
      if (!audiences.length) {
        throw new InternalServerErrorException(
          'Google authentication is not configured (GOOGLE_CLIENT_ID missing).',
        );
      }
    } else {
      throw new BadRequestException('Google credential or authorization code is required.');
    }

    if (idToken.length > 8192) throw new BadRequestException('Invalid credential.');
    let payload:
      | {
          email?: string;
          email_verified?: boolean;
          name?: string;
          sub?: string;
          nonce?: string;
          hd?: string;
        }
      | undefined;
    try {
      const oauthClient = new OAuth2Client();
      const ticket = await oauthClient.verifyIdToken({
        idToken,
        audience: audiences,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid or expired Google sign-in token.');
    }

    if (!payload?.email || payload.email_verified !== true || !payload.sub) {
      throw new UnauthorizedException('Your Google account email must be verified.');
    }

    const email = payload.email.trim().toLowerCase();
    if (!email || email.length > 254) {
      throw new BadRequestException('Invalid Google account email.');
    }

    await throttle(this.prisma, 'google', email, 15);
    if (typeof input?.code !== 'string' || !input.code.trim()) {
      await consumeGoogleProof(this.prisma, payload.nonce, input?.proof);
    }

    const admin = await this.users.findCenterAccountByEmail(email);
    if (admin) {
      if (!admin.enabled) {
        throw new ForbiddenException(
          'This account is disabled. Please contact your center owner or support.',
        );
      }
      if (admin.googleSub !== payload.sub) {
        await recordSecurityEvent(this.prisma, {
          subject: 'center:' + admin.id,
          action: 'Unlinked Google login blocked',
          outcome: 'warning',
          tenantId: admin.orgId,
          venueId: admin.venueId,
          ctx,
          riskSignals: ['unlinked_google_email_match'],
        });
        throw new UnauthorizedException(
          'Google identity is not linked. Sign in with your password or use password recovery.',
        );
      }

      const factorRow = await this.prisma.loginFactor.findUnique({
        where: { subject: 'center:' + admin.id },
        select: { subject: true },
      });
      const suppliedCode = typeof input?.factor === 'string' ? input.factor.trim() : '';
      if (factorRow && !suppliedCode) {
        const mfaToken = await this.issueMfaChallenge({
          purpose: 'center_mfa_challenge',
          email,
          subject: 'center:' + admin.id,
          adminId: admin.id,
        });
        return {
          status: 'mfa_required' as const,
          mfaToken,
        };
      }

      await this.secondFactor('center:' + admin.id, email, input?.factor, ctx, {
        orgId: admin.orgId,
        venueId: admin.venueId,
      });
      const session = await this.createCenterSessionResponse(admin, ctx);
      return {
        status: 'authenticated' as const,
        ...session,
      };
    }

    const isConsumerGmail =
      email.endsWith('@gmail.com') || email.endsWith('@googlemail.com');
    if (
      (!isConsumerGmail && !payload.hd) ||
      (await this.prisma.centerAdmin.findUnique({ where: { googleSub: payload.sub } }))
    ) {
      throw new UnauthorizedException('Please use email sign-in or account recovery.');
    }

    const fallbackName = email.split('@')[0] || 'Center Admin';
    const name = (payload.name || fallbackName).trim().slice(0, 100) || fallbackName;
    const onboardingToken = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.emailOtp.deleteMany({
        where: { email, purpose: 'center_google_register', usedAt: null },
      }),
      this.prisma.emailOtp.create({
        data: {
          email,
          purpose: 'center_google_register',
          codeHash: digestToken(onboardingToken),
          payload: {
            email,
            name,
            googleSub: payload.sub,
          },
          expiresAt,
        },
      }),
    ]).catch(challengeFailure);

    return {
      status: 'needs_registration' as const,
      onboardingToken,
      expiresInSeconds: 900,
      profile: {
        email,
        name,
      },
    };
  }

  async centerLogout(authorization?: string) {
    await this.prisma.centerSession.deleteMany({
      where: {
        tokenHash: extractBearerDigest(
          authorization,
          'Missing or invalid center session token.',
        ),
      },
    });
  }

  async requestPasswordResetOtp(body: unknown, ctx?: RequestSecurityContext) {
    const input = body as { email?: unknown } | null;
    if (typeof input?.email !== 'string') {
      throw new BadRequestException('Email address is required.');
    }

    const email = input.email.trim().toLowerCase();
    if (!email || email.length > 254 || /[,;<>:]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    if (ctx?.ip && ctx.ip !== 'unknown') {
      await throttle(this.prisma, 'reset-ip', ctx.ipPrefix || ctx.ip, 20, 900);
    }
    await throttle(this.prisma, 'reset', email, 3, 900);
    await cooldown(this.prisma, 'reset', email);

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: { venue: { select: { id: true, name: true } } },
    });

    if (!admin?.enabled) {
      // Equalize response timing to mitigate account enumeration.
      await new Promise((resolve) => setTimeout(resolve, 25));
      return { otpSent: true, email, expiresInSeconds: 300 };
    }

    const otp = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const [, otpRow] = await this.prisma.$transaction([
      this.prisma.emailOtp.deleteMany({ where: { email, purpose: 'center_password_reset', usedAt: null } }),
      this.prisma.emailOtp.create({
        data: {
          email,
          purpose: 'center_password_reset',
          codeHash: challengeHash('center_password_reset', email, otp),
          payload: {
            adminId: admin.id,
            venueId: admin.venueId,
            name: admin.name,
            centerName: admin.venue.name,
          },
          expiresAt,
        },
      }),
    ]).catch(challengeFailure);

    await recordSecurityEvent(this.prisma, {
      subject: 'center:' + admin.id,
      action: 'Password reset OTP requested',
      outcome: 'info',
      tenantId: admin.orgId,
      venueId: admin.venueId,
      ctx,
    });

    // Keep SMTP latency out of the public account lookup response.
    await this.mailer.sendPasswordResetOtp({
      challengeId: otpRow.id,
      to: email,
      otp,
      centerName: admin.venue.name,
      adminName: admin.name,
    }).catch(() =>
      this.prisma.emailOtp.deleteMany({ where: { id: otpRow.id } }).catch(() => undefined),
    );

    return {
      otpSent: true,
      email,
      expiresInSeconds: 300,
    };
  }

  async verifyPasswordResetOtp(body: unknown) {
    const input = body as { email?: unknown; otp?: unknown } | null;
    if (typeof input?.email !== 'string' || typeof input?.otp !== 'string') {
      throw new BadRequestException('Email and 6-digit OTP are required.');
    }

    const email = input.email.trim().toLowerCase();
    const otp = input.otp.trim();
    if (!email || email.length > 254 || !/^\d{6}$/.test(otp)) {
      throw new BadRequestException('Enter a valid 6-digit OTP code.');
    }

    await throttle(this.prisma, 'verify-center_password_reset', email, 10);
    const record = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_password_reset', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    if (record.attempts >= 5) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(challengeHash('center_password_reset', email, otp), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      await this.prisma.emailOtp.update({
        where: activeChallenge(record.id),
        data: { attempts: { increment: 1 } },
      }).catch(challengeFailure);
      throw new BadRequestException('Invalid or expired verification code.');
    }

    const draft = record.payload as {
      adminId: string;
      venueId: string;
      name: string;
      centerName: string;
    };

    const resetToken = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: activeChallenge(record.id),
        data: { usedAt: now },
      }),
      this.prisma.emailOtp.deleteMany({
        where: { email, purpose: 'center_password_reset_token', usedAt: null },
      }),
      this.prisma.emailOtp.create({
        data: {
          email,
          purpose: 'center_password_reset_token',
          codeHash: digestToken(`${resetToken}:${email}`),
          payload: draft,
          expiresAt,
        },
      }),
    ]).catch(challengeFailure);

    return {
      verified: true,
      email,
      resetToken,
      expiresInSeconds: 900,
    };
  }

  async resetPasswordWithToken(body: unknown, ctx?: RequestSecurityContext) {
    const input = body as {
      email?: unknown;
      resetToken?: unknown;
      newPassword?: unknown;
      confirmPassword?: unknown;
      factor?: unknown;
    } | null;

    if (
      typeof input?.email !== 'string' ||
      typeof input.resetToken !== 'string' ||
      typeof input.newPassword !== 'string' ||
      typeof input.confirmPassword !== 'string'
    ) {
      throw new BadRequestException(
        'Email, reset token, new password, and confirm password are required.',
      );
    }

    const email = input.email.trim().toLowerCase();
    const resetToken = input.resetToken.trim();
    const { newPassword, confirmPassword } = input;

    if (!email || email.length > 254 || !/^[a-f0-9]{64}$/.test(resetToken)) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new BadRequestException('New password must be 8-128 characters.');
    }
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('New password and confirm password do not match.');
    }

    await throttle(this.prisma, 'reset-finish', email, 10);
    const tokenRecord = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_password_reset_token', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!tokenRecord || tokenRecord.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }

    const expected = Buffer.from(tokenRecord.codeHash, 'hex');
    const actual = Buffer.from(digestToken(`${resetToken}:${email}`), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: { venue: { select: { name: true } } },
    });
    if (!admin?.enabled || (tokenRecord.payload as { adminId?: string } | null)?.adminId !== admin.id) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }

    const passwordHash = await newPasswordHash(newPassword);
    const factorResult = await verifyFactorDetailed(this.prisma, 'center:' + admin.id, input.factor);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: activeChallenge(tokenRecord.id),
        data: { usedAt: now },
      }),
      this.prisma.emailOtp.deleteMany({
        where: { email, purpose: 'center_password_reset', usedAt: null },
      }),
      this.prisma.centerAdmin.update({
        where: { id: admin.id, email, enabled: true },
        data: { passwordHash, hasPassword: true },
      }),
      this.prisma.centerSession.deleteMany({
        where: { adminId: admin.id },
      }),
      this.prisma.auditEvent.create({
        data: {
          actorEmail: email,
          actorRole: 'Center Admin',
          orgId: admin.orgId,
          venueId: admin.venueId,
          action: 'center_admin.password_reset',
          entityType: 'CenterAdmin',
          entityId: admin.id,
          details: `Completed OTP-verified password reset for ${email} (${admin.venue.name}).`,
          reason: 'Self-serve OTP-verified Center Admin password reset',
        },
      }),
    ]).catch(challengeFailure);

    await recordSecurityEvent(this.prisma, {
      subject: 'center:' + admin.id,
      action: factorResult.usedRecovery
        ? 'Password reset using recovery code'
        : 'Password reset completed',
      outcome: 'success',
      tenantId: admin.orgId,
      venueId: admin.venueId,
      ctx,
    });
    await this.mailer.notify(
      email,
      'Your PlayLedger password was reset and all previous sessions were signed out.',
    );
    return { reset: true, email };
  }

  private async createPlatformSessionResponse(
    adminId: bigint,
    ctx?: RequestSecurityContext,
  ) {
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.platformSession.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.prisma.platformSession.create({
        data: {
          tokenHash: digestToken(token),
          adminId,
          stepUpAt: now,
          deviceLabel: ctx?.deviceLabel ?? null,
          ipPrefix: ctx?.ipPrefix ?? null,
          expiresAt: new Date(now.getTime() + PLATFORM_SESSION_SECONDS * 1000),
        },
      }),
    ]);
    return { token, maxAge: PLATFORM_SESSION_SECONDS };
  }

  async platformLogin(body: unknown, ctx?: RequestSecurityContext) {
    const input = body as {
      email?: unknown;
      password?: unknown;
      factor?: unknown;
    } | null;
    if (
      typeof input?.email !== 'string' ||
      typeof input.password !== 'string'
    ) {
      throw new BadRequestException('Email and password are required.');
    }
    const email = input.email.trim().toLowerCase();
    if (
      !email ||
      email.length > 254 ||
      !input.password ||
      input.password.length > 128
    ) {
      throw new BadRequestException('Invalid sign-in input.');
    }
    if (ctx?.ip && ctx.ip !== 'unknown') {
      await throttle(this.prisma, 'platform-ip', ctx.ipPrefix || ctx.ip, 25);
    }
    const hits = await throttle(this.prisma, 'platform', email, 8);
    await progressiveDelay(hits);
    const admin = await this.users.findPlatformAdminByEmail(email);
    const valid = await verifyPassword(
      input.password,
      admin?.passwordHash ?? DUMMY_PASSWORD,
    );
    if (!admin || !valid) {
      if (admin) {
        await recordSecurityEvent(this.prisma, {
          subject: 'platform:' + admin.id,
          action: 'Platform password rejected',
          outcome: 'failure',
          ctx,
        });
      }
      throw new UnauthorizedException('Invalid email or password.');
    }

    const subject = 'platform:' + admin.id;
    const existingFactor = await this.prisma.loginFactor.findUnique({
      where: { subject },
      select: { subject: true },
    });

    // Mandatory MFA: unenrolled platform admins enter a restricted setup flow with NO session granted.
    if (!existingFactor) {
      const enrollmentToken = await this.issueMfaChallenge({
        purpose: 'platform_mfa_enroll',
        email,
        subject,
        adminId: admin.id.toString(),
      });
      await recordSecurityEvent(this.prisma, {
        subject,
        action: 'Platform MFA enrollment required',
        outcome: 'info',
        ctx,
      });
      return {
        mfaEnrollmentRequired: true as const,
        enrollmentToken,
      };
    }

    await this.secondFactor(subject, email, input.factor, ctx);
    if (shouldUpgrade(admin.passwordHash)) {
      await this.prisma.platformAdmin.updateMany({
        where: { id: admin.id, passwordHash: admin.passwordHash },
        data: { passwordHash: await hashPassword(input.password) },
      });
    }
    return this.createPlatformSessionResponse(admin.id, ctx);
  }

  async startRestrictedPlatformMfa(body: unknown) {
    const input = body as { enrollmentToken?: unknown } | null;
    if (
      typeof input?.enrollmentToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(input.enrollmentToken.trim())
    ) {
      throw new UnauthorizedException('Invalid or expired MFA enrollment session.');
    }
    const record = await this.prisma.emailOtp.findFirst({
      where: {
        purpose: 'platform_mfa_enroll',
        codeHash: digestToken(input.enrollmentToken.trim()),
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('MFA enrollment session expired. Sign in again.');
    }
    const payload = record.payload as { subject?: string; email?: string };
    if (!payload.subject || !payload.email) {
      throw new UnauthorizedException('Invalid enrollment session.');
    }
    const existing = await this.prisma.loginFactor.findUnique({
      where: { subject: payload.subject },
    });
    if (existing) {
      throw new BadRequestException('Authenticator already enrolled.');
    }
    return enrollment(payload.subject, payload.email);
  }

  async confirmRestrictedPlatformMfa(
    body: unknown,
    ctx?: RequestSecurityContext,
  ) {
    const input = body as {
      enrollmentToken?: unknown;
      ticket?: unknown;
      code?: unknown;
    } | null;
    if (
      typeof input?.enrollmentToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(input.enrollmentToken.trim()) ||
      typeof input.ticket !== 'string' ||
      typeof input.code !== 'string'
    ) {
      throw new BadRequestException('Enrollment token, setup ticket, and 6-digit code are required.');
    }
    const record = await this.prisma.emailOtp.findFirst({
      where: {
        purpose: 'platform_mfa_enroll',
        codeHash: digestToken(input.enrollmentToken.trim()),
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('MFA enrollment session expired. Sign in again.');
    }
    const payload = record.payload as {
      subject?: string;
      email?: string;
      adminId?: string;
    };
    if (!payload.subject || !payload.email || !payload.adminId) {
      throw new UnauthorizedException('Invalid enrollment session.');
    }

    const existing = await this.prisma.loginFactor.findUnique({
      where: { subject: payload.subject },
    });
    if (existing) {
      throw new BadRequestException('Authenticator already enrolled.');
    }

    const confirmed = confirmEnrollment(
      payload.subject,
      input.ticket,
      input.code.trim(),
    );

    const adminId = BigInt(payload.adminId);
    await this.prisma
      .$transaction([
        this.prisma.emailOtp.update({
          where: activeChallenge(record.id),
          data: { usedAt: new Date() },
        }),
        this.prisma.loginFactor.create({ data: confirmed.data }),
        this.prisma.platformSession.deleteMany({ where: { adminId } }),
      ])
      .catch(challengeFailure);

    await recordSecurityEvent(this.prisma, {
      subject: payload.subject,
      action: 'Platform authenticator enrolled',
      outcome: 'success',
      ctx,
    });
    await this.mailer.notify(
      payload.email,
      'Mandatory authenticator MFA was enrolled on your Super Admin account.',
    );

    return { ok: true, codes: confirmed.codes };
  }

  async platformLogout(authorization?: string) {
    await this.prisma.platformSession.deleteMany({
      where: { tokenHash: extractBearerDigest(authorization) },
    });
  }
}
