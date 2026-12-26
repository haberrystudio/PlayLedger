import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { challengeHash } from '../../common/crypto/challenge';
import { createHash, createHmac } from 'node:crypto';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { BusinessesService } from '../businesses/businesses.service';
import { CentersService } from '../centers/centers.service';
import { TeamService } from '../team/team.service';
import { UsersService } from '../users/users.service';
import { OnboardingService } from './onboarding.service';

describe('Onboarding, Auth, Membership & RBAC regressions', () => {
  it('requests OTP via mailer, rejects invalid OTP, and provisions center on valid OTP', async () => {
    let storedOtpRow: any = null;
    let sentOtp = '';
    const mockTx = {
      emailOtp: {
        update: jest.fn(async ({ data }) => {
          storedOtpRow = { ...storedOtpRow, ...data };
          return storedOtpRow;
        }),
      },
      organization: {
        create: jest.fn(async ({ data }) => ({ id: 'org-1', name: data.name })),
      },
      venue: {
        create: jest.fn(async ({ data }) => ({ id: 'venue-1', name: data.name })),
      },
      centerAdmin: {
        create: jest.fn(async ({ data }) => ({
          id: 'ca-1',
          name: data.name,
          email: data.email,
          role: data.role,
        })),
      },
      centerSession: { create: jest.fn(async () => ({})) },
      auditEvent: { create: jest.fn(async () => ({})) },
    };

    const mockPrisma: any = {
      loginFactor:{findUnique:jest.fn(async()=>null)}, loginEvent:{create:jest.fn()},
      authThrottle: { createMany:jest.fn(async()=>({count:1})), upsert: jest.fn(async () => ({ hits: 1 })), deleteMany: jest.fn() },
      centerAdmin: { findUnique: jest.fn(async () => null) },
      emailOtp: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async ({ data }) => {
          storedOtpRow = { id: 'otp-1', attempts: 0, usedAt: null, ...data };
          return storedOtpRow;
        }),
        findFirst: jest.fn(async () => storedOtpRow),
        update: jest.fn(async ({ data }) => {
          if (data.attempts?.increment) storedOtpRow.attempts += data.attempts.increment;
          return storedOtpRow;
        }),
        delete: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (fn) => Array.isArray(fn) ? Promise.all(fn) : fn(mockTx)),
    };

    const mockMailer: any = {
      notify:jest.fn(),
      sendRegistrationOtp: jest.fn(async (params) => {
        sentOtp = params.otp;
      }),
    };

    const users = new UsersService(mockPrisma);
    const access = new AccessService(mockPrisma);
    const audit = new AuditService(mockPrisma);
    const onboarding = new OnboardingService(mockPrisma, mockMailer, users, access, audit);

    await expect(onboarding.checkRegistrationEmailAvailability('invalid-email')).resolves.toEqual({
      valid: false,
      registered: false,
    });
    await expect(onboarding.checkRegistrationEmailAvailability('rohan@playarena.in')).resolves.toEqual({
      valid: true,
      registered: false,
    });

    const reqRes = await onboarding.requestRegistrationOtp({
      centerName: 'PlayArena BLR',
      name: 'Rohan',
      email: 'rohan@playarena.in',
      countryCode: '+91',
      phone: '9845011223',
      country: 'India',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      password: 'Mango-club-lantern-47',
    });

    expect(reqRes.otpSent).toBe(true);
    expect(sentOtp).toMatch(/^\d{6}$/);
    expect(storedOtpRow.codeHash).toBe(
      challengeHash('center_register', 'rohan@playarena.in', sentOtp),
    );

    await expect(
      onboarding.verifyRegistrationOtp({ email: 'rohan@playarena.in', otp: '000000', challengeId: reqRes.challengeId }),
    ).rejects.toThrow(BadRequestException);
    expect(storedOtpRow.attempts).toBe(1);

    const resent = await onboarding.resendRegistrationOtp({ email: 'rohan@playarena.in' });
    await expect(onboarding.verifyRegistrationOtp({
      email: 'rohan@playarena.in', otp: sentOtp, challengeId: 'other-browser',
    })).rejects.toThrow(BadRequestException);
    const verified = await onboarding.verifyRegistrationOtp({
      challengeId: resent.challengeId,
      email: 'rohan@playarena.in',
      otp: sentOtp,
    });

    expect(verified.token).toHaveLength(64);
    expect(verified.membershipActive).toBe(false);
    expect(verified.subscriptionStatus).toBe('unpurchased');
    expect(verified.admin.venueName).toBe('PlayArena BLR');
    expect(mockTx.organization.create.mock.calls[0][0].data.subscription.create.status).toBe(
      'unpurchased',
    );
  });

  it('blocks unpurchased admins from dashboard and activates membership after Razorpay verification', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
    process.env.RAZORPAY_SECRET_KEY = 'rzp_test_secret';

    const orderId = 'order_Test123456';
    const paymentId = 'pay_Test987654';
    const validSig = createHmac('sha256', 'rzp_test_secret')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    let orgStatus = 'unpurchased';
    let subStatus = 'unpurchased';
    let subPlan = 'Single Game Center';
    let usedAt: Date | null = null;

    const mockPrisma: any = {
      loginFactor:{findUnique:jest.fn(async()=>null)}, loginEvent:{create:jest.fn()},
      authThrottle: { createMany:jest.fn(async()=>({count:1})), upsert: jest.fn(async () => ({ hits: 1 })), deleteMany: jest.fn() },
      centerSession: {
        findUnique: jest.fn(async () => ({
          tokenHash: 'hash',
          venueId: 'venue-1',
          admin: {
            id: 'ca-1',
            name: 'Rohan',
            email: 'rohan@playarena.in',
            role: 'center_admin',
            canonicalRole: 'OWNER',
            orgId: 'org-1',
            venueId: 'venue-1',
            venue: {
              id: 'venue-1',
              name: 'PlayArena BLR',
              phone: '+91 9845011223',
              organization: {
                id: 'org-1',
                status: orgStatus,
                ownerEmail: 'rohan@playarena.in',
                subscription: { status: subStatus, plan: subPlan, maxCenters: 1 },
              },
            },
          },
        })),
      },
      emailOtp: {
        findFirst: jest.fn(async () =>
          usedAt
            ? null
            : {
                id: 'ord-row-1',
                email: 'rohan@playarena.in',
                purpose: 'center_membership_order',
                codeHash: createHash('sha256').update(orderId).digest('hex'),
                payload: { orgId: 'org-1', venueId: 'venue-1', planKey: 'owner' },
                usedAt,
              },
        ),
        update: jest.fn(async ({ data }) => {
          usedAt = data.usedAt;
          return {};
        }),
      },
      organization: {
        update: jest.fn(async ({ data }) => {
          orgStatus = data.status;
          return {};
        }),
      },
      subscription: {
        update: jest.fn(async ({ data }) => {
          subStatus = data.status;
          if (data.plan) subPlan = data.plan;
          return {};
        }),
      },
      auditEvent: { create: jest.fn(async () => ({})) },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
    };

    const access = new AccessService(mockPrisma);
    const audit = new AuditService(mockPrisma);
    const users = new UsersService(mockPrisma);
    const onboarding = new OnboardingService(mockPrisma, {} as any, users, access, audit);
    const centers = new CentersService(mockPrisma, access, audit);
    const bearer = `Bearer ${'a'.repeat(64)}`;

    await expect(
      access.resolveCenterPrincipal(bearer, true).then((p) => centers.getDashboard(p)),
    ).rejects.toThrow(ForbiddenException);

    const status = await onboarding.getPurchaseStatus(bearer);
    expect(status.purchased).toBe(false);
    expect(status.plans).toHaveLength(2);
    expect(status.plans[0]).toMatchObject({
      key: 'single',
      name: 'Single Game Center',
      baseAmountInr: 5999,
      totalAmountPaise: 707882,
      maxVenues: 1,
    });
    expect(status.plans[1]).toMatchObject({
      key: 'owner',
      name: 'Arena Owner Pass',
      baseAmountInr: 11999,
      totalAmountPaise: 1415882,
      maxVenues: 4,
    });

    const failedRec = await onboarding.recordPurchaseFailure(
      { orderId, paymentId: 'pay_fail', code: 'BAD_REQUEST', reason: 'Declined', planName: 'Owner' },
      bearer,
    );
    expect(failedRec).toEqual({ recorded: true });
    expect(orgStatus).toBe('unpurchased');

    await expect(
      onboarding.verifyPurchasePayment(
        {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: '00'.repeat(32),
        },
        bearer,
      ),
    ).rejects.toThrow(BadRequestException);

    const verified = await onboarding.verifyPurchasePayment(
      { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: validSig },
      bearer,
    );
    expect(verified).toMatchObject({
      purchased: true,
      status: 'active',
      planKey: 'owner',
      maxCenters: 4,
    });
    expect(subPlan).toBe('Arena Owner Pass');
  });

  it('allows owner to create staff logins and blocks staff from owner endpoints', async () => {
    const createdStaffRows: any[] = [];
    const mockPrisma: any = {
      loginFactor:{findUnique:jest.fn(async()=>null)}, loginEvent:{create:jest.fn()},
      authThrottle: { createMany:jest.fn(async()=>({count:1})), upsert: jest.fn(async () => ({ hits: 1 })), deleteMany: jest.fn() },
      centerSession: {
        findUnique: jest.fn(async ({ where }) => {
          const isStaffToken =
            where.tokenHash === createHash('sha256').update('b'.repeat(64)).digest('hex');
          return {
            tokenHash: where.tokenHash,
            venueId: 'venue-1',
            admin: {
              id: isStaffToken ? 'staff-1' : 'owner-1',
              name: isStaffToken ? 'Rahul' : 'Rohan',
              email: isStaffToken ? 'rahul@playarena.in' : 'rohan@playarena.in',
              role: isStaffToken ? 'staff' : 'center_admin',
              canonicalRole: isStaffToken ? 'STAFF' : 'OWNER',
              orgId: 'org-1',
              venueId: 'venue-1',
              venue: {
                id: 'venue-1',
                name: 'PlayArena BLR',
                organization: {
                  id: 'org-1',
                  status: 'active',
                  ownerEmail: 'rohan@playarena.in',
                  subscription: { status: 'active', plan: 'Arena Owner Pass', maxCenters: 4 },
                },
              },
            },
          };
        }),
        deleteMany: jest.fn(async () => ({ count: 1 })),
      },
      venue: {
        findFirst: jest.fn(async ({ where }) =>
          where.orgId === 'org-1' ? { id: where.id, name: 'PlayArena BLR' } : null,
        ),
      },
      centerAdmin: {
        findUnique: jest.fn(async ({ where }) =>
          where.id === 'staff-1'
            ? {
                id: 'staff-1',
                name: 'Rahul',
                email: 'rahul@playarena.in',
                role: 'staff',
                canonicalRole: 'STAFF',
                orgId: 'org-1',
                venueId: 'venue-1',
                enabled: true,
                venue: { name: 'PlayArena BLR' },
              }
            : null,
        ),
        create: jest.fn(async ({ data }) => {
          const row = { id: 'staff-1', createdAt: new Date(), ...data };
          createdStaffRows.push(row);
          return row;
        }),
        update: jest.fn(async ({ data }) => ({
          id: 'staff-1',
          name: 'Rahul',
          email: 'rahul@playarena.in',
          role: 'staff',
          canonicalRole: 'STAFF',
          enabled: data.enabled ?? true,
          venueId: 'venue-1',
          createdAt: new Date(),
          venue: { name: 'PlayArena BLR' },
        })),
      },
      auditEvent: { create: jest.fn(async () => ({})) },
    };

    const access = new AccessService(mockPrisma);
    const audit = new AuditService(mockPrisma);
    const businesses = new BusinessesService(mockPrisma, access);
    const team = new TeamService(mockPrisma, access, audit);

    const ownerPrincipal = await access.resolveCenterPrincipal(`Bearer ${'a'.repeat(64)}`);
    const staffPrincipal = await access.resolveCenterPrincipal(`Bearer ${'b'.repeat(64)}`);

    await expect(businesses.getOwnerOverview(staffPrincipal)).rejects.toThrow(ForbiddenException);
    await expect(
      businesses.createCenter({ name: 'Rogue Branch' }, staffPrincipal),
    ).rejects.toThrow(ForbiddenException);

    const staff = await team.createStaff(
      {
        venueId: 'venue-1',
        name: 'Rahul',
        email: 'rahul@playarena.in',
        password: 'StaffPassword@123',
        role: 'staff',
      },
      ownerPrincipal,
    );
    expect(staff.email).toBe('rahul@playarena.in');
    expect(staff.role).toBe('staff');
    expect(createdStaffRows).toHaveLength(1);

    const suspended = await team.updateStaff('staff-1', { enabled: false }, ownerPrincipal);
    expect(suspended.enabled).toBe(false);
    expect(mockPrisma.centerSession.deleteMany).toHaveBeenCalled();
  });

  it('sends reset OTP, verifies OTP, and resets password cleanly via AuthService', async () => {
    const rows: any[] = [];
    let sentResetOtp = '';
    const updatedPasswords: string[] = [];

    const mockPrisma: any = {
      loginFactor:{findUnique:jest.fn(async()=>null)}, loginEvent:{create:jest.fn()},
      authThrottle: { createMany:jest.fn(async()=>({count:1})), upsert: jest.fn(async () => ({ hits: 1 })), deleteMany: jest.fn() },
      centerAdmin: {
        findUnique: jest.fn(async ({ where }) =>
          where.email === 'rohan@playarena.in'
            ? {
                id: 'ca-1',
                name: 'Rohan',
                email: 'rohan@playarena.in',
                orgId: 'org-1',
                venueId: 'venue-1',
                enabled: true,
                venue: { id: 'venue-1', name: 'PlayArena BLR' },
              }
            : null,
        ),
        update: jest.fn(async ({ data }) => {
          updatedPasswords.push(data.passwordHash);
          return {};
        }),
      },
      centerSession: { deleteMany: jest.fn(async () => ({ count: 1 })) },
      auditEvent: { create: jest.fn(async () => ({})) },
      emailOtp: {
        create: jest.fn(async ({ data }) => {
          const row = { id: `row-${rows.length + 1}`, attempts: 0, usedAt: null, ...data };
          rows.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }) => {
          const matching = rows.filter(
            (r) => r.email === where.email && r.purpose === where.purpose && r.usedAt === null,
          );
          return matching[matching.length - 1] ?? null;
        }),
        update: jest.fn(async ({ where, data }) => {
          const target = rows.find((r) => r.id === where.id);
          if (target) {
            if (data.attempts?.increment) target.attempts += data.attempts.increment;
            if (data.usedAt) target.usedAt = data.usedAt;
          }
          return target;
        }),
        deleteMany: jest.fn(async ({ where }) => {
          for (const r of rows) {
            if (
              r.email === where.email &&
              r.purpose === where.purpose &&
              r.usedAt === null &&
              (!where.id?.not || r.id !== where.id.not)
            ) {
              r.usedAt = new Date();
            }
          }
          return { count: 1 };
        }),
        delete: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
    };

    const mockMailer: any = {
      notify:jest.fn(),
      sendPasswordResetOtp: jest.fn(async (params) => {
        sentResetOtp = params.otp;
      }),
    };

    const users = new UsersService(mockPrisma);
    const auth = new AuthService(mockPrisma, users, mockMailer);

    await expect(
      auth.requestPasswordResetOtp({ email: 'unknown@playarena.in' }),
    ).resolves.toEqual({ otpSent: true, email: "unknown@playarena.in", expiresInSeconds: 300 });
    expect(mockMailer.sendPasswordResetOtp).not.toHaveBeenCalled();

    const reqRes = await auth.requestPasswordResetOtp({ email: 'rohan@playarena.in' });
    expect(reqRes.otpSent).toBe(true);
    expect(sentResetOtp).toMatch(/^\d{6}$/);

    await expect(
      auth.verifyPasswordResetOtp({ email: 'rohan@playarena.in', otp: '000000' }),
    ).rejects.toThrow(BadRequestException);

    const verifyRes = await auth.verifyPasswordResetOtp({
      email: 'rohan@playarena.in',
      otp: sentResetOtp,
    });
    expect(verifyRes.verified).toBe(true);
    await expect(auth.verifyPasswordResetOtp({
      email: 'rohan@playarena.in', otp: sentResetOtp,
    })).rejects.toThrow(BadRequestException);
    await expect(auth.resetPasswordWithToken({
      email: 'rohan@playarena.in', resetToken: verifyRes.resetToken,
      newPassword: 'short', confirmPassword: 'short',
    })).rejects.toThrow(BadRequestException);
    expect(updatedPasswords).toHaveLength(0);

    const resetRes = await auth.resetPasswordWithToken({
      email: 'rohan@playarena.in',
      resetToken: verifyRes.resetToken,
      newPassword: 'NewPassword@123',
      confirmPassword: 'NewPassword@123',
    });
    expect(resetRes.reset).toBe(true);
    await expect(auth.resetPasswordWithToken({
      email: 'rohan@playarena.in', resetToken: verifyRes.resetToken,
      newPassword: 'NewPassword@123', confirmPassword: 'NewPassword@123',
    })).rejects.toThrow(BadRequestException);
    expect(mockPrisma.emailOtp.update).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ usedAt: null, attempts: { lt: 5 }, expiresAt: { gt: expect.any(Date) } }),
    }));
    expect(updatedPasswords.length).toBe(1);
    expect(mockPrisma.centerSession.deleteMany).toHaveBeenCalled();
  });

  it('authenticates existing users and registers new users via Google OAuth', async () => {
    process.env.GOOGLE_CLIENT_ID = 'web-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_DESKTOP_CLIENT_ID = 'desktop-client-id.apps.googleusercontent.com';

    const otpRows: any[] = [];
    let existingAdmin: any = null;
    const mockTx = {
      emailOtp: {
        update: jest.fn(async ({ where, data }) => {
          const row = otpRows.find((r) => r.id === where.id);
          if (row) Object.assign(row, data);
          return row;
        }),
      },
      organization: {
        create: jest.fn(async ({ data }) => ({ id: 'org-g1', name: data.name })),
      },
      venue: {
        create: jest.fn(async ({ data }) => ({ id: 'venue-g1', name: data.name })),
      },
      centerAdmin: {
        create: jest.fn(async ({ data }) => ({
          id: 'ca-g1',
          name: data.name,
          email: data.email,
          role: data.role,
        })),
      },
      centerSession: { create: jest.fn(async () => ({})) },
      auditEvent: { create: jest.fn(async () => ({})) },
    };

    const mockPrisma: any = {
      loginFactor:{findUnique:jest.fn(async()=>null)}, loginEvent:{create:jest.fn()},
      authThrottle: { createMany:jest.fn(async()=>({count:1})), upsert: jest.fn(async () => ({ hits: 1 })), deleteMany: jest.fn() },
      centerAdmin: {
        findUnique: jest.fn(async ({ where }) =>
          existingAdmin && where.email === existingAdmin.email ? existingAdmin : null,
        ),
      },
      centerSession: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async () => ({})),
      },
      emailOtp: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async ({ data }) => {
          const row = { id: `g-${otpRows.length + 1}`, attempts: 0, usedAt: null, ...data };
          otpRows.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }) => {
          return (
            otpRows.find(
              (r) =>
                r.codeHash === where.codeHash &&
                r.purpose === where.purpose &&
                r.usedAt === null,
            ) ?? null
          );
        }),
      },
      $transaction: jest.fn(async (arg: any) =>
        typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
      ),
    };

    const mockMailer: any = {notify:jest.fn()};
    const users = new UsersService(mockPrisma);
    const access = new AccessService(mockPrisma);
    const audit = new AuditService(mockPrisma);
    const auth = new AuthService(mockPrisma, users, mockMailer);
    const onboarding = new OnboardingService(mockPrisma, mockMailer, users, access, audit);

    const verifySpy = jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockImplementation((async () => ({
        getPayload: () => ({
          email: 'NewOwner@gmail.com',
          email_verified: true,
          name: 'New Owner',
          nonce: createHash('sha256').update('a'.repeat(64)).digest('hex'),
          sub: 'google-sub-123',
        }),
      })) as any);

    try {
      const firstResult = await auth.googleAuth({ idToken: 'fake-id-token',proof:'a'.repeat(64) });
      expect(firstResult.status).toBe('needs_registration');
      if (firstResult.status !== 'needs_registration') throw new Error('Expected registration step');
      expect(firstResult.profile).toEqual({
        email: 'newowner@gmail.com',
        name: 'New Owner',
      });

      const completed = await onboarding.completeGoogleRegistration({
        onboardingToken: firstResult.onboardingToken,
        centerName: 'Pixel Lounge',
        name: 'New Owner',
        countryCode: '+91',
        phone: '9876543210',
        country: 'India',
        state: 'Karnataka',
        district: 'Bengaluru Urban',
      });
      expect(completed.token).toHaveLength(64);
      expect(completed.admin.email).toBe('newowner@gmail.com');
      expect(completed.admin.venueName).toBe('Pixel Lounge');

      existingAdmin = {
        id: 'ca-g1',
        name: 'New Owner',
        email: 'newowner@gmail.com',
        role: 'center_admin',
        canonicalRole: 'OWNER',
        venueId: 'venue-g1',
        orgId: 'org-g1',
        enabled: true,
        venue: { id: 'venue-g1', name: 'Pixel Lounge', status: 'active' },
        organization: {
          id: 'org-g1',
          name: 'Pixel Lounge',
          status: 'active',
          ownerEmail: 'newowner@gmail.com',
          subscription: { status: 'active', plan: 'Single Center', maxCenters: 1, features: [] },
        },
      };

      await expect(auth.googleAuth({ idToken: 'fake-id-token',proof:'a'.repeat(64) })).rejects.toThrow('not linked');
      existingAdmin.googleSub = 'google-sub-123';
      const loginResult = await auth.googleAuth({ idToken: 'fake-id-token',proof:'a'.repeat(64) });
      expect(loginResult.status).toBe('authenticated');
      if (loginResult.status !== 'authenticated') throw new Error('Expected authenticated session');
      expect(loginResult.token).toHaveLength(64);
      expect(loginResult.membershipActive).toBe(true);

      await expect(
        auth.googleAuth({
          code: 'abc',
          redirectUri: 'https://evil.example.com/callback',
          codeVerifier: 'x'.repeat(43),
        }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      verifySpy.mockRestore();
    }
  });
});
