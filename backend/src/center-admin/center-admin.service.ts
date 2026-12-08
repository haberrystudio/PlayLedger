import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { hashPassword, verifyPassword } from '../super-admin/password';
import { calculateSessionBilling } from './billing';
import { MailerService } from './mailer.service';

const sessionSeconds = 12 * 60 * 60;
const MEMBERSHIP_GST_PERCENT = 18;

type PlanKey = 'single' | 'owner';

function formatInrPaise(paise: number) {
  return (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildPlanSpec(params: {
  key: PlanKey;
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

const MEMBERSHIP_PLANS = {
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

function resolveMaxCenters(sub?: { plan?: string | null; features?: string[] | null } | null) {
  if (!sub) return 1;
  const plan = (sub.plan || '').toLowerCase();
  if (plan.includes('owner') || plan.includes('enterprise')) return 4;
  if (sub.features?.some((f) => f.toLowerCase().includes('4 game centers'))) return 4;
  return 1;
}

const dummyPassword = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function sessionDigest(authorization: string | undefined) {
  if (!authorization || !/^Bearer [a-f0-9]{64}$/.test(authorization)) {
    throw new UnauthorizedException('Missing or invalid center session token.');
  }
  return digest(authorization.slice(7));
}

interface PauseLogEntry {
  pausedAt: string;
  resumedAt?: string;
  durationSeconds?: number;
}

@Injectable()
export class CenterAdminService {
  private windowEnds = 0;
  private attempts = 0;
  private accountAttempts = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
  ) {}

  private limitAttempts(email: string) {
    const now = Date.now();
    if (now >= this.windowEnds) {
      this.windowEnds = now + 60_000;
      this.attempts = 0;
      this.accountAttempts.clear();
    }
    const accountAttempts = this.accountAttempts.get(email) ?? 0;
    if (accountAttempts >= 10 || this.attempts >= 80) {
      throw new HttpException(
        'Too many sign-in attempts. Try again shortly.',
        429,
      );
    }
    this.attempts++;
    this.accountAttempts.set(email, accountAttempts + 1);
  }

  async login(body: unknown) {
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
    this.limitAttempts(email);

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: {
        venue: { select: { id: true, name: true, status: true } },
        organization: {
          select: {
            id: true,
            name: true,
            status: true,
            subscription: { select: { status: true, plan: true } },
          },
        },
      },
    });

    const valid = await verifyPassword(
      input.password,
      admin?.passwordHash ?? dummyPassword,
    );

    if (!admin || !valid || !admin.enabled) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const token = randomBytes(32).toString('hex');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.centerSession.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.prisma.centerSession.create({
        data: {
          tokenHash: digest(token),
          adminId: admin.id,
          venueId: admin.venueId,
          expiresAt: new Date(now.getTime() + sessionSeconds * 1000),
        },
      }),
    ]);

    const subscriptionStatus =
      admin.organization.subscription?.status ?? admin.organization.status ?? 'unpurchased';
    const membershipActive =
      subscriptionStatus !== 'unpurchased' && admin.organization.status !== 'unpurchased';
    const maxCenters = resolveMaxCenters(admin.organization.subscription);

    return {
      token,
      maxAge: sessionSeconds,
      membershipActive,
      subscriptionStatus,
      maxCenters,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        venueId: admin.venueId,
        venueName: admin.venue.name,
        orgId: admin.orgId,
        orgName: admin.organization.name,
      },
    };
  }

  async checkRegistrationEmailAvailability(rawEmail?: string) {
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { valid: false, registered: false };
    }
    const existing = await this.prisma.centerAdmin.findUnique({
      where: { email },
      select: { id: true },
    });
    return {
      valid: true,
      registered: Boolean(existing),
    };
  }

  async requestRegistrationOtp(body: unknown) {
    const input = body as {
      name?: unknown;
      centerName?: unknown;
      organizationName?: unknown;
      email?: unknown;
      countryCode?: unknown;
      phone?: unknown;
      country?: unknown;
      state?: unknown;
      district?: unknown;
      address?: unknown;
      password?: unknown;
    } | null;

    if (
      typeof input?.name !== 'string' ||
      typeof input.centerName !== 'string' ||
      typeof input.email !== 'string' ||
      typeof input.password !== 'string'
    ) {
      throw new BadRequestException(
        'Name, center name, email, and password are required.',
      );
    }

    const name = input.name.trim();
    const centerName = input.centerName.trim();
    const orgName =
      typeof input.organizationName === 'string' && input.organizationName.trim()
        ? input.organizationName.trim()
        : centerName;
    const email = input.email.trim().toLowerCase();
    const countryCode =
      typeof input.countryCode === 'string' && input.countryCode.trim()
        ? input.countryCode.trim()
        : '+91';
    const rawPhone = typeof input.phone === 'string' ? input.phone.trim() : '';
    const phoneDigits = rawPhone.replace(/\D/g, '');
    if (rawPhone && !rawPhone.startsWith('+') && phoneDigits.length !== 10) {
      throw new BadRequestException('Please enter a valid 10-digit phone number.');
    }
    const phone = rawPhone
      ? rawPhone.startsWith('+')
        ? rawPhone
        : `${countryCode} ${phoneDigits}`
      : null;
    const country =
      typeof input.country === 'string' && input.country.trim()
        ? input.country.trim()
        : 'India';
    const state =
      typeof input.state === 'string' ? input.state.trim() || null : null;
    const district =
      typeof input.district === 'string' ? input.district.trim() || null : null;
    const explicitAddress =
      typeof input.address === 'string' ? input.address.trim() || null : null;
    const address =
      explicitAddress ||
      [district, state, country].filter(Boolean).join(', ') ||
      null;
    const password = input.password;

    if (!name || name.length > 100) {
      throw new BadRequestException('Please enter a valid full name.');
    }
    if (!centerName || centerName.length > 120) {
      throw new BadRequestException('Please enter a valid gaming center name.');
    }
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }
    if (!country || !state || !district) {
      throw new BadRequestException('Country, state, and district are required.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    this.limitAttempts(email);

    const existing = await this.prisma.centerAdmin.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A center admin with this email already exists.');
    }

    const otp = randomInt(100000, 1000000).toString();
    const passwordHash = await hashPassword(password);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const otpRow = await this.prisma.emailOtp.create({
      data: {
        email,
        purpose: 'center_register',
        codeHash: digest(`${otp}:${email}`),
        payload: {
          name,
          centerName,
          orgName,
          phone,
          country,
          state,
          district,
          address,
          passwordHash,
        },
        expiresAt,
      },
    });

    try {
      await this.mailer.sendRegistrationOtp({
        to: email,
        otp,
        centerName,
        adminName: name,
      });
    } catch (err) {
      await this.prisma.emailOtp.delete({ where: { id: otpRow.id } }).catch(() => undefined);
      throw err;
    }

    await this.prisma.emailOtp.deleteMany({
      where: {
        email,
        purpose: 'center_register',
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

  async resendRegistrationOtp(body: unknown) {
    const input = body as {
      email?: unknown;
      name?: unknown;
      centerName?: unknown;
      password?: unknown;
    } | null;

    if (typeof input?.email !== 'string') {
      throw new BadRequestException('Email address is required to resend OTP.');
    }

    const email = input.email.trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    const latest = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_register', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest) {
      if (
        typeof input.name === 'string' &&
        typeof input.centerName === 'string' &&
        typeof input.password === 'string'
      ) {
        return this.requestRegistrationOtp(body);
      }
      throw new BadRequestException(
        'No pending registration found for this email. Please submit your details again.',
      );
    }

    this.limitAttempts(email);

    const existing = await this.prisma.centerAdmin.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A center admin with this email already exists.');
    }

    const draft = latest.payload as {
      name: string;
      centerName: string;
      orgName: string;
      phone: string | null;
      country?: string;
      state?: string | null;
      district?: string | null;
      address: string | null;
      passwordHash: string;
    };

    const otp = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const otpRow = await this.prisma.emailOtp.create({
      data: {
        email,
        purpose: 'center_register',
        codeHash: digest(`${otp}:${email}`),
        payload: draft,
        expiresAt,
      },
    });

    try {
      await this.mailer.sendRegistrationOtp({
        to: email,
        otp,
        centerName: draft.centerName,
        adminName: draft.name,
      });
    } catch (err) {
      await this.prisma.emailOtp.delete({ where: { id: otpRow.id } }).catch(() => undefined);
      throw err;
    }

    await this.prisma.emailOtp.deleteMany({
      where: {
        email,
        purpose: 'center_register',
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

  async verifyRegistrationOtp(body: unknown) {
    const input = body as { email?: unknown; otp?: unknown } | null;
    if (typeof input?.email !== 'string' || typeof input.otp !== 'string') {
      throw new BadRequestException('Email and 6-digit OTP are required.');
    }

    const email = input.email.trim().toLowerCase();
    const otp = input.otp.trim();
    if (!email || !/^\d{6}$/.test(otp)) {
      throw new BadRequestException('Enter a valid 6-digit OTP code.');
    }

    const record = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_register', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('OTP expired or not found. Please request a new code.');
    }

    if (record.attempts >= 5) {
      throw new BadRequestException('Too many incorrect OTP attempts. Please request a new code.');
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(digest(`${otp}:${email}`), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      await this.prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid verification code. Please try again.');
    }

    const draft = record.payload as {
      name: string;
      centerName: string;
      orgName: string;
      phone: string | null;
      country?: string;
      state?: string | null;
      district?: string | null;
      address: string | null;
      passwordHash: string;
    };

    const existing = await this.prisma.centerAdmin.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A center admin with this email already exists.');
    }

    const baseSlug =
      draft.orgName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'center';
    const slug = `${baseSlug}-${randomBytes(3).toString('hex')}`;
    const token = randomBytes(32).toString('hex');
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.emailOtp.update({
        where: { id: record.id },
        data: { usedAt: now },
      });

      const org = await tx.organization.create({
        data: {
          slug,
          name: draft.orgName,
          contactEmail: email,
          ownerName: draft.name,
          ownerEmail: email,
          status: 'unpurchased',
            subscription: {
              create: {
                plan: MEMBERSHIP_PLANS.single.name,
                status: 'unpurchased',
                maxStations: MEMBERSHIP_PLANS.single.maxStations,
                features: MEMBERSHIP_PLANS.single.features,
                priceInr: MEMBERSHIP_PLANS.single.baseAmountInr,
                renewsAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
              },
            },
          ownerInvitation: {
            create: {
              email,
              status: 'accepted',
            },
          },
        },
      });

      const venue = await tx.venue.create({
        data: {
          orgId: org.id,
          name: draft.centerName,
          address: draft.address,
          country: draft.country || 'India',
          state: draft.state || null,
          district: draft.district || null,
          phone: draft.phone,
          email,
          timezone: 'Asia/Kolkata',
          status: 'active',
          billingRule: 'slab_30m',
          floorPlan: {
            width: 960,
            height: 580,
            gridSize: 20,
            elements: [
              {
                id: 'room-main',
                type: 'room',
                x: 20,
                y: 20,
                w: 920,
                h: 540,
                label: draft.centerName,
                color: '#171923',
              },
            ],
          },
        },
      });

      const admin = await tx.centerAdmin.create({
        data: {
          orgId: org.id,
          venueId: venue.id,
          name: draft.name,
          email,
          role: 'center_admin',
          passwordHash: draft.passwordHash,
          enabled: true,
        },
      });

      await tx.centerSession.create({
        data: {
          tokenHash: digest(token),
          adminId: admin.id,
          venueId: venue.id,
          expiresAt: new Date(now.getTime() + sessionSeconds * 1000),
        },
      });

      await tx.auditEvent.create({
        data: {
          actorEmail: email,
          actorRole: 'Center Admin',
          action: 'center_admin.register',
          entityType: 'Venue',
          entityId: venue.id,
          details: `OTP-verified and registered gaming center "${draft.centerName}" (${draft.orgName}) for ${email}.`,
          reason: 'Self-serve OTP-verified Center Admin registration',
        },
      });

      return { org, venue, admin };
    });

    return {
      token,
      maxAge: sessionSeconds,
      membershipActive: false,
      subscriptionStatus: 'unpurchased',
      admin: {
        id: created.admin.id,
        name: created.admin.name,
        email: created.admin.email,
        role: created.admin.role,
        venueId: created.venue.id,
        venueName: created.venue.name,
        orgId: created.org.id,
        orgName: created.org.name,
      },
    };
  }

  async register() {
    throw new BadRequestException(
      'Email OTP verification is required before completing registration.',
    );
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

    this.limitAttempts(email);

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: {
        venue: { select: { id: true, name: true } },
      },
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
        codeHash: digest(`${otp}:${email}`),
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
    const actual = Buffer.from(digest(`${otp}:${email}`), 'hex');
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
          codeHash: digest(`${resetToken}:${email}`),
          payload: draft,
          expiresAt,
        },
      }),
    ]);

    return {
      verified: true,
      resetToken,
      email,
      expiresInSeconds: 900,
    };
  }

  async resetPasswordWithToken(body: unknown) {
    const input = body as {
      email?: unknown;
      resetToken?: unknown;
      newPassword?: unknown;
    } | null;

    if (
      typeof input?.email !== 'string' ||
      typeof input?.resetToken !== 'string' ||
      typeof input?.newPassword !== 'string'
    ) {
      throw new BadRequestException('Email, reset token, and new password are required.');
    }

    const email = input.email.trim().toLowerCase();
    const resetToken = input.resetToken.trim();
    const newPassword = input.newPassword;

    if (!email || !/^[a-f0-9]{64}$/.test(resetToken)) {
      throw new BadRequestException('Invalid password reset session.');
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    const record = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_password_reset_token', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Your password reset session has expired. Please request a new OTP.',
      );
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(digest(`${resetToken}:${email}`), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      throw new BadRequestException('Invalid password reset session.');
    }

    const admin = await this.prisma.centerAdmin.findUnique({
      where: { email },
      include: { venue: { select: { id: true, name: true } } },
    });
    if (!admin || !admin.enabled) {
      throw new NotFoundException('Account not found or disabled.');
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: record.id },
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
          action: 'center_admin.password_reset',
          entityType: 'CenterAdmin',
          entityId: admin.id,
          details: `Completed OTP-verified password reset for ${email} (${admin.venue.name}).`,
          reason: 'Self-serve OTP-verified Center Admin password reset',
        },
      }),
    ]);

    return {
      reset: true,
      email,
    };
  }

  async logout(authorization?: string) {
    await this.prisma.centerSession.deleteMany({
      where: { tokenHash: sessionDigest(authorization) },
    });
  }

  private async verifyAuth(authorization?: string, requireMembership = true) {
    const tokenHash = sessionDigest(authorization);
    const session = await this.prisma.centerSession.findUnique({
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

    if (
      session.admin.role === 'center_admin' &&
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

    const subscriptionStatus =
      session.admin.venue?.organization?.subscription?.status ??
      session.admin.venue?.organization?.status ??
      'unpurchased';
    const membershipActive =
      subscriptionStatus !== 'unpurchased' &&
      session.admin.venue?.organization?.status !== 'unpurchased';

    if (requireMembership && !membershipActive) {
      throw new ForbiddenException(
        'MEMBERSHIP_REQUIRED: Complete your PlayLedger membership purchase to access the dashboard.',
      );
    }

    return session;
  }

  private getRazorpayCredentials() {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_SECRET_KEY?.trim();
    if (!keyId || !keySecret) {
      throw new BadRequestException(
        'Razorpay payment gateway is not configured (RAZORPAY_KEY_ID / RAZORPAY_SECRET_KEY).',
      );
    }
    return { keyId, keySecret };
  }

  async getPurchaseStatus(authorization?: string) {
    const session = await this.verifyAuth(authorization, false);
    const org = session.admin.venue.organization;
    const sub = org.subscription;
    const subscriptionStatus = sub?.status ?? org.status ?? 'unpurchased';
    const purchased =
      subscriptionStatus !== 'unpurchased' && org.status !== 'unpurchased';

    const plans = [MEMBERSHIP_PLANS.single, MEMBERSHIP_PLANS.owner];
    const activePlan =
      resolveMaxCenters(sub) > 1 ? MEMBERSHIP_PLANS.owner : MEMBERSHIP_PLANS.single;

    return {
      purchased,
      subscriptionStatus,
      organizationStatus: org.status,
      plan: sub?.plan || activePlan.name,
      maxCenters: resolveMaxCenters(sub),
      centerName: session.admin.venue.name,
      adminName: session.admin.name,
      adminEmail: session.admin.email,
      adminPhone: session.admin.venue.phone ?? null,
      baseAmountInr: activePlan.baseAmountInr,
      gstRatePercent: MEMBERSHIP_GST_PERCENT,
      baseAmountPaise: activePlan.baseAmountPaise,
      gstAmountPaise: activePlan.gstAmountPaise,
      totalAmountPaise: activePlan.totalAmountPaise,
      gstAmountDisplay: activePlan.gstAmountDisplay,
      totalAmountDisplay: activePlan.totalAmountDisplay,
      plans,
      supportEmail: process.env.APP_MAIL?.trim() || 'haberrystudio@gmail.com',
    };
  }

  async createPurchaseOrder(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization, false);
    const org = session.admin.venue.organization;
    const sub = org.subscription;
    const subscriptionStatus = sub?.status ?? org.status ?? 'unpurchased';

    if (subscriptionStatus !== 'unpurchased' && org.status !== 'unpurchased') {
      throw new BadRequestException('Membership is already active for this organization.');
    }

    const input = body as { planKey?: unknown } | null;
    const rawKey = typeof input?.planKey === 'string' ? input.planKey.trim().toLowerCase() : 'single';
    if (rawKey !== 'single' && rawKey !== 'owner') {
      throw new BadRequestException('Please select a valid membership plan (single or owner).');
    }
    const selectedPlan = MEMBERSHIP_PLANS[rawKey];

    const { keyId, keySecret } = this.getRazorpayCredentials();
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const receipt = `pl_${selectedPlan.key}_${session.admin.venueId.slice(0, 6)}_${Date.now().toString(36)}`.slice(
      0,
      40,
    );

    let rzpRes: Response;
    try {
      rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: selectedPlan.totalAmountPaise,
          currency: 'INR',
          receipt,
          notes: {
            orgId: session.admin.orgId,
            venueId: session.admin.venueId,
            centerName: session.admin.venue.name,
            adminEmail: session.admin.email,
            planKey: selectedPlan.key,
            plan: selectedPlan.name,
            maxVenues: String(selectedPlan.maxVenues),
            baseAmountInr: String(selectedPlan.baseAmountInr),
            gstPercent: String(MEMBERSHIP_GST_PERCENT),
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new BadRequestException(
        'Could not connect to Razorpay gateway right now. Please try again.',
      );
    }

    if (!rzpRes.ok) {
      const errBody = await rzpRes.json().catch(() => null);
      const description =
        errBody?.error?.description || 'Razorpay refused order creation. Check API keys.';
      throw new BadRequestException(description);
    }

    const order = (await rzpRes.json()) as {
      id: string;
      amount: number;
      currency: string;
    };

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await this.prisma.emailOtp.create({
      data: {
        email: session.admin.email,
        purpose: 'center_membership_order',
        codeHash: digest(order.id),
        payload: {
          orderId: order.id,
          orgId: session.admin.orgId,
          venueId: session.admin.venueId,
          adminId: session.admin.id,
          planKey: selectedPlan.key,
          planName: selectedPlan.name,
          maxVenues: selectedPlan.maxVenues,
          maxStations: selectedPlan.maxStations,
          baseAmountInr: selectedPlan.baseAmountInr,
          totalAmountDisplay: selectedPlan.totalAmountDisplay,
          amountPaise: selectedPlan.totalAmountPaise,
        },
        expiresAt,
      },
    });

    return {
      keyId,
      orderId: order.id,
      amountPaise: order.amount ?? selectedPlan.totalAmountPaise,
      currency: order.currency || 'INR',
      planKey: selectedPlan.key,
      planName: selectedPlan.name,
      maxCenters: selectedPlan.maxVenues,
      totalAmountDisplay: selectedPlan.totalAmountDisplay,
      centerName: session.admin.venue.name,
      adminName: session.admin.name,
      adminEmail: session.admin.email,
      adminPhone: session.admin.venue.phone ?? '',
    };
  }

  async verifyPurchasePayment(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization, false);
    const input = body as {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    } | null;

    if (
      typeof input?.razorpay_order_id !== 'string' ||
      typeof input?.razorpay_payment_id !== 'string' ||
      typeof input?.razorpay_signature !== 'string'
    ) {
      throw new BadRequestException('Incomplete Razorpay payment verification payload.');
    }

    const orderId = input.razorpay_order_id.trim();
    const paymentId = input.razorpay_payment_id.trim();
    const signature = input.razorpay_signature.trim();

    if (!orderId || !paymentId || !signature) {
      throw new BadRequestException('Invalid Razorpay payment details.');
    }

    const { keySecret } = this.getRazorpayCredentials();
    const expectedHex = createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    const validSignature =
      actualBuf.length === expectedBuf.length && timingSafeEqual(expectedBuf, actualBuf);

    if (!validSignature) {
      throw new BadRequestException(
        'Invalid Razorpay signature. Membership activation was rejected.',
      );
    }

    const orderRecord = await this.prisma.emailOtp.findFirst({
      where: {
        email: session.admin.email,
        purpose: 'center_membership_order',
        codeHash: digest(orderId),
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!orderRecord) {
      const sub = session.admin.venue.organization.subscription;
      if (sub && sub.status !== 'unpurchased') {
        return { purchased: true, status: sub.status, planName: sub.plan };
      }
      throw new BadRequestException('Matching Razorpay order record was not found or already used.');
    }

    const payload = orderRecord.payload as {
      orgId?: string;
      venueId?: string;
      planKey?: PlanKey;
    };
    if (payload.orgId !== session.admin.orgId) {
      throw new ForbiddenException('Order belongs to a different gaming center.');
    }

    const planKey: PlanKey = payload.planKey === 'owner' ? 'owner' : 'single';
    const purchasedPlan = MEMBERSHIP_PLANS[planKey];

    const now = new Date();
    const renewsAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: orderRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.organization.update({
        where: { id: session.admin.orgId },
        data: { status: 'active' },
      }),
      this.prisma.subscription.update({
        where: { orgId: session.admin.orgId },
        data: {
          plan: purchasedPlan.name,
          status: 'active',
          maxStations: purchasedPlan.maxStations,
          priceInr: purchasedPlan.baseAmountInr,
          renewsAt,
          features: [...purchasedPlan.features, 'Windows Counter', 'Offline Sync Outbox'],
        },
      }),
      this.prisma.auditEvent.create({
        data: {
          actorEmail: session.admin.email,
          actorRole: 'Center Admin',
          action: 'center_admin.membership_purchased',
          entityType: 'Organization',
          entityId: session.admin.orgId,
          details: `Verified Razorpay payment ${paymentId} (Order: ${orderId}) — ${purchasedPlan.name}: ₹${purchasedPlan.baseAmountInr.toLocaleString('en-IN')} + 18% GST (₹${purchasedPlan.totalAmountDisplay} total) for "${session.admin.venue.name}".`,
          reason: 'Self-serve Razorpay membership checkout completed',
        },
      }),
    ]);

    return {
      purchased: true,
      status: 'active',
      planKey: purchasedPlan.key,
      planName: purchasedPlan.name,
      maxCenters: purchasedPlan.maxVenues,
    };
  }

  async recordPurchaseFailure(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization, false);
    const input = body as {
      orderId?: unknown;
      paymentId?: unknown;
      code?: unknown;
      reason?: unknown;
      planName?: unknown;
    } | null;

    const orderId = typeof input?.orderId === 'string' ? input.orderId.trim().slice(0, 80) : '';
    const paymentId = typeof input?.paymentId === 'string' ? input.paymentId.trim().slice(0, 80) : '';
    const code = typeof input?.code === 'string' ? input.code.trim().slice(0, 80) : '';
    const reason =
      typeof input?.reason === 'string' && input.reason.trim()
        ? input.reason.trim().slice(0, 300)
        : 'Payment declined or interrupted';
    const planName =
      typeof input?.planName === 'string' && input.planName.trim()
        ? input.planName.trim().slice(0, 80)
        : 'Membership';

    await this.prisma.auditEvent.create({
      data: {
        actorEmail: session.admin.email,
        actorRole: 'Center Admin',
        action: 'center_admin.membership_payment_failed',
        entityType: 'Organization',
        entityId: session.admin.orgId,
        details: `Razorpay checkout failed for "${session.admin.venue.name}" (${planName}): ${reason}${code ? ` [${code}]` : ''}${orderId ? ` (Order: ${orderId})` : ''}${paymentId ? ` (Payment: ${paymentId})` : ''}.`,
        reason: 'Recorded failed payment attempt on onboarding checkout',
      },
    });

    return { recorded: true };
  }

  private assertSameCenter(recordVenueId: string | null | undefined, adminVenueId: string) {
    if (!recordVenueId || recordVenueId !== adminVenueId) {
      throw new ForbiddenException(
        'Access denied: record belongs to a different gaming center.',
      );
    }
  }

  // 1. DASHBOARD WORKSPACE LOAD (STRICTLY SCOPED TO ADMIN'S CENTER)
  async getDashboard(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const venueId = session.admin.venueId;

    const [venue, orgCenters, stations, activeSessions, recentSessions, billingSlips, openShift] =
      await Promise.all([
        this.prisma.venue.findUnique({
          where: { id: venueId },
          include: {
            organization: {
              select: {
                id: true,
                name: true,
                status: true,
                subscription: {
                  select: { plan: true, status: true, maxStations: true, features: true },
                },
              },
            },
          },
        }),
        this.prisma.venue.findMany({
          where: { orgId: session.admin.orgId },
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
          where: { venueId },
          orderBy: { name: 'asc' },
          include: {
            sessions: {
              where: { status: { in: ['active', 'paused'] } },
              orderBy: { startedAt: 'desc' },
              take: 1,
            },
          },
        }),
        this.prisma.session.findMany({
          where: { venueId, status: { in: ['active', 'paused'] } },
          orderBy: { startedAt: 'desc' },
          include: {
            station: { select: { id: true, name: true, stationType: true } },
          },
        }),
        this.prisma.session.findMany({
          where: { venueId },
          orderBy: { startedAt: 'desc' },
          take: 30,
          include: {
            station: { select: { id: true, name: true, stationType: true } },
            billingSlip: true,
          },
        }),
        this.prisma.billingSlip.findMany({
          where: { venueId },
          orderBy: { issuedAt: 'desc' },
          take: 40,
        }),
        this.prisma.shift.findFirst({
          where: { venueId, status: 'open' },
          orderBy: { openedAt: 'desc' },
        }),
      ]);

    if (!venue) throw new NotFoundException('Center not found');

    const readyStations = stations.filter((s) => s.status === 'ready').length;
    const occupiedStations = stations.filter((s) => s.status === 'occupied').length;
    const pausedStations = stations.filter((s) => s.status === 'paused').length;
    const maintenanceStations = stations.filter((s) => s.status === 'maintenance').length;
    const todayRevenueInr = billingSlips
      .filter((s) => s.paymentStatus === 'paid')
      .reduce((sum, s) => sum + s.totalInr, 0);
    const unpaidSlipsCount = billingSlips.filter((s) => s.paymentStatus !== 'paid').length;
    const maxCenters = resolveMaxCenters(venue.organization?.subscription);

    return {
      admin: {
        id: session.admin.id,
        name: session.admin.name,
        email: session.admin.email,
        role: session.admin.role,
        venueId: session.admin.venueId,
        orgId: session.admin.orgId,
      },
      center: venue,
      centers: orgCenters,
      maxCenters,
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
    };
  }

  async getCenters(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const maxCenters = resolveMaxCenters(session.admin.venue.organization.subscription);
    const centers = await this.prisma.venue.findMany({
      where: { orgId: session.admin.orgId },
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
      activeVenueId: session.admin.venueId,
      maxCenters,
      centers,
    };
  }

  private assertOwner(session: { admin: { role: string } }) {
    if (session.admin.role !== 'center_admin') {
      throw new ForbiddenException('Only the Arena Owner can access this workspace.');
    }
  }

  async createCenter(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);
    const maxCenters = resolveMaxCenters(session.admin.venue.organization.subscription);
    const existingCount = await this.prisma.venue.count({
      where: { orgId: session.admin.orgId },
    });

    if (existingCount >= maxCenters) {
      throw new ForbiddenException(
        maxCenters === 1
          ? 'Your Single Game Center membership supports 1 center.'
          : `Your Arena Owner Pass limit of ${maxCenters} game centers has been reached.`,
      );
    }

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
        : session.admin.venue.country || 'India';
    const state =
      typeof input?.state === 'string' ? input.state.trim() || null : session.admin.venue.state;
    const district =
      typeof input?.district === 'string'
        ? input.district.trim() || null
        : session.admin.venue.district;
    const phone =
      typeof input?.phone === 'string' ? input.phone.trim() || null : session.admin.venue.phone;
    const email =
      typeof input?.email === 'string' && input.email.trim()
        ? input.email.trim().toLowerCase()
        : session.admin.email;
    const explicitAddr =
      typeof input?.address === 'string' ? input.address.trim() || null : null;
    const address =
      explicitAddr || [district, state, country].filter(Boolean).join(', ') || null;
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
      const created = await tx.venue.create({
        data: {
          orgId: session.admin.orgId,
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
          status: 'active',
          openShift: true,
          stationCount: 0,
        },
      });

      await tx.shift.create({
        data: {
          venueId: created.id,
          cashierName: session.admin.name,
          status: 'open',
          startingCash: 0,
          currentCash: 0,
          totalUpi: 0,
          totalCard: 0,
        },
      });

      if (switchTo) {
        await tx.centerSession.update({
          where: { tokenHash: session.tokenHash },
          data: { venueId: created.id },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorEmail: session.admin.email,
          actorRole: 'Center Admin',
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

  async switchActiveCenter(venueId: string, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);
    const target = await this.prisma.venue.findUnique({
      where: { id: venueId },
      select: { id: true, name: true, orgId: true },
    });

    if (!target || target.orgId !== session.admin.orgId) {
      throw new ForbiddenException('Access denied: center belongs to a different organization.');
    }

    await this.prisma.centerSession.update({
      where: { tokenHash: session.tokenHash },
      data: { venueId: target.id },
    });

    return {
      switched: true,
      activeVenueId: target.id,
      centerName: target.name,
    };
  }

  async getOwnerOverview(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);

    const org = session.admin.venue.organization;
    const sub = org.subscription;
    const maxCenters = resolveMaxCenters(sub);

    const [venues, staffMembers, activeSessions, paidSlips] = await Promise.all([
      this.prisma.venue.findMany({
        where: { orgId: session.admin.orgId },
        orderBy: { createdAt: 'asc' },
        include: {
          _count: {
            select: { stations: true, centerAdmins: true },
          },
        },
      }),
      this.prisma.centerAdmin.findMany({
        where: { orgId: session.admin.orgId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          enabled: true,
          venueId: true,
          createdAt: true,
          venue: { select: { name: true } },
        },
      }),
      this.prisma.session.groupBy({
        by: ['venueId'],
        where: {
          venue: { orgId: session.admin.orgId },
          status: { in: ['active', 'paused'] },
        },
        _count: { _all: true },
      }),
      this.prisma.billingSlip.groupBy({
        by: ['venueId'],
        where: {
          venue: { orgId: session.admin.orgId },
          paymentStatus: 'paid',
        },
        _sum: { totalInr: true },
      }),
    ]);

    const activeByVenue = new Map(activeSessions.map((a) => [a.venueId, a._count._all]));
    const revByVenue = new Map(paidSlips.map((r) => [r.venueId, r._sum.totalInr ?? 0]));

    return {
      admin: {
        id: session.admin.id,
        name: session.admin.name,
        email: session.admin.email,
        role: session.admin.role,
        activeVenueId: session.admin.venueId,
      },
      organization: {
        id: org.id,
        name: org.name,
        status: org.status,
      },
      plan: sub?.plan || 'Arena Owner Pass',
      maxCenters,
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
        enabled: s.enabled,
        venueId: s.venueId,
        venueName: s.venue.name,
        createdAt: s.createdAt,
      })),
    };
  }

  async getStaff(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);
    const list = await this.prisma.centerAdmin.findMany({
      where: { orgId: session.admin.orgId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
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

  async createStaff(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);

    const input = body as {
      venueId?: unknown;
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
    } | null;

    const venueId = typeof input?.venueId === 'string' ? input.venueId.trim() : '';
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const role = input?.role === 'manager' ? 'manager' : 'staff';

    if (!venueId) {
      throw new BadRequestException('Please assign this staff member to a game center.');
    }
    if (!name || name.length > 100) {
      throw new BadRequestException('Please enter a valid staff name.');
    }
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid login ID (email address).');
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    const venue = await this.prisma.venue.findFirst({
      where: { id: venueId, orgId: session.admin.orgId },
      select: { id: true, name: true },
    });
    if (!venue) {
      throw new ForbiddenException('Selected game center does not belong to your organization.');
    }

    const existing = await this.prisma.centerAdmin.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A login account with this email already exists.');
    }

    const passwordHash = await hashPassword(password);
    const created = await this.prisma.centerAdmin.create({
      data: {
        orgId: session.admin.orgId,
        venueId: venue.id,
        name,
        email,
        role,
        passwordHash,
        enabled: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        venueId: true,
        createdAt: true,
      },
    });

    await this.prisma.auditEvent.create({
      data: {
        actorEmail: session.admin.email,
        actorRole: 'Center Admin',
        action: 'center.staff_created',
        entityType: 'CenterAdmin',
        entityId: created.id,
        details: `Created ${role} account "${name}" (${email}) for "${venue.name}".`,
        reason: 'Owner created branch staff login credentials',
      },
    });

    return {
      ...created,
      venueName: venue.name,
    };
  }

  async updateStaff(staffId: string, body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    this.assertOwner(session);

    const target = await this.prisma.centerAdmin.findUnique({
      where: { id: staffId },
      include: { venue: { select: { name: true } } },
    });
    if (!target || target.orgId !== session.admin.orgId) {
      throw new NotFoundException('Staff account not found in your organization.');
    }
    if (target.id === session.admin.id && (body as any)?.enabled === false) {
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
    if (target.role !== 'center_admin' && (input?.role === 'staff' || input?.role === 'manager')) {
      data.role = input.role;
    }
    if (typeof input?.venueId === 'string' && input.venueId.trim()) {
      const nextVenue = await this.prisma.venue.findFirst({
        where: { id: input.venueId.trim(), orgId: session.admin.orgId },
        select: { id: true },
      });
      if (!nextVenue) {
        throw new ForbiddenException('Target center does not belong to your organization.');
      }
      data.venueId = nextVenue.id;
    }
    if (typeof input?.password === 'string' && input.password.length > 0) {
      if (input.password.length < 8 || input.password.length > 128) {
        throw new BadRequestException('New password must be 8-128 characters.');
      }
      data.passwordHash = await hashPassword(input.password);
    }

    const updated = await this.prisma.centerAdmin.update({
      where: { id: staffId },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        enabled: true,
        venueId: true,
        createdAt: true,
        venue: { select: { name: true } },
      },
    });

    if (data.enabled === false || data.passwordHash || data.venueId) {
      await this.prisma.centerSession.deleteMany({ where: { adminId: staffId } });
    }

    await this.prisma.auditEvent.create({
      data: {
        actorEmail: session.admin.email,
        actorRole: 'Center Admin',
        action: 'center.staff_updated',
        entityType: 'CenterAdmin',
        entityId: staffId,
        details: `Updated staff "${updated.name}" (${updated.email}) — enabled: ${updated.enabled}, role: ${updated.role}, branch: "${updated.venue.name}".`,
        reason: 'Owner updated staff permissions or credentials',
      },
    });

    return {
      ...updated,
      venueName: updated.venue.name,
    };
  }

  // 2. CENTER SETTINGS
  async getSettings(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const venue = await this.prisma.venue.findUnique({
      where: { id: session.admin.venueId },
      include: {
        organization: {
          select: { name: true, status: true, subscription: true },
        },
      },
    });
    if (!venue) throw new NotFoundException('Center not found');
    return venue;
  }

  async updateSettings(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const venueId = session.admin.venueId;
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

    await this.prisma.auditEvent.create({
      data: {
        actorEmail: session.admin.email,
        actorRole: 'Center Admin',
        action: 'center.settings_update',
        entityType: 'Venue',
        entityId: venueId,
        details: `Updated center settings for "${updated.name}" (billing: ${updated.billingRule}, tax: ${updated.taxRatePercent}%).`,
        reason: 'Center settings updated by center admin',
      },
    });

    return updated;
  }

  // 3. CUSTOM STATIONS & PRICING
  async getStations(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    return this.prisma.station.findMany({
      where: { venueId: session.admin.venueId },
      orderBy: { name: 'asc' },
      include: {
        sessions: {
          where: { status: { in: ['active', 'paused'] } },
          take: 1,
        },
      },
    });
  }

  async createStation(body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const venueId = session.admin.venueId;
    const input = body as {
      name?: string;
      stationType?: string;
      hourlyRateInr?: number;
      halfHourRateInr?: number;
      specs?: string;
    };

    const name = input.name?.trim();
    const stationType = input.stationType?.trim();
    const hourlyRateInr = Number(input.hourlyRateInr);
    const halfHourRateInr = Number(input.halfHourRateInr);

    if (!name || !stationType) {
      throw new BadRequestException('Station name and type (e.g. PS5, PS4, Billiards, Carrom) are required.');
    }
    if (!Number.isFinite(hourlyRateInr) || hourlyRateInr < 0 || !Number.isFinite(halfHourRateInr) || halfHourRateInr < 0) {
      throw new BadRequestException('Valid non-negative hourly and 30-minute INR prices are required.');
    }

    const station = await this.prisma.station.create({
      data: {
        venueId,
        name,
        stationType,
        hourlyRateInr: Math.round(hourlyRateInr),
        halfHourRateInr: Math.round(halfHourRateInr),
        specs: input.specs?.trim() || null,
        status: 'ready',
      },
    });

    const count = await this.prisma.station.count({ where: { venueId } });
    await this.prisma.venue.update({ where: { id: venueId }, data: { stationCount: count } });

    return station;
  }

  async updateStation(id: string, body: unknown, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const station = await this.prisma.station.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('Station not found');
    this.assertSameCenter(station.venueId, session.admin.venueId);

    const input = body as {
      name?: string;
      stationType?: string;
      hourlyRateInr?: number;
      halfHourRateInr?: number;
      specs?: string;
      status?: string;
    };

    const data: Record<string, unknown> = {};
    if (input.name?.trim()) data.name = input.name.trim();
    if (input.stationType?.trim()) data.stationType = input.stationType.trim();
    if (input.hourlyRateInr !== undefined) {
      const hr = Number(input.hourlyRateInr);
      if (!Number.isFinite(hr) || hr < 0) throw new BadRequestException('Invalid hourly price');
      data.hourlyRateInr = Math.round(hr);
    }
    if (input.halfHourRateInr !== undefined) {
      const half = Number(input.halfHourRateInr);
      if (!Number.isFinite(half) || half < 0) throw new BadRequestException('Invalid 30-min price');
      data.halfHourRateInr = Math.round(half);
    }
    if (input.specs !== undefined) data.specs = input.specs?.trim() || null;
    if (input.status && ['ready', 'maintenance'].includes(input.status)) {
      if (['occupied', 'paused'].includes(station.status)) {
        throw new ConflictException('Cannot change status while a session is running on this station.');
      }
      data.status = input.status;
    }

    return this.prisma.station.update({ where: { id }, data });
  }

  async deleteStation(id: string, authorization?: string) {
    const session = await this.verifyAuth(authorization);
    const station = await this.prisma.station.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('Station not found');
    this.assertSameCenter(station.venueId, session.admin.venueId);

    if (['occupied', 'paused'].includes(station.status)) {
      throw new ConflictException('Stop the active session before removing this station.');
    }

    await this.prisma.station.delete({ where: { id } });
    const count = await this.prisma.station.count({ where: { venueId: session.admin.venueId } });
    await this.prisma.venue.update({
      where: { id: session.admin.venueId },
      data: { stationCount: count },
    });

    return { deleted: true, id };
  }

  // 4. SESSION LIFECYCLE: START, PAUSE, RESUME, STOP + BILLING SLIP
  async getSessions(authorization?: string) {
    const session = await this.verifyAuth(authorization);
    return this.prisma.session.findMany({
      where: { venueId: session.admin.venueId },
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: {
        station: { select: { id: true, name: true, stationType: true } },
        billingSlip: true,
      },
    });
  }

  async getSessionDetail(id: string, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const gameSession = await this.prisma.session.findUnique({
      where: { id },
      include: {
        station: true,
        billingSlip: true,
      },
    });
    if (!gameSession) throw new NotFoundException('Session not found');
    this.assertSameCenter(gameSession.venueId ?? gameSession.station.venueId, auth.admin.venueId);
    return gameSession;
  }

  async startSession(body: unknown, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const venue = auth.admin.venue;

    if (
      venue.status === 'suspended' ||
      venue.organization.status === 'suspended' ||
      venue.organization.subscription?.status === 'suspended'
    ) {
      throw new ForbiddenException(
        'Center or organization subscription is suspended. New sessions are blocked.',
      );
    }

    const input = body as {
      stationId?: string;
      customerName?: string;
      customerPhone?: string;
      durationMinutes?: number;
    };

    if (!input.stationId) {
      throw new BadRequestException('stationId is required.');
    }
    const customerName = input.customerName?.trim() || 'Walk-in Player';

    const station = await this.prisma.station.findUnique({
      where: { id: input.stationId },
    });
    if (!station) throw new NotFoundException('Station not found');
    this.assertSameCenter(station.venueId, auth.admin.venueId);

    if (station.status !== 'ready') {
      throw new ConflictException(
        `Station "${station.name}" is currently ${station.status} and cannot start a new session.`,
      );
    }

    const activeExisting = await this.prisma.session.findFirst({
      where: { stationId: station.id, status: { in: ['active', 'paused'] } },
    });
    if (activeExisting) {
      throw new ConflictException('Station already has an active or paused session.');
    }

    const plannedMins =
      typeof input.durationMinutes === 'number' && input.durationMinutes > 0
        ? Math.round(input.durationMinutes)
        : 60;

    const [createdSession] = await this.prisma.$transaction([
      this.prisma.session.create({
        data: {
          venueId: auth.admin.venueId,
          stationId: station.id,
          customerName,
          customerPhone: input.customerPhone?.trim() || null,
          startedAt: new Date(),
          durationMinutes: plannedMins,
          hourlyRateInr: station.hourlyRateInr,
          halfHourRateInr: station.halfHourRateInr,
          rateAmount: station.hourlyRateInr,
          status: 'active',
          pauseLogs: [],
        },
        include: { station: true },
      }),
      this.prisma.station.update({
        where: { id: station.id },
        data: { status: 'occupied' },
      }),
    ]);

    return createdSession;
  }

  async pauseSession(id: string, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const gameSession = await this.prisma.session.findUnique({
      where: { id },
      include: { station: true },
    });
    if (!gameSession) throw new NotFoundException('Session not found');
    this.assertSameCenter(gameSession.venueId ?? gameSession.station.venueId, auth.admin.venueId);

    if (gameSession.status !== 'active') {
      throw new ConflictException('Only an active running session can be paused.');
    }

    const now = new Date();
    const existingLogs = Array.isArray(gameSession.pauseLogs)
      ? (gameSession.pauseLogs as unknown as PauseLogEntry[])
      : [];
    const nextLogs: PauseLogEntry[] = [
      ...existingLogs,
      { pausedAt: now.toISOString() },
    ];

    const [updated] = await this.prisma.$transaction([
      this.prisma.session.update({
        where: { id },
        data: {
          status: 'paused',
          pausedAt: now,
          pauseLogs: nextLogs as unknown as object,
        },
        include: { station: true },
      }),
      this.prisma.station.update({
        where: { id: gameSession.stationId },
        data: { status: 'paused' },
      }),
    ]);

    return updated;
  }

  async resumeSession(id: string, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const gameSession = await this.prisma.session.findUnique({
      where: { id },
      include: { station: true },
    });
    if (!gameSession) throw new NotFoundException('Session not found');
    this.assertSameCenter(gameSession.venueId ?? gameSession.station.venueId, auth.admin.venueId);

    if (gameSession.status !== 'paused' || !gameSession.pausedAt) {
      throw new ConflictException('Only a paused session can be resumed.');
    }

    const now = new Date();
    const pausedElapsed = Math.max(
      0,
      Math.floor((now.getTime() - gameSession.pausedAt.getTime()) / 1000),
    );
    const existingLogs = Array.isArray(gameSession.pauseLogs)
      ? ([...(gameSession.pauseLogs as unknown as PauseLogEntry[])])
      : [];
    if (existingLogs.length > 0) {
      const last = existingLogs[existingLogs.length - 1];
      if (!last.resumedAt) {
        last.resumedAt = now.toISOString();
        last.durationSeconds = pausedElapsed;
      }
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.session.update({
        where: { id },
        data: {
          status: 'active',
          pausedAt: null,
          totalPausedSeconds: gameSession.totalPausedSeconds + pausedElapsed,
          pauseLogs: existingLogs as unknown as object,
        },
        include: { station: true },
      }),
      this.prisma.station.update({
        where: { id: gameSession.stationId },
        data: { status: 'occupied' },
      }),
    ]);

    return updated;
  }

  async stopSession(id: string, body: unknown, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const gameSession = await this.prisma.session.findUnique({
      where: { id },
      include: { station: true, billingSlip: true },
    });
    if (!gameSession) throw new NotFoundException('Session not found');
    this.assertSameCenter(gameSession.venueId ?? gameSession.station.venueId, auth.admin.venueId);

    if (gameSession.status === 'completed') {
      throw new ConflictException('Session has already been stopped.');
    }

    const input = (body || {}) as {
      paymentMethod?: string;
      markPaid?: boolean;
    };

    const now = new Date();
    const venue = auth.admin.venue;

    const billing = calculateSessionBilling({
      startedAt: gameSession.startedAt,
      endedAt: now,
      totalPausedSeconds: gameSession.totalPausedSeconds,
      pausedAt: gameSession.pausedAt,
      hourlyRateInr: gameSession.hourlyRateInr,
      halfHourRateInr: gameSession.halfHourRateInr,
      billingRule: venue.billingRule,
      taxRatePercent: venue.taxRatePercent,
    });

    // Close open pause interval in logs if stopped while paused
    const logs = Array.isArray(gameSession.pauseLogs)
      ? [...(gameSession.pauseLogs as unknown as PauseLogEntry[])]
      : [];
    if (gameSession.pausedAt && logs.length > 0) {
      const last = logs[logs.length - 1];
      if (!last.resumedAt) {
        last.resumedAt = now.toISOString();
        last.durationSeconds = Math.max(
          0,
          Math.floor((now.getTime() - gameSession.pausedAt.getTime()) / 1000),
        );
      }
    }

    const validPaymentMethod =
      input.paymentMethod && ['cash', 'upi', 'card'].includes(input.paymentMethod)
        ? input.paymentMethod
        : 'pending';
    const isPaid = Boolean(input.markPaid) && validPaymentMethod !== 'pending';
    const slipNumber = `HB-${Date.now().toString().slice(-6)}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedSession = await tx.session.update({
        where: { id },
        data: {
          status: 'completed',
          endedAt: now,
          pausedAt: null,
          totalPausedSeconds: billing.pausedSeconds,
          activeSeconds: billing.activeSeconds,
          durationMinutes: Math.max(1, Math.round(billing.activeSeconds / 60)),
          billedAmountInr: billing.totalInr,
          pauseLogs: logs as unknown as object,
        },
      });

      await tx.station.update({
        where: { id: gameSession.stationId },
        data: { status: 'ready' },
      });

      const slip = await tx.billingSlip.create({
        data: {
          slipNumber,
          venueId: auth.admin.venueId,
          sessionId: id,
          stationName: gameSession.station.name,
          stationType: gameSession.station.stationType,
          customerName: gameSession.customerName,
          startedAt: gameSession.startedAt,
          endedAt: now,
          wallSeconds: billing.wallSeconds,
          pausedSeconds: billing.pausedSeconds,
          activeSeconds: billing.activeSeconds,
          hourlyRateInr: gameSession.hourlyRateInr,
          halfHourRateInr: gameSession.halfHourRateInr,
          billingRule: venue.billingRule,
          subtotalInr: billing.subtotalInr,
          taxInr: billing.taxInr,
          totalInr: billing.totalInr,
          paymentMethod: validPaymentMethod,
          paymentStatus: isPaid ? 'paid' : 'unpaid',
          issuedBy: auth.admin.email,
          issuedAt: now,
          paidAt: isPaid ? now : null,
        },
      });

      if (isPaid) {
        await this.creditOpenShift(tx, auth.admin.venueId, validPaymentMethod, billing.totalInr);
      }

      await tx.venue.update({
        where: { id: auth.admin.venueId },
        data: { lastSyncAt: now },
      });

      return { session: updatedSession, billingSlip: slip, billingBreakdown: billing };
    });

    return result;
  }

  private async creditOpenShift(
    tx: any,
    venueId: string,
    paymentMethod: string,
    amountInr: number,
  ) {
    const openShift = await tx.shift.findFirst({
      where: { venueId, status: 'open' },
      orderBy: { openedAt: 'desc' },
    });
    if (!openShift) return;

    if (paymentMethod === 'cash') {
      await tx.shift.update({
        where: { id: openShift.id },
        data: { currentCash: { increment: amountInr } },
      });
    } else if (paymentMethod === 'upi') {
      await tx.shift.update({
        where: { id: openShift.id },
        data: { totalUpi: { increment: amountInr } },
      });
    } else if (paymentMethod === 'card') {
      await tx.shift.update({
        where: { id: openShift.id },
        data: { totalCard: { increment: amountInr } },
      });
    }
  }

  // 5. BILLING SLIPS
  async getSlips(authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    return this.prisma.billingSlip.findMany({
      where: { venueId: auth.admin.venueId },
      orderBy: { issuedAt: 'desc' },
      take: 100,
    });
  }

  async getSlip(id: string, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const slip = await this.prisma.billingSlip.findUnique({
      where: { id },
      include: {
        venue: { select: { name: true, address: true, phone: true, email: true } },
        session: { select: { pauseLogs: true } },
      },
    });
    if (!slip) throw new NotFoundException('Billing slip not found');
    this.assertSameCenter(slip.venueId, auth.admin.venueId);
    return slip;
  }

  async settleSlip(id: string, body: unknown, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const slip = await this.prisma.billingSlip.findUnique({ where: { id } });
    if (!slip) throw new NotFoundException('Billing slip not found');
    this.assertSameCenter(slip.venueId, auth.admin.venueId);

    if (slip.paymentStatus === 'paid') {
      return slip;
    }

    const input = (body || {}) as { paymentMethod?: string };
    const method =
      input.paymentMethod && ['cash', 'upi', 'card'].includes(input.paymentMethod)
        ? input.paymentMethod
        : 'upi';

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.billingSlip.update({
        where: { id },
        data: {
          paymentMethod: method,
          paymentStatus: 'paid',
          paidAt: now,
        },
      });
      await this.creditOpenShift(tx, auth.admin.venueId, method, slip.totalInr);
      return updated;
    });
  }

  // 6. 2D FLOOR PLAN EDITOR
  async getFloorPlan(authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const [venue, stations] = await Promise.all([
      this.prisma.venue.findUnique({
        where: { id: auth.admin.venueId },
        select: { id: true, name: true, floorPlan: true },
      }),
      this.prisma.station.findMany({
        where: { venueId: auth.admin.venueId },
        orderBy: { name: 'asc' },
        include: {
          sessions: {
            where: { status: { in: ['active', 'paused'] } },
            take: 1,
          },
        },
      }),
    ]);
    if (!venue) throw new NotFoundException('Center not found');
    return {
      venueId: venue.id,
      venueName: venue.name,
      floorPlan: venue.floorPlan ?? {
        width: 960,
        height: 580,
        gridSize: 20,
        elements: [],
      },
      stations,
    };
  }

  async saveFloorPlan(body: unknown, authorization?: string) {
    const auth = await this.verifyAuth(authorization);
    const venueId = auth.admin.venueId;
    const input = body as {
      floorPlan?: {
        width?: number;
        height?: number;
        gridSize?: number;
        elements?: unknown[];
      };
      stationPlacements?: Array<{
        stationId: string;
        floorX: number | null;
        floorY: number | null;
        floorW?: number;
        floorH?: number;
        floorRotation?: number;
        isPlacedOnFloor: boolean;
      }>;
    };

    if (!input.floorPlan || !Array.isArray(input.floorPlan.elements)) {
      throw new BadRequestException('Invalid floorPlan payload.');
    }

    const placements = Array.isArray(input.stationPlacements)
      ? input.stationPlacements
      : [];

    // Verify all referenced stations belong strictly to this center!
    if (placements.length > 0) {
      const stationIds = placements.map((p) => p.stationId);
      const ownedStations = await this.prisma.station.findMany({
        where: { id: { in: stationIds } },
        select: { id: true, venueId: true },
      });
      for (const st of ownedStations) {
        this.assertSameCenter(st.venueId, venueId);
      }
      if (ownedStations.length !== new Set(stationIds).size) {
        throw new ForbiddenException('One or more stations do not belong to your center.');
      }
    }

    const cleanFloorPlan = {
      width: Number(input.floorPlan.width) || 960,
      height: Number(input.floorPlan.height) || 580,
      gridSize: Number(input.floorPlan.gridSize) || 20,
      elements: input.floorPlan.elements,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.venue.update({
        where: { id: venueId },
        data: { floorPlan: cleanFloorPlan as unknown as object },
      });

      for (const p of placements) {
        await tx.station.update({
          where: { id: p.stationId },
          data: {
            floorX: p.floorX,
            floorY: p.floorY,
            floorW: p.floorW ?? 110,
            floorH: p.floorH ?? 76,
            floorRotation: p.floorRotation ?? 0,
            isPlacedOnFloor: Boolean(p.isPlacedOnFloor),
          },
        });
      }
    });

    return this.getFloorPlan(authorization);
  }
}
