import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hashPassword, verifyPassword } from '../../common/crypto/password';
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
const DUMMY_PASSWORD = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

@Injectable()
export class AuthService {
  private windowEnds = 0;
  private attempts = 0;
  private accountAttempts = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly mailer: MailerService,
  ) {}

  private limitAttempts(email: string, accountCap = 10, globalCap = 80) {
    const now = Date.now();
    if (now >= this.windowEnds) {
      this.windowEnds = now + 60_000;
      this.attempts = 0;
      this.accountAttempts.clear();
    }
    const accountAttempts = this.accountAttempts.get(email) ?? 0;
    if (accountAttempts >= accountCap || this.attempts >= globalCap) {
      throw new HttpException('Too many sign-in attempts. Try again shortly.', 429);
    }
    this.attempts++;
    this.accountAttempts.set(email, accountAttempts + 1);
  }

  async centerLogin(body: unknown) {
    const input = body as { email?: unknown; password?: unknown } | null;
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
    this.limitAttempts(email, 10, 80);

    const admin = await this.users.findCenterAccountByEmail(email);
    const valid = await verifyPassword(
      input.password,
      admin?.passwordHash ?? DUMMY_PASSWORD,
    );

    if (!admin || !valid || !admin.enabled) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    return this.createCenterSessionResponse(admin);
  }

  private async createCenterSessionResponse(
    admin: NonNullable<Awaited<ReturnType<UsersService['findCenterAccountByEmail']>>>,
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
      process.env.GOOGLE_DESKTOP_CLIENT_ID?.trim(),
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
    if (!params.code || params.code.length > 2048 || !params.codeVerifier || params.codeVerifier.length < 43) {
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
        tokenPayload?.error_description || 'Could not complete Google desktop sign-in.',
      );
    }

    return { idToken: tokenPayload.id_token, audience: clientId };
  }

  async googleAuth(body: unknown) {
    const input = body as {
      idToken?: unknown;
      code?: unknown;
      redirectUri?: unknown;
      codeVerifier?: unknown;
    } | null;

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

    let payload:
      | {
          email?: string;
          email_verified?: boolean;
          name?: string;
          sub?: string;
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

    if (!payload?.email || !payload.email_verified || !payload.sub) {
      throw new UnauthorizedException('Your Google account email must be verified.');
    }

    const email = payload.email.trim().toLowerCase();
    if (!email || email.length > 254) {
      throw new BadRequestException('Invalid Google account email.');
    }

    this.limitAttempts(email, 15, 100);

    const admin = await this.users.findCenterAccountByEmail(email);
    if (admin) {
      if (!admin.enabled) {
        throw new ForbiddenException(
          'This account is disabled. Please contact your center owner or support.',
        );
      }
      const session = await this.createCenterSessionResponse(admin);
      return {
        status: 'authenticated' as const,
        ...session,
      };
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
    ]);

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

  async requestPasswordResetOtp(body: unknown) {
    const input = body as { email?: unknown } | null;
    if (typeof input?.email !== 'string') {
      throw new BadRequestException('Email address is required.');
    }

    const email = input.email.trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    this.limitAttempts(email, 10, 80);

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: { venue: { select: { id: true, name: true } } },
    });

    if (!admin) {
      throw new NotFoundException('No PlayLedger account found for this email address.');
    }
    if (!admin.enabled) {
      throw new ForbiddenException(
        'This account is disabled. Please contact your center owner or support.',
      );
    }

    const otp = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const otpRow = await this.prisma.emailOtp.create({
      data: {
        email,
        purpose: 'center_password_reset',
        codeHash: digestToken(`${otp}:${email}`),
        payload: {
          adminId: admin.id,
          venueId: admin.venueId,
          name: admin.name,
          centerName: admin.venue.name,
        },
        expiresAt,
      },
    });

    try {
      await this.mailer.sendPasswordResetOtp({
        to: email,
        otp,
        centerName: admin.venue.name,
        adminName: admin.name,
      });
    } catch (err) {
      await this.prisma.emailOtp.delete({ where: { id: otpRow.id } }).catch(() => undefined);
      throw err;
    }

    await this.prisma.emailOtp.deleteMany({
      where: {
        email,
        purpose: 'center_password_reset',
        usedAt: null,
        id: { not: otpRow.id },
      },
    });

    return {
      otpSent: true,
      email,
      expiresInSeconds: 600,
    };
  }

  async verifyPasswordResetOtp(body: unknown) {
    const input = body as { email?: unknown; otp?: unknown } | null;
    if (typeof input?.email !== 'string' || typeof input?.otp !== 'string') {
      throw new BadRequestException('Email and 6-digit OTP are required.');
    }

    const email = input.email.trim().toLowerCase();
    const otp = input.otp.trim();
    if (!email || !/^\d{6}$/.test(otp)) {
      throw new BadRequestException('Enter a valid 6-digit OTP code.');
    }

    const record = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_password_reset', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('OTP expired or not found. Please request a new code.');
    }

    if (record.attempts >= 5) {
      throw new BadRequestException('Too many incorrect OTP attempts. Please request a new code.');
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(digestToken(`${otp}:${email}`), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      await this.prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid verification code. Please try again.');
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
        where: { id: record.id },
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
    ]);

    return {
      verified: true,
      email,
      resetToken,
      expiresInSeconds: 900,
    };
  }

  async resetPasswordWithToken(body: unknown) {
    const input = body as {
      email?: unknown;
      resetToken?: unknown;
      newPassword?: unknown;
      confirmPassword?: unknown;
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

    if (!email || !/^[a-f0-9]{64}$/.test(resetToken)) {
      throw new BadRequestException('Invalid or expired password reset session.');
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new BadRequestException('New password must be 8-128 characters.');
    }
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('New password and confirm password do not match.');
    }

    const tokenRecord = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_password_reset_token', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!tokenRecord || tokenRecord.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Reset link expired. Please verify a fresh OTP to reset your password.',
      );
    }

    const expected = Buffer.from(tokenRecord.codeHash, 'hex');
    const actual = Buffer.from(digestToken(`${resetToken}:${email}`), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      throw new BadRequestException('Invalid password reset verification token.');
    }

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: { venue: { select: { name: true } } },
    });
    if (!admin) {
      throw new NotFoundException('Account not found.');
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: tokenRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.centerAdmin.update({
        where: { id: admin.id },
        data: { passwordHash },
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
    ]);

    return { reset: true, email };
  }

  async platformLogin(body: unknown) {
    const input = body as { email?: unknown; password?: unknown } | null;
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
    this.limitAttempts(email, 8, 60);
    const admin = await this.users.findPlatformAdminByEmail(email);
    const valid = await verifyPassword(
      input.password,
      admin?.passwordHash ?? DUMMY_PASSWORD,
    );
    if (!admin || !valid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const token = randomBytes(32).toString('hex');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.platformSession.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.prisma.platformSession.create({
        data: {
          tokenHash: digestToken(token),
          adminId: admin.id,
          expiresAt: new Date(now.getTime() + PLATFORM_SESSION_SECONDS * 1000),
        },
      }),
    ]);
    return { token, maxAge: PLATFORM_SESSION_SECONDS };
  }

  async platformLogout(authorization?: string) {
    await this.prisma.platformSession.deleteMany({
      where: { tokenHash: extractBearerDigest(authorization) },
    });
  }
}
