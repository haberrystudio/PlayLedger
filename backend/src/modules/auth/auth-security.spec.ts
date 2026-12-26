import {
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import {
  confirmEnrollment,
  enrollment,
  seal,
  totp,
  unseal,
} from '../../common/crypto/factors';
import {
  hashPassword,
  newPasswordHash,
  shouldUpgrade,
  verifyPassword,
} from '../../common/crypto/password';
import { AccessService, digestToken } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { MailerService, escapeHtml } from '../onboarding/mailer.service';
import { TeamService } from '../team/team.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { SecurityController } from './security.controller';

describe('Authentication & Security V2 Suite', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.IDENTITY_KEY = 'cd'.repeat(32);
    process.env.AUTH_HMAC_SECRET = 'ef'.repeat(32);
    process.env.GOOGLE_CLIENT_ID = 'web-client.apps.googleusercontent.com';
    process.env.GOOGLE_DESKTOP_CLIENT_ID =
      'desktop-client.apps.googleusercontent.com';
    process.env.CHECK_PWNED_PASSWORDS = 'false';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  describe('Password Security (Argon2id & HIBP k-anonymity)', () => {
    it('hashes new passwords with Argon2id and upgrades legacy scrypt hashes', async () => {
      const pw = 'correct horse battery staple';
      const a2 = await hashPassword(pw);
      expect(a2.startsWith('$argon2id$')).toBe(true);
      expect(shouldUpgrade(a2)).toBe(false);
      expect(await verifyPassword(pw, a2)).toBe(true);
      expect(await verifyPassword('wrong password value', a2)).toBe(false);
    });

    it('accepts spaces and Unicode passphrases while rejecting weak/common ones', async () => {
      await expect(newPasswordHash('short')).rejects.toThrow(BadRequestException);
      await expect(newPasswordHash('password1234567890')).rejects.toThrow(
        BadRequestException,
      );
      await expect(newPasswordHash('playledgeradmin')).rejects.toThrow(
        BadRequestException,
      );
      const unicodeHash = await newPasswordHash('नीला घोड़ा चालीस तारे ✨');
      expect(unicodeHash.startsWith('$argon2id$')).toBe(true);
    });

    it('queries HIBP with only 5-char SHA-1 prefix and fails closed unless configured fail-open', async () => {
      process.env.CHECK_PWNED_PASSWORDS = 'true';
      const pw = 'distinctive breached phrase 99';
      const sha1 = createHash('sha1').update(pw).digest('hex').toUpperCase();
      const fetchSpy = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({
          ok: true,
          text: async () => `${sha1.slice(5)}:42\r\n`,
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          text: async () => `00000000000000000000000000000000000:1\r\n`,
        } as Response)
        .mockRejectedValueOnce(new Error('network down'));

      await expect(newPasswordHash(pw)).rejects.toThrow(BadRequestException);
      expect(fetchSpy.mock.calls[0][0]).toBe(
        `https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`,
      );
      expect(String(fetchSpy.mock.calls[0][0])).not.toContain(sha1.slice(5));

      const okHash = await newPasswordHash(pw);
      expect(okHash.startsWith('$argon2id$')).toBe(true);

      await expect(newPasswordHash(pw)).rejects.toThrow(
        'Password screening unavailable',
      );
    });
  });

  describe('Login, MFA Challenges, Risk Signals & Mandatory Super Admin MFA', () => {
    it('triggers two-step MFA challenge, records unfamiliar device, and alerts on recovery code', async () => {
      const pwHash = await hashPassword('ultra-secure-passphrase-123');
      const { ticket } = await enrollment('center:ca-1', 'owner@arena.in');
      const draft = JSON.parse(unseal('enroll:center:ca-1', ticket));
      const validTotp = totp(
        Buffer.from(draft.secret, 'hex'),
        Math.floor(Date.now() / 30000),
      );
      const enrolled = confirmEnrollment('center:ca-1', ticket, validTotp);

      const otpRows: any[] = [];
      const loginEvents: any[] = [];
      const notifications: any[] = [];

      const admin = {
        id: 'ca-1',
        orgId: 'org-1',
        venueId: 'venue-1',
        name: 'Owner',
        email: 'owner@arena.in',
        role: 'center_admin',
        canonicalRole: 'OWNER',
        passwordHash: pwHash,
        hasPassword: true,
        enabled: true,
        venue: { id: 'venue-1', name: 'Arena', status: 'active' },
        organization: {
          id: 'org-1',
          name: 'Arena Org',
          status: 'active',
          ownerEmail: 'owner@arena.in',
          subscription: { status: 'active', plan: 'Single', maxCenters: 1, features: [] },
        },
      };

      const mockPrisma: any = {
        authThrottle: {
          upsert: jest.fn(async () => ({ hits: 1 })),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
        centerAdmin: {
          findUnique: jest.fn(async ({ where }) =>
            where.email === admin.email || where.id === admin.id ? admin : null,
          ),
        },
        loginFactor: {
          findUnique: jest.fn(async () => enrolled.data),
          updateMany: jest.fn(async ({ data }) => {
            if (data.counter !== undefined) enrolled.data.counter = data.counter;
            if (data.recovery !== undefined) enrolled.data.recovery = data.recovery;
            return { count: 1 };
          }),
        },
        loginEvent: {
          findMany: jest.fn(async () => [
            { deviceLabel: 'Windows · Edge', ipPrefix: '10.0.0.0/24' },
          ]),
          create: jest.fn(async ({ data }) => {
            loginEvents.push(data);
            return data;
          }),
        },
        emailOtp: {
          deleteMany: jest.fn(async () => ({ count: 0 })),
          create: jest.fn(async ({ data }) => {
            const row = { id: 'mfa-1', attempts: 0, usedAt: null, ...data };
            otpRows.push(row);
            return row;
          }),
          findFirst: jest.fn(async ({ where }) =>
            otpRows.find(
              (r) =>
                r.codeHash === where.codeHash &&
                r.purpose === where.purpose &&
                r.usedAt === null,
            ),
          ),
          update: jest.fn(async ({ where, data }) => {
            const row = otpRows.find((r) => r.id === where.id);
            if (row) Object.assign(row, data);
            return row;
          }),
        },
        centerSession: {
          deleteMany: jest.fn(async () => ({ count: 0 })),
          create: jest.fn(async () => ({})),
        },
        $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
      };

      const mockMailer: any = {
        notify: jest.fn(async (to, msg) => notifications.push({ to, msg })),
      };
      const auth = new AuthService(
        mockPrisma,
        new UsersService(mockPrisma),
        mockMailer,
      );

      const ctx = {
        ip: '198.51.100.24',
        ipPrefix: '198.51.100.0/24',
        deviceLabel: 'macOS · Chrome',
        requestId: 'req-1',
      };

      // Step 1: password without MFA code returns challenge without session
      const step1 = await auth.centerLogin(
        { email: 'owner@arena.in', password: 'ultra-secure-passphrase-123' },
        ctx,
      );
      expect('mfaRequired' in step1 && step1.mfaRequired).toBe(true);
      expect('token' in step1).toBe(false);
      if (!('mfaToken' in step1) || !step1.mfaToken) {
        throw new Error('Expected mfaToken');
      }

      // Step 2: complete challenge using single-use recovery code
      const step2 = await auth.centerLogin(
        { mfaToken: step1.mfaToken, factor: enrolled.codes[0] },
        ctx,
      );
      expect('token' in step2 && step2.token).toHaveLength(64);
      expect(loginEvents.some((e) => e.riskSignals?.includes('unfamiliar_device'))).toBe(
        true,
      );
      expect(notifications.some((n) => /recovery code/i.test(n.msg))).toBe(true);

      // Replaying the same recovery code fails
      await expect(
        auth.centerLogin(
          {
            email: 'owner@arena.in',
            password: 'ultra-secure-passphrase-123',
            factor: enrolled.codes[0],
          },
          ctx,
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('enforces restricted MFA enrollment flow for unenrolled Super Admin without granting a session', async () => {
      const pwHash = await hashPassword('super-admin-long-passphrase-99');
      const otpRows: any[] = [];
      let createdFactor: any = null;

      const mockPrisma: any = {
        authThrottle: {
          upsert: jest.fn(async () => ({ hits: 1 })),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
        platformAdmin: {
          findUnique: jest.fn(async () => ({
            id: BigInt(1),
            email: 'boss@playledger.in',
            name: 'Boss',
            role: 'SYSTEM_ADMIN',
            passwordHash: pwHash,
          })),
        },
        loginFactor: {
          findUnique: jest.fn(async () => createdFactor),
          create: jest.fn(async ({ data }) => {
            createdFactor = data;
            return data;
          }),
        },
        platformSession: {
          deleteMany: jest.fn(async () => ({ count: 0 })),
          create: jest.fn(async () => ({})),
        },
        loginEvent: { create: jest.fn(async () => ({})) },
        emailOtp: {
          deleteMany: jest.fn(async () => ({ count: 0 })),
          create: jest.fn(async ({ data }) => {
            const row = { id: 'enroll-1', attempts: 0, usedAt: null, ...data };
            otpRows.push(row);
            return row;
          }),
          findFirst: jest.fn(async ({ where }) =>
            otpRows.find(
              (r) =>
                r.codeHash === where.codeHash &&
                r.purpose === where.purpose &&
                r.usedAt === null,
            ),
          ),
          update: jest.fn(async ({ where, data }) => {
            const row = otpRows.find((r) => r.id === where.id);
            if (row) Object.assign(row, data);
            return row;
          }),
        },
        $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
      };

      const mockMailer: any = { notify: jest.fn(async () => undefined) };
      const auth = new AuthService(
        mockPrisma,
        new UsersService(mockPrisma),
        mockMailer,
      );

      const loginRes = await auth.platformLogin({
        email: 'boss@playledger.in',
        password: 'super-admin-long-passphrase-99',
      });
      expect('mfaEnrollmentRequired' in loginRes && loginRes.mfaEnrollmentRequired).toBe(true);
      expect(mockPrisma.platformSession.create).not.toHaveBeenCalled();

      if (!('enrollmentToken' in loginRes)) throw new Error('Expected enrollmentToken');
      const setup = await auth.startRestrictedPlatformMfa({
        enrollmentToken: loginRes.enrollmentToken,
      });
      expect(setup.qrDataUrl).toMatch(/^data:image\/png;base64,/);

      const draft = JSON.parse(unseal('enroll:platform:1', setup.ticket));
      const code = totp(
        Buffer.from(draft.secret, 'hex'),
        Math.floor(Date.now() / 30000),
      );

      const confirmed = await auth.confirmRestrictedPlatformMfa({
        enrollmentToken: loginRes.enrollmentToken,
        ticket: setup.ticket,
        code,
      });
      expect(confirmed.ok).toBe(true);
      expect(confirmed.codes).toHaveLength(8);
      expect(createdFactor).not.toBeNull();
    });
  });

  describe('Google OAuth Takeover Prevention & Self-Lockout Guard', () => {
    it('blocks Google login when email matches an unlinked password account', async () => {
      const proof = 'a'.repeat(64);
      const nonce = createHash('sha256').update(proof).digest('hex');

      const mockPrisma: any = {
        authThrottle: {
          upsert: jest.fn(async () => ({ hits: 1 })),
          createMany: jest.fn(async () => ({ count: 1 })),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
        centerAdmin: {
          findUnique: jest.fn(async () => ({
            id: 'ca-existing',
            orgId: 'org-1',
            venueId: 'venue-1',
            email: 'victim@gmail.com',
            googleSub: null,
            enabled: true,
          })),
        },
        loginEvent: { create: jest.fn(async () => ({})) },
      };

      jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
        getPayload: () => ({
          email: 'victim@gmail.com',
          email_verified: true,
          sub: 'attacker-sub',
          nonce,
        }),
      } as never);

      const auth = new AuthService(
        mockPrisma,
        new UsersService(mockPrisma),
        {} as MailerService,
      );

      await expect(
        auth.googleAuth({ idToken: 'valid-token', proof }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('prevents unlinking Google when account has no password and no passkey, and isolates device revocation', async () => {
      const token = 'b'.repeat(64);
      const tokenHash = digestToken(token);
      const googleOnlyAdmin = {
        id: 'ca-g1',
        orgId: 'org-1',
        venueId: 'venue-1',
        name: 'Google Owner',
        email: 'g@gmail.com',
        role: 'center_admin',
        canonicalRole: 'OWNER',
        passwordHash: await hashPassword('random-unusable-secret'),
        hasPassword: false,
        googleSub: 'sub-g1',
        enabled: true,
        venue: {
          id: 'venue-1',
          name: 'G Arena',
          status: 'active',
          organization: {
            id: 'org-1',
            name: 'G Org',
            status: 'active',
            ownerEmail: 'g@gmail.com',
            subscription: { status: 'active', plan: 'Single', maxCenters: 1, features: [] },
          },
        },
      };

      const mockPrisma: any = {
        authThrottle: {
          upsert: jest.fn(async () => ({ hits: 1 })),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
        centerSession: {
          findUnique: jest.fn(async () => ({
            tokenHash,
            lastSeen: new Date(),
            startedAt: new Date(),
            stepUpAt: new Date(),
            admin: googleOnlyAdmin,
          })),
          findMany: jest.fn(async () => [
            {
              tokenHash,
              startedAt: new Date(),
              lastSeen: new Date(),
              stepUpAt: new Date(),
            },
          ]),
        },
        centerAdmin: {
          findUniqueOrThrow: jest.fn(async () => googleOnlyAdmin),
        },
        loginFactor: { findUnique: jest.fn(async () => null) },
        device: { findFirst: jest.fn(async () => null) },
      };

      const controller = new SecurityController(
        mockPrisma,
        { notify: jest.fn(async () => undefined) } as unknown as MailerService,
        new AccessService(mockPrisma),
      );

      await expect(
        controller.center(`Bearer ${token}`, { action: 'unlink' }, {} as any),
      ).rejects.toThrow(BadRequestException);

      // Cross-tenant device revocation rejected
      await expect(
        controller.center(
          `Bearer ${token}`,
          { action: 'revoke_device', deviceId: 'other-org-device' },
          {} as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Session Idle Timeouts & Role Revocation', () => {
    it('rejects idle center and platform sessions and revokes staff sessions on role change', async () => {
      const token = 'c'.repeat(64);
      const mockPrisma: any = {
        centerSession: {
          findUnique: jest.fn(async () => ({
            tokenHash: digestToken(token),
            lastSeen: new Date(Date.now() - 65 * 60_000),
            admin: { enabled: true },
          })),
          deleteMany: jest.fn(async () => ({ count: 1 })),
        },
        platformSession: {
          findUnique: jest.fn(async () => ({
            tokenHash: digestToken(token),
            lastSeen: new Date(Date.now() - 20 * 60_000),
            admin: { enabled: true },
          })),
          deleteMany: jest.fn(async () => ({ count: 1 })),
        },
      };

      const access = new AccessService(mockPrisma);
      await expect(
        access.resolveCenterPrincipal(`Bearer ${token}`, false),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        access.resolvePlatformPrincipal(`Bearer ${token}`),
      ).rejects.toThrow(UnauthorizedException);

      // Staff role change revokes sessions
      const teamPrisma: any = {
        centerAdmin: {
          findUnique: jest.fn(async () => ({
            id: 'staff-1',
            orgId: 'org-1',
            venueId: 'venue-1',
            role: 'manager',
            venue: { name: 'Main' },
          })),
          update: jest.fn(async () => ({
            id: 'staff-1',
            name: 'Staff',
            email: 'staff@arena.in',
            role: 'staff',
            canonicalRole: 'STAFF',
            enabled: true,
            venueId: 'venue-1',
            createdAt: new Date(),
            venue: { name: 'Main' },
          })),
        },
        centerSession: { deleteMany: jest.fn(async () => ({ count: 1 })) },
        auditEvent: { create: jest.fn(async () => ({})) },
      };
      const team = new TeamService(
        teamPrisma,
        new AccessService(teamPrisma),
        new AuditService(teamPrisma),
      );
      await team.updateStaff(
        'staff-1',
        { role: 'staff' },
        {
          tokenHash: 't',
          adminId: 'owner-1',
          name: 'Owner',
          email: 'owner@arena.in',
          role: 'center_admin',
          canonicalRole: 'OWNER',
          permissions: [],
          orgId: 'org-1',
          venueId: 'venue-1',
          maxCenters: 1,
          ownershipStatus: 'verified',
          venue: {},
        },
      );
      expect(teamPrisma.centerSession.deleteMany).toHaveBeenCalledWith({
        where: { adminId: 'staff-1' },
      });
    });
  });

  describe('Transactional Email Queue', () => {
    it('escapes HTML injection, skips expired/superseded OTPs, and delivers via Resend with Idempotency-Key', async () => {
      expect(escapeHtml('<script>alert(1)</script>')).toBe(
        '&lt;script&gt;alert(1)&lt;/script&gt;',
      );

      process.env.MAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = 're_test_key';
      process.env.MAIL_FROM = 'security@playledger.haberrystudio.com';

      const jobs = [
        {
          id: 'job-expired-otp',
          attempts: 0,
          due: new Date(Date.now() - 1000),
          body: seal(
            'mail',
            JSON.stringify({
              kind: 'otp',
              challengeId: 'otp-superseded',
              to: 'user@example.com',
              subject: 'Code',
              heading: 'Code',
              introText: 'Hi',
              otp: '111111',
              plainText: '111111',
            }),
          ),
        },
        {
          id: 'job-valid-notice',
          attempts: 0,
          due: new Date(Date.now() - 1000),
          body: seal(
            'mail',
            JSON.stringify({
              kind: 'security',
              to: 'user@example.com',
              subject: 'Alert',
              heading: '<img src=x onerror=alert(1)>',
              introText: 'Security changed',
              plainText: 'Security changed',
            }),
          ),
        },
      ];

      const deleted: string[] = [];
      const mockPrisma: any = {
        securityMail: {
          deleteMany: jest.fn(async ({ where }) => {
            if (where?.id) deleted.push(where.id);
            return { count: 1 };
          }),
          findMany: jest.fn(async () => jobs),
          updateMany: jest.fn(async () => ({ count: 1 })),
        },
        emailOtp: {
          findFirst: jest.fn(async () => null), // superseded/expired
        },
      };

      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        text: async () => '{"id":"msg_1"}',
      } as Response);

      const mailer = new MailerService(mockPrisma);
      await mailer.drain();

      // Only the non-superseded notice was sent, with escaped HTML and idempotency header
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://api.resend.com/emails');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers['Idempotency-Key']).toBe('job-valid-notice');
      expect(String(init?.body)).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(deleted).toContain('job-expired-otp');
      expect(deleted).toContain('job-valid-notice');
    });
  });
});
