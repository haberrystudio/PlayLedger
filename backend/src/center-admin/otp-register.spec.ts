import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import { CenterAdminService } from './center-admin.service';

describe('CenterAdminService OTP registration', () => {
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
      centerSession: {
        create: jest.fn(async () => ({})),
      },
      auditEvent: {
        create: jest.fn(async () => ({})),
      },
    };

    const mockPrisma: any = {
      centerAdmin: {
        findUnique: jest.fn(async () => null),
      },
      emailOtp: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async ({ data }) => {
          storedOtpRow = { id: 'otp-1', attempts: 0, usedAt: null, ...data };
          return storedOtpRow;
        }),
        findFirst: jest.fn(async () => storedOtpRow),
        update: jest.fn(async ({ data }) => {
          if (data.attempts?.increment) {
            storedOtpRow.attempts += data.attempts.increment;
          }
          return storedOtpRow;
        }),
        delete: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (fn) => fn(mockTx)),
    };

    const mockMailer: any = {
      sendRegistrationOtp: jest.fn(async (params) => {
        sentOtp = params.otp;
      }),
    };

    const service = new CenterAdminService(mockPrisma, mockMailer);

    await expect(service.checkRegistrationEmailAvailability('invalid-email')).resolves.toEqual({
      valid: false,
      registered: false,
    });
    await expect(service.checkRegistrationEmailAvailability('rohan@playarena.in')).resolves.toEqual({
      valid: true,
      registered: false,
    });

    const reqRes = await service.requestRegistrationOtp({
      centerName: 'PlayArena BLR',
      name: 'Rohan',
      email: 'rohan@playarena.in',
      countryCode: '+91',
      phone: '9845011223',
      country: 'India',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      password: 'Password@123',
    });

    expect(reqRes.otpSent).toBe(true);
    expect(sentOtp).toMatch(/^\d{6}$/);
    expect(storedOtpRow.payload.phone).toBe('+91 9845011223');
    expect(storedOtpRow.payload.country).toBe('India');
    expect(storedOtpRow.payload.state).toBe('Karnataka');
    expect(storedOtpRow.payload.district).toBe('Bengaluru Urban');
    expect(storedOtpRow.codeHash).toBe(
      createHash('sha256').update(`${sentOtp}:rohan@playarena.in`).digest('hex'),
    );

    // Wrong OTP should fail and increment attempts
    await expect(
      service.verifyRegistrationOtp({ email: 'rohan@playarena.in', otp: '000000' }),
    ).rejects.toThrow(BadRequestException);
    expect(storedOtpRow.attempts).toBe(1);

    // Resending OTP issues a fresh OTP, resets attempts to 0, and cleans prior unused OTP
    const firstOtp = sentOtp;
    const resendRes = await service.resendRegistrationOtp({ email: 'rohan@playarena.in' });
    expect(resendRes.otpSent).toBe(true);
    expect(sentOtp).toMatch(/^\d{6}$/);
    expect(storedOtpRow.attempts).toBe(0);

    // Latest OTP should create org, venue, centerAdmin, and session
    const verified = await service.verifyRegistrationOtp({
      email: 'rohan@playarena.in',
      otp: sentOtp,
    });

    expect(firstOtp).toMatch(/^\d{6}$/);
    expect(verified.token).toHaveLength(64);
    expect(verified.membershipActive).toBe(false);
    expect(verified.subscriptionStatus).toBe('unpurchased');
    expect(verified.admin.venueName).toBe('PlayArena BLR');
    expect(mockTx.emailOtp.update).toHaveBeenCalled();
    expect(mockTx.centerAdmin.create).toHaveBeenCalled();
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
      centerSession: {
        findUnique: jest.fn(async () => ({
          tokenHash: 'hash',
          venueId: 'venue-1',
          admin: {
            id: 'ca-1',
            name: 'Rohan',
            email: 'rohan@playarena.in',
            role: 'center_admin',
            orgId: 'org-1',
            venueId: 'venue-1',
            venue: {
              id: 'venue-1',
              name: 'PlayArena BLR',
              phone: '+91 9845011223',
              organization: {
                id: 'org-1',
                status: orgStatus,
                subscription: {
                  status: subStatus,
                  plan: subPlan,
                },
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
      auditEvent: {
        create: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
    };

    const service = new CenterAdminService(mockPrisma, {} as any);
    const bearer = `Bearer ${'a'.repeat(64)}`;

    // Unpurchased center admin cannot access dashboard
    await expect(service.getDashboard(bearer)).rejects.toThrow(ForbiddenException);

    // Purchase status shows both Single (₹5,999 + GST) and Arena Owner Pass (₹11,999 + GST, 4 centers) plans
    const status = await service.getPurchaseStatus(bearer);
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

    // Failed checkout attempt records audit event and keeps account unpurchased
    const failedRec = await service.recordPurchaseFailure(
      {
        orderId,
        paymentId: 'pay_fail_123',
        code: 'BAD_REQUEST_ERROR',
        reason: 'Bank declined transaction',
        planName: 'Owner Suite',
      },
      bearer,
    );
    expect(failedRec).toEqual({ recorded: true });
    expect(orgStatus).toBe('unpurchased');
    expect(subStatus).toBe('unpurchased');
    expect(mockPrisma.auditEvent.create).toHaveBeenCalled();

    // Tampered Razorpay signature fails
    await expect(
      service.verifyPurchasePayment(
        {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: '00'.repeat(32),
        },
        bearer,
      ),
    ).rejects.toThrow(BadRequestException);

    // Valid signature activates Owner Suite organization & subscription (up to 4 centers)
    const verified = await service.verifyPurchasePayment(
      {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
      },
      bearer,
    );
    expect(verified).toMatchObject({
      purchased: true,
      status: 'active',
      planKey: 'owner',
      maxCenters: 4,
    });
    expect(orgStatus).toBe('active');
    expect(subStatus).toBe('active');
    expect(subPlan).toBe('Arena Owner Pass');
  });

  it('allows owner to create staff logins and blocks staff from owner endpoints', async () => {
    const createdStaffRows: any[] = [];
    const mockPrisma: any = {
      centerSession: {
        findUnique: jest.fn(async ({ where }) => {
          const isStaffToken = where.tokenHash === createHash('sha256').update('b'.repeat(64)).digest('hex');
          return {
            tokenHash: where.tokenHash,
            venueId: 'venue-1',
            admin: {
              id: isStaffToken ? 'staff-1' : 'owner-1',
              name: isStaffToken ? 'Rahul' : 'Rohan',
              email: isStaffToken ? 'rahul@playarena.in' : 'rohan@playarena.in',
              role: isStaffToken ? 'staff' : 'center_admin',
              orgId: 'org-1',
              venueId: 'venue-1',
              venue: {
                id: 'venue-1',
                name: 'PlayArena BLR',
                organization: {
                  id: 'org-1',
                  status: 'active',
                  subscription: { status: 'active', plan: 'Arena Owner Pass' },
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
        findUnique: jest.fn(async ({ where }) => {
          if (where.id === 'staff-1') {
            return {
              id: 'staff-1',
              name: 'Rahul',
              email: 'rahul@playarena.in',
              role: 'staff',
              orgId: 'org-1',
              venueId: 'venue-1',
              enabled: true,
              venue: { name: 'PlayArena BLR' },
            };
          }
          return null;
        }),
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
          enabled: data.enabled ?? true,
          venueId: 'venue-1',
          createdAt: new Date(),
          venue: { name: 'PlayArena BLR' },
        })),
      },
      auditEvent: { create: jest.fn(async () => ({})) },
    };

    const service = new CenterAdminService(mockPrisma, {} as any);
    const ownerBearer = `Bearer ${'a'.repeat(64)}`;
    const staffBearer = `Bearer ${'b'.repeat(64)}`;

    // Staff cannot access Owner Hub overview or create branches
    await expect(service.getOwnerOverview(staffBearer)).rejects.toThrow(ForbiddenException);
    await expect(service.createCenter({ name: 'Rogue Branch' }, staffBearer)).rejects.toThrow(
      ForbiddenException,
    );

    // Owner creates staff login for PlayArena BLR
    const staff = await service.createStaff(
      {
        venueId: 'venue-1',
        name: 'Rahul',
        email: 'rahul@playarena.in',
        password: 'StaffPassword@123',
        role: 'staff',
      },
      ownerBearer,
    );
    expect(staff.email).toBe('rahul@playarena.in');
    expect(staff.role).toBe('staff');
    expect(createdStaffRows).toHaveLength(1);

    // Owner suspends staff -> revokes active staff sessions
    const suspended = await service.updateStaff('staff-1', { enabled: false }, ownerBearer);
    expect(suspended.enabled).toBe(false);
    expect(mockPrisma.centerSession.deleteMany).toHaveBeenCalled();
  });

  it('checks email availability, sends reset OTP, verifies OTP, and resets password', async () => {
    const rows: any[] = [];
    let sentResetOtp = '';
    const updatedPasswords: string[] = [];

    const mockPrisma: any = {
      centerAdmin: {
        findUnique: jest.fn(async ({ where }) =>
          where.email === 'rohan@playarena.in'
            ? {
                id: 'ca-1',
                name: 'Rohan',
                email: 'rohan@playarena.in',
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
      centerSession: {
        deleteMany: jest.fn(async () => ({ count: 1 })),
      },
      auditEvent: {
        create: jest.fn(async () => ({})),
      },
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
      sendPasswordResetOtp: jest.fn(async (params) => {
        sentResetOtp = params.otp;
      }),
    };

    const service = new CenterAdminService(mockPrisma, mockMailer);

    await expect(
      service.requestPasswordResetOtp({ email: 'unknown@playarena.in' }),
    ).rejects.toThrow(NotFoundException);

    const reqRes = await service.requestPasswordResetOtp({ email: 'rohan@playarena.in' });
    expect(reqRes.otpSent).toBe(true);
    expect(sentResetOtp).toMatch(/^\d{6}$/);

    await expect(
      service.verifyPasswordResetOtp({ email: 'rohan@playarena.in', otp: '111111' }),
    ).rejects.toThrow(BadRequestException);

    const verifyRes = await service.verifyPasswordResetOtp({
      email: 'rohan@playarena.in',
      otp: sentResetOtp,
    });
    expect(verifyRes.verified).toBe(true);
    expect(verifyRes.resetToken).toMatch(/^[a-f0-9]{64}$/);

    const resetRes = await service.resetPasswordWithToken({
      email: 'rohan@playarena.in',
      resetToken: verifyRes.resetToken,
      newPassword: 'NewPassword@123',
    });
    expect(resetRes.reset).toBe(true);
    expect(updatedPasswords.length).toBe(1);
    expect(mockPrisma.centerSession.deleteMany).toHaveBeenCalled();
  });
});

