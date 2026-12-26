import {
  cooldown,
  activeChallenge,
  challengeFailure,
  challengeHash,
  recordSecurityEvent,
  throttle,
} from '../../common/crypto/challenge';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { createHmac, randomBytes, randomUUID, randomInt, timingSafeEqual } from 'node:crypto';
import { hashPassword, newPasswordHash } from '../../common/crypto/password';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, digestToken, resolveMaxCentersEntitlement } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import {
  MEMBERSHIP_GST_PERCENT,
  MEMBERSHIP_PLANS,
  type MembershipPlanKey,
} from '../subscriptions/subscriptions.service';
import { UsersService } from '../users/users.service';
import { MailerService } from './mailer.service';

const SESSION_SECONDS = 12 * 60 * 60;

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly users: UsersService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async checkRegistrationEmailAvailability(rawEmail?: string) {
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    if (!email || email.length > 254 || /[,;<>:]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { valid: false, registered: false };
    }
    return { valid: true, registered: false };
  }

  private parseCenterDetails(input: {
    name?: unknown;
    centerName?: unknown;
    organizationName?: unknown;
    countryCode?: unknown;
    phone?: unknown;
    country?: unknown;
    state?: unknown;
    district?: unknown;
    address?: unknown;
  }) {
    if (typeof input.name !== 'string' || typeof input.centerName !== 'string') {
      throw new BadRequestException('Name and center name are required.');
    }

    const name = input.name.trim();
    const centerName = input.centerName.trim();
    const orgName =
      typeof input.organizationName === 'string' && input.organizationName.trim()
        ? input.organizationName.trim()
        : centerName;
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
      explicitAddress || [district, state, country].filter(Boolean).join(', ') || null;

    if (!name || name.length > 100) {
      throw new BadRequestException('Please enter a valid full name.');
    }
    if (!centerName || centerName.length > 120) {
      throw new BadRequestException('Please enter a valid gaming center name.');
    }
    if (!country || !state || !district) {
      throw new BadRequestException('Country, state, and district are required.');
    }

    return { name, centerName, orgName, phone, country, state, district, address };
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

    const email = input.email.trim().toLowerCase();
    const password = input.password;
    const { name, centerName, orgName, phone, country, state, district, address } =
      this.parseCenterDetails(input);

    if (!email || email.length > 254 || /[,;<>:]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be 8-128 characters.');
    }

    await throttle(this.prisma, 'register', email, 3, 900);
    await cooldown(this.prisma, 'register',email);

    const passwordHash = await newPasswordHash(password);
    const exists = await this.users.emailExistsInCenterAccounts(email);
    if (exists) {
      return { otpSent: true, email, expiresInSeconds: 300, challengeId: randomUUID() };
    }

    const otp = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const [, otpRow] = await this.prisma.$transaction([
      this.prisma.emailOtp.deleteMany({ where: { email, purpose: "center_register", usedAt: null } }),
      this.prisma.emailOtp.create({
        data: {
          email,
          purpose: 'center_register',
          codeHash: challengeHash("center_register", email, otp),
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
      }),
    ]).catch(challengeFailure);

    // Keep SMTP latency out of the public account lookup response.
    await this.mailer.sendRegistrationOtp({
      challengeId:otpRow.id,
      to: email,
      otp,
      centerName,
      adminName: name,
    }).catch(() =>
      this.prisma.emailOtp.deleteMany({ where: { id: otpRow.id } }).catch(() => undefined),
    );

    return {
      challengeId: otpRow.id,
      otpSent: true,
      email,
      expiresInSeconds: 300,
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
    if (!email || email.length > 254 || /[,;<>:]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    if (typeof input.password === 'string') return this.requestRegistrationOtp(body);
    await throttle(this.prisma, 'register', email, 3, 900);
    await cooldown(this.prisma, 'register',email);
    const latest = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_register', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest || latest.expiresAt <= new Date()) return { otpSent: true, email, expiresInSeconds: 300, challengeId: randomUUID() };
    const exists = await this.users.emailExistsInCenterAccounts(email);
    if (exists) {
      return { otpSent: true, email, expiresInSeconds: 300, challengeId: randomUUID() };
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
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const [, otpRow] = await this.prisma.$transaction([
      this.prisma.emailOtp.deleteMany({ where: { email, purpose: "center_register", usedAt: null } }),
      this.prisma.emailOtp.create({
        data: {
          email,
          purpose: 'center_register',
          codeHash: challengeHash("center_register", email, otp),
          payload: draft,
          expiresAt,
        },
      }),
    ]).catch(challengeFailure);

    // Keep SMTP latency out of the public account lookup response.
    await this.mailer.sendRegistrationOtp({
      challengeId:otpRow.id,
      to: email,
      otp,
      centerName: draft.centerName,
      adminName: draft.name,
    }).catch(() =>
      this.prisma.emailOtp.deleteMany({ where: { id: otpRow.id } }).catch(() => undefined),
    );

    return {
      challengeId: otpRow.id,
      otpSent: true,
      email,
      expiresInSeconds: 300,
    };
  }

  private async provisionCenterAccount(params: {
    otpRecordId: string;
    googleSub?: string;
    hasPassword: boolean;
    email: string;
    name: string;
    centerName: string;
    orgName: string;
    phone: string | null;
    country?: string;
    state?: string | null;
    district?: string | null;
    address: string | null;
    passwordHash: string;
    auditDetails: string;
    auditReason: string;
  }) {
    const baseSlug =
      params.orgName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'center';
    const slug = `${baseSlug}-${randomBytes(3).toString('hex')}`;
    const token = randomBytes(32).toString('hex');
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.emailOtp.update({
        where: activeChallenge(params.otpRecordId),
        data: { usedAt: now },
      });

      const org = await tx.organization.create({
        data: {
          slug,
          name: params.orgName,
          contactEmail: params.email,
          ownerName: params.name,
          ownerEmail: params.email,
          status: 'unpurchased',
          ownershipStatus: 'verified',
          subscription: {
            create: {
              plan: MEMBERSHIP_PLANS.single.name,
              status: 'unpurchased',
              maxCenters: MEMBERSHIP_PLANS.single.maxVenues,
              maxStations: MEMBERSHIP_PLANS.single.maxStations,
              features: MEMBERSHIP_PLANS.single.features,
              priceInr: MEMBERSHIP_PLANS.single.baseAmountInr,
              renewsAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
            },
          },
          ownerInvitation: {
            create: {
              email: params.email,
              status: 'accepted',
            },
          },
        },
      });

      const venue = await tx.venue.create({
        data: {
          orgId: org.id,
          name: params.centerName,
          address: params.address,
          country: params.country || 'India',
          state: params.state || null,
          district: params.district || null,
          phone: params.phone,
          email: params.email,
          timezone: 'Asia/Kolkata',
          status: 'active',
          billingRule: 'slab_30m',
          // List price at all hours until the owner turns on busy-hour prices.
          peakMultiplierPct: 100,
          weekendMultiplierPct: 100,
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
                label: params.centerName,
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
          name: params.name,
          email: params.email,
          role: 'center_admin',
          canonicalRole: 'OWNER',
          passwordHash: params.passwordHash,
          hasPassword: params.hasPassword,
          googleSub: params.googleSub,
          enabled: true,
        },
      });

      await tx.centerSession.create({
        data: {
          tokenHash: digestToken(token),
          adminId: admin.id,
          venueId: venue.id,
          stepUpAt: now,
          expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000),
        },
      });

      await tx.auditEvent.create({
        data: {
          actorEmail: params.email,
          actorRole: 'OWNER',
          orgId: org.id,
          venueId: venue.id,
          action: 'center_admin.register',
          entityType: 'Venue',
          entityId: venue.id,
          details: params.auditDetails,
          reason: params.auditReason,
        },
      });

      return { org, venue, admin };
    }).catch(challengeFailure);

    await recordSecurityEvent(this.prisma, {
      subject: 'center:' + created.admin.id,
      action: params.googleSub ? 'Google account registered' : 'Account registered',
      outcome: 'success',
      tenantId: created.org.id,
      venueId: created.venue.id,
    });
    if (typeof this.mailer?.sendWelcomeEmail === 'function') {
      void this.mailer.sendWelcomeEmail({
        to: params.email,
        adminName: created.admin.name,
        centerName: created.venue.name,
      });
    }

    return {
      token,
      maxAge: SESSION_SECONDS,
      membershipActive: false,
      subscriptionStatus: 'unpurchased',
      admin: {
        id: created.admin.id,
        name: created.admin.name,
        email: created.admin.email,
        role: created.admin.role,
        canonicalRole: 'OWNER',
        venueId: created.venue.id,
        venueName: created.venue.name,
        orgId: created.org.id,
        orgName: created.org.name,
      },
    };
  }

  async verifyRegistrationOtp(body: unknown) {
    const input = body as { email?: unknown; otp?: unknown; challengeId?: unknown } | null;
    if (typeof input?.email !== 'string' || typeof input.otp !== 'string') {
      throw new BadRequestException('Email and 6-digit OTP are required.');
    }

    const email = input.email.trim().toLowerCase();
    const otp = input.otp.trim();
    if (!email || email.length > 254 || /[,;<>:]/.test(email) || !/^\d{6}$/.test(otp)) {
      throw new BadRequestException('Enter a valid 6-digit OTP code.');
    }

    await throttle(this.prisma, "verify-center_register", email, 10);
    const record = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: 'center_register', usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.id !== input.challengeId || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    if (record.attempts >= 5) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(challengeHash("center_register", email, otp), 'hex');
    const match = expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!match) {
      await this.prisma.emailOtp.update({
        where: activeChallenge(record.id),
        data: { attempts: { increment: 1 } },
      }).catch(challengeFailure);
      throw new BadRequestException('Invalid or expired verification code.');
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

    const exists = await this.users.emailExistsInCenterAccounts(email);
    if (exists) {
      throw new ConflictException('Please sign in or recover your account.');
    }

    return this.provisionCenterAccount({
      otpRecordId: record.id,
      hasPassword: true,
      email,
      name: draft.name,
      centerName: draft.centerName,
      orgName: draft.orgName,
      phone: draft.phone,
      country: draft.country,
      state: draft.state,
      district: draft.district,
      address: draft.address,
      passwordHash: draft.passwordHash,
      auditDetails: `OTP-verified and registered gaming center "${draft.centerName}" (${draft.orgName}) for ${email}.`,
      auditReason: 'Self-serve OTP-verified Center Admin registration',
    });
  }

  async completeGoogleRegistration(body: unknown) {
    const input = body as {
      onboardingToken?: unknown;
      name?: unknown;
      centerName?: unknown;
      organizationName?: unknown;
      countryCode?: unknown;
      phone?: unknown;
      country?: unknown;
      state?: unknown;
      district?: unknown;
      address?: unknown;
    } | null;

    if (typeof input?.onboardingToken !== 'string' || !/^[a-f0-9]{64}$/.test(input.onboardingToken.trim())) {
      throw new BadRequestException('Your Google registration session is invalid or expired.');
    }

    const onboardingToken = input.onboardingToken.trim();
    const record = await this.prisma.emailOtp.findFirst({
      where: {
        codeHash: digestToken(onboardingToken),
        purpose: 'center_google_register',
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Your Google sign-up session expired. Please continue with Google again.');
    }

    const draft = record.payload as { email?: string; name?: string; googleSub?: string };
    if (!draft.googleSub) throw new BadRequestException('Restart Google registration.');
    const email = (draft.email || record.email).trim().toLowerCase();
    await throttle(this.prisma, 'google-register', email, 10);

    const details = this.parseCenterDetails({
      ...input,
      name: typeof input.name === 'string' && input.name.trim() ? input.name : draft.name,
    });

    const exists = await this.users.emailExistsInCenterAccounts(email);
    if (exists) {
      throw new ConflictException('A center admin with this email already exists. Please log in instead.');
    }

    const passwordHash = await hashPassword(randomBytes(32).toString('hex'));

    return this.provisionCenterAccount({
      otpRecordId: record.id,
      hasPassword: false,
      email,
      googleSub: draft.googleSub,
      name: details.name,
      centerName: details.centerName,
      orgName: details.orgName,
      phone: details.phone,
      country: details.country,
      state: details.state,
      district: details.district,
      address: details.address,
      passwordHash,
      auditDetails: `Google-verified and registered gaming center "${details.centerName}" (${details.orgName}) for ${email}.`,
      auditReason: 'Self-serve Google-verified Center Admin registration',
    });
  }

  async register() {
    throw new BadRequestException(
      'Email OTP verification is required before completing registration.',
    );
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
    const principal = await this.access.resolveCenterPrincipal(authorization, false);
    const org = principal.venue.organization;
    const sub = org.subscription;
    const subscriptionStatus = sub?.status ?? org.status ?? 'unpurchased';
    const purchased =
      subscriptionStatus !== 'unpurchased' && org.status !== 'unpurchased';

    const plans = [MEMBERSHIP_PLANS.single, MEMBERSHIP_PLANS.owner];
    const activePlan =
      resolveMaxCentersEntitlement(sub) > 1
        ? MEMBERSHIP_PLANS.owner
        : MEMBERSHIP_PLANS.single;

    return {
      purchased,
      subscriptionStatus,
      organizationStatus: org.status,
      plan: sub?.plan || activePlan.name,
      maxCenters: resolveMaxCentersEntitlement(sub),
      centerName: principal.venue.name,
      adminName: principal.name,
      adminEmail: principal.email,
      adminPhone: principal.venue.phone ?? null,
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
    const principal = await this.access.resolveCenterPrincipal(authorization, false);
    const org = principal.venue.organization;
    const sub = org.subscription;
    const subscriptionStatus = sub?.status ?? org.status ?? 'unpurchased';

    if (subscriptionStatus !== 'unpurchased' && org.status !== 'unpurchased') {
      throw new BadRequestException('Membership is already active for this organization.');
    }

    const input = body as { planKey?: unknown } | null;
    const rawKey =
      typeof input?.planKey === 'string' ? input.planKey.trim().toLowerCase() : 'single';
    if (rawKey !== 'single' && rawKey !== 'owner') {
      throw new BadRequestException(
        'Please select a valid membership plan (single or owner).',
      );
    }
    const selectedPlan = MEMBERSHIP_PLANS[rawKey];

    const { keyId, keySecret } = this.getRazorpayCredentials();
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const receipt = `pl_${selectedPlan.key}_${principal.venueId.slice(0, 6)}_${Date.now().toString(36)}`.slice(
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
            orgId: principal.orgId,
            venueId: principal.venueId,
            centerName: principal.venue.name,
            adminEmail: principal.email,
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
        errBody?.error?.description ||
        'Razorpay refused order creation. Check API keys.';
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
        email: principal.email,
        purpose: 'center_membership_order',
        codeHash: digestToken(order.id),
        payload: {
          orderId: order.id,
          orgId: principal.orgId,
          venueId: principal.venueId,
          adminId: principal.adminId,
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
      centerName: principal.venue.name,
      adminName: principal.name,
      adminEmail: principal.email,
      adminPhone: principal.venue.phone ?? '',
    };
  }

  async verifyPurchasePayment(body: unknown, authorization?: string) {
    const principal = await this.access.resolveCenterPrincipal(authorization, false);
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
      throw new BadRequestException(
        'Incomplete Razorpay payment verification payload.',
      );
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
      actualBuf.length === expectedBuf.length &&
      timingSafeEqual(expectedBuf, actualBuf);

    if (!validSignature) {
      throw new BadRequestException(
        'Invalid Razorpay signature. Membership activation was rejected.',
      );
    }

    const orderRecord = await this.prisma.emailOtp.findFirst({
      where: {
        email: principal.email,
        purpose: 'center_membership_order',
        codeHash: digestToken(orderId),
        usedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!orderRecord) {
      const sub = principal.venue.organization.subscription;
      if (sub && sub.status !== 'unpurchased') {
        return { purchased: true, status: sub.status, planName: sub.plan };
      }
      throw new BadRequestException(
        'Matching Razorpay order record was not found or already used.',
      );
    }

    const payload = orderRecord.payload as {
      orgId?: string;
      venueId?: string;
      planKey?: MembershipPlanKey;
    };
    if (payload.orgId !== principal.orgId) {
      throw new ForbiddenException('Order belongs to a different gaming center.');
    }

    const planKey: MembershipPlanKey = payload.planKey === 'owner' ? 'owner' : 'single';
    const purchasedPlan = MEMBERSHIP_PLANS[planKey];

    const now = new Date();
    const renewsAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: orderRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.organization.update({
        where: { id: principal.orgId },
        data: { status: 'active' },
      }),
      this.prisma.subscription.update({
        where: { orgId: principal.orgId },
        data: {
          plan: purchasedPlan.name,
          status: 'active',
          maxCenters: purchasedPlan.maxVenues,
          maxStations: purchasedPlan.maxStations,
          priceInr: purchasedPlan.baseAmountInr,
          renewsAt,
          features: [...purchasedPlan.features, 'Windows Counter', 'Offline Sync Outbox'],
        },
      }),
      this.prisma.auditEvent.create({
        data: {
          actorEmail: principal.email,
          actorRole: principal.canonicalRole,
          orgId: principal.orgId,
          venueId: principal.venueId,
          action: 'center_admin.membership_purchased',
          entityType: 'Organization',
          entityId: principal.orgId,
          details: `Verified Razorpay payment ${paymentId} (Order: ${orderId}) — ${purchasedPlan.name}: ₹${purchasedPlan.baseAmountInr.toLocaleString('en-IN')} + 18% GST (₹${purchasedPlan.totalAmountDisplay} total) for "${principal.venue.name}".`,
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
    const principal = await this.access.resolveCenterPrincipal(authorization, false);
    const input = body as {
      orderId?: unknown;
      paymentId?: unknown;
      code?: unknown;
      reason?: unknown;
      planName?: unknown;
    } | null;

    const orderId =
      typeof input?.orderId === 'string' ? input.orderId.trim().slice(0, 80) : '';
    const paymentId =
      typeof input?.paymentId === 'string' ? input.paymentId.trim().slice(0, 80) : '';
    const code = typeof input?.code === 'string' ? input.code.trim().slice(0, 80) : '';
    const reason =
      typeof input?.reason === 'string' && input.reason.trim()
        ? input.reason.trim().slice(0, 300)
        : 'Payment declined or interrupted';
    const planName =
      typeof input?.planName === 'string' && input.planName.trim()
        ? input.planName.trim().slice(0, 80)
        : 'Membership';

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId: principal.venueId,
      action: 'center_admin.membership_payment_failed',
      entityType: 'Organization',
      entityId: principal.orgId,
      details: `Razorpay checkout failed for "${principal.venue.name}" (${planName}): ${reason}${code ? ` [${code}]` : ''}${orderId ? ` (Order: ${orderId})` : ''}${paymentId ? ` (Payment: ${paymentId})` : ''}.`,
      reason: 'Recorded failed payment attempt on onboarding checkout',
    });

    return { recorded: true };
  }
}
