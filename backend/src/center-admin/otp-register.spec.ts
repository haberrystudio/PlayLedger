import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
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
    expect(verified.admin.venueName).toBe('PlayArena BLR');
    expect(mockTx.emailOtp.update).toHaveBeenCalled();
    expect(mockTx.centerAdmin.create).toHaveBeenCalled();
  });
});

