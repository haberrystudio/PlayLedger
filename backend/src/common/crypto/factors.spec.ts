import { consumeGoogleProof } from './challenge';
import { createHash } from 'node:crypto';
import {
  confirmEnrollment,
  enrollment,
  seal,
  setupKey,
  totp,
  unseal,
  verifyFactor,
} from './factors';
import { newPasswordHash, verifyPassword, shouldUpgrade } from './password';
import { scryptSync } from 'node:crypto';
import type { PrismaService } from '../../database/prisma.service';

describe('Account security', () => {
  const key = process.env.IDENTITY_KEY;
  beforeAll(() => {
    process.env.IDENTITY_KEY = 'ab'.repeat(32);
  });
  afterAll(() => {
    if (key === undefined) delete process.env.IDENTITY_KEY;
    else process.env.IDENTITY_KEY = key;
  });
  it('matches the SHA1 test vector truncated to six digits', () => {
    const secret = Buffer.from('12345678901234567890');
    expect(totp(secret, 1)).toBe('287082');
    expect(setupKey(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });
  it('rejects wrong context and modified ciphertext', () => {
    const data = seal('mail', 'test');
    expect(unseal('mail', data)).toBe('test');
    expect(() => unseal('center:1', data)).toThrow();
    expect(() => unseal('mail', data.slice(0, -3) + '!')).toThrow();
  });
  it('requires platform MFA even before enrollment', async () => {
    const db = {
      loginFactor: { findUnique: async () => null },
    } as unknown as PrismaService;
    await expect(verifyFactor(db, 'platform:1', '')).rejects.toThrow();
    await expect(verifyFactor(db, 'center:1', '')).resolves.toBeUndefined();
  });
  it('binds enrollment to subject, rejects reused TOTP and consumes a recovery code once', async () => {
    const subject = 'platform:1';
    const { ticket, qrDataUrl } = await enrollment(subject, 'admin@playledger.in');
    expect(qrDataUrl).toMatch(/^data:image\/png;base64,/);
    const draft = JSON.parse(unseal('enroll:' + subject, ticket));
    const code = totp(
      Buffer.from(draft.secret, 'hex'),
      Math.floor(Date.now() / 30000),
    );
    expect(() => confirmEnrollment('center:1', ticket, code)).toThrow();
    const { data, codes } = confirmEnrollment(subject, ticket, code);
    expect(data.recovery).not.toContain(codes[0]);
    const db = {
      loginFactor: {
        findUnique: async () => data,
        updateMany: async ({
          data: change,
        }: {
          data: { recovery: string[] };
        }) => {
          data.recovery = change.recovery;
          return { count: 1 };
        },
      },
    } as unknown as PrismaService;
    await expect(verifyFactor(db, subject, code)).rejects.toThrow();
    await verifyFactor(db, subject, codes[0]);
    await expect(verifyFactor(db, subject, codes[0])).rejects.toThrow();
  });
  it('accepts a legacy scrypt password and flags it for migration', async () => {
    const secret = 'old password';
    const stored = 'salt:' + scryptSync(secret, 'salt', 64).toString('hex');
    expect(shouldUpgrade(stored)).toBe(true);
    expect(await verifyPassword(secret, stored)).toBe(true);
    await expect(newPasswordHash('password123456789')).rejects.toThrow();
  });
});

it('rejects Google token reuse and a nonce from another browser', async()=>{
 const proof='1'.repeat(64);
 const nonce=createHash('sha256').update(proof).digest('hex');
 const createMany=jest.fn().mockResolvedValueOnce({count:1}).mockResolvedValueOnce({count:0});
 const db={authThrottle:{createMany}} as unknown as PrismaService;
 await expect(consumeGoogleProof(db,nonce,'2'.repeat(64))).rejects.toThrow();
 await consumeGoogleProof(db,nonce,proof);
 await expect(consumeGoogleProof(db,nonce,proof)).rejects.toThrow();
});
