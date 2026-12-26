import { BadRequestException } from '@nestjs/common';
import { activeChallenge, challengeFailure, challengeHash, throttle } from './challenge';
import { hashPassword, verifyPassword } from './password';

describe('Authentication safeguards', () => {
  it('separates codes by purpose and address', () => {
    const hash = challengeHash('reset', 'a@example.com', '123456');
    expect(hash).not.toBe(challengeHash('register', 'a@example.com', '123456'));
    expect(hash).not.toBe(challengeHash('reset', 'b@example.com', '123456'));
  });

  it('requires an unused, unexpired challenge with remaining attempts at write time', () => {
    expect(activeChallenge('id')).toEqual({
      id: 'id', usedAt: null, expiresAt: { gt: expect.any(Date) }, attempts: { lt: 5 },
    });
    expect(() => challengeFailure({ code: 'P2025' })).toThrow(BadRequestException);
    expect(() => challengeFailure(new Error('database'))).toThrow('database');
  });

  it('enforces the shared database counter across requests', async () => {
    const upsert = jest.fn().mockResolvedValue({ hits: 4 });
    const db = { authThrottle: { upsert } } as unknown as Parameters<typeof throttle>[0];
    await expect(throttle(db, 'reset', 'a@example.com', 3, 900)).rejects.toMatchObject({ status: 429 });
    expect(JSON.stringify(upsert.mock.calls)).not.toContain('a@example.com');
  });

  it('accepts existing hashes and safely rejects malformed credentials', async () => {
    const password = 'a sufficiently long password';
    const hash = await hashPassword(password);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword(password, 'broken')).toBe(false);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });
});
