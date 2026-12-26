import * as crypto from 'node:crypto';
import * as argon2 from 'argon2';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';

type NodeArgon = (
  algorithm: 'argon2id',
  options: {
    message: Buffer;
    nonce: Buffer;
    memory: number;
    passes: number;
    parallelism: number;
    tagLength: number;
  },
  cb: (error: Error | null, result: Buffer) => void,
) => void;

const nodeArgon = (crypto as unknown as { argon2?: NodeArgon }).argon2;

const ARGON2_MEMORY_KIB = 65536;
const ARGON2_TIME_COST = 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_HASH_LEN = 64;

function deriveLegacyOrNodeArgon(
  password: string,
  salt: string,
  algorithm: string,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const done = (err: Error | null, out: Buffer) =>
      err ? reject(err) : resolve(out);
    if (algorithm === 'a2id-v1') {
      if (!nodeArgon) {
        argon2
          .hash(password, {
            type: argon2.argon2id,
            salt: Buffer.from(salt, 'hex'),
            memoryCost: ARGON2_MEMORY_KIB,
            timeCost: ARGON2_TIME_COST,
            parallelism: ARGON2_PARALLELISM,
            hashLength: ARGON2_HASH_LEN,
            raw: true,
          })
          .then(resolve, reject);
        return;
      }
      nodeArgon(
        'argon2id',
        {
          message: Buffer.from(password),
          nonce: Buffer.from(salt, 'hex'),
          memory: ARGON2_MEMORY_KIB,
          passes: ARGON2_TIME_COST,
          parallelism: ARGON2_PARALLELISM,
          tagLength: ARGON2_HASH_LEN,
        },
        done,
      );
    } else {
      crypto.scrypt(
        password,
        salt,
        64,
        algorithm === 'legacy'
          ? {}
          : { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
        done,
      );
    }
  });
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: ARGON2_MEMORY_KIB,
    timeCost: ARGON2_TIME_COST,
    parallelism: ARGON2_PARALLELISM,
    hashLength: ARGON2_HASH_LEN,
  });
}

export function shouldUpgrade(value: string): boolean {
  return !value.startsWith('$argon2id$');
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  if (typeof password !== 'string' || typeof stored !== 'string' || !stored) {
    await hashPassword('dummy-verification-timing-pad').catch(() => undefined);
    return false;
  }

  if (stored.startsWith('$argon2id$') || stored.startsWith('$argon2i$') || stored.startsWith('$argon2d$')) {
    try {
      return await argon2.verify(stored, password);
    } catch {
      return false;
    }
  }

  const split = stored.split(':');
  const [algorithm, salt, hash] =
    split.length === 2 ? ['legacy', ...split] : split;
  const valid =
    split.length <= 3 &&
    ['legacy', 'scrypt-v2', 'a2id-v1'].includes(algorithm) &&
    !!salt &&
    salt.length <= 256 &&
    /^[a-f0-9]{128}$/i.test(hash || '') &&
    (algorithm !== 'a2id-v1' || /^[a-f0-9]{32}$/i.test(salt));
  const key = await deriveLegacyOrNodeArgon(
    password,
    valid ? salt : '0'.repeat(32),
    valid ? algorithm : 'scrypt-v2',
  );
  return valid && crypto.timingSafeEqual(key, Buffer.from(hash, 'hex'));
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password123',
  'passwordpassword',
  '12345678',
  '123456789',
  '1234567890',
  '123456789012345',
  '1234567890123456',
  'qwertyui',
  'qwerty123',
  'qwertyuiopasdfgh',
  'playledger',
  'playledgeradmin',
  'haberryplayledger',
  'admin1234',
  'admin1234567890',
  'letmein123',
  'letmein123456789',
]);

export async function newPasswordHash(password: string): Promise<string> {
  if (typeof password !== 'string') {
    throw new BadRequestException(
      'Choose a less predictable password of 8–128 characters.',
    );
  }
  const normalized = password.trim().toLowerCase().replace(/\s+/g, '');
  if (
    Array.from(password).length < 8 ||
    password.length > 128 ||
    password.trim().length < 8 ||
    COMMON_WEAK_PASSWORDS.has(normalized) ||
    /^(.)\1+$|^(?:password|qwerty|123456|playledger|admin|welcome)[\W\d]*$/i.test(
      normalized,
    )
  ) {
    throw new BadRequestException(
      'Choose a less predictable password of 8–128 characters.',
    );
  }
  if (process.env.CHECK_PWNED_PASSWORDS === 'true') {
    const hash = crypto
      .createHash('sha1')
      .update(password)
      .digest('hex')
      .toUpperCase();
    const result = await fetch(
      'https://api.pwnedpasswords.com/range/' + hash.slice(0, 5),
      { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000) },
    ).catch(() => null);
    if (!result?.ok) {
      // Fail closed by default when breach screening is enabled; set PWNED_PASSWORDS_FAIL_OPEN=true to degrade gracefully.
      if (process.env.PWNED_PASSWORDS_FAIL_OPEN !== 'true') {
        throw new ServiceUnavailableException(
          'Password screening unavailable. Try again shortly.',
        );
      }
    } else {
      const leaked = (await result.text())
        .split(/\r?\n/)
        .some(
          (row) =>
            row.startsWith(hash.slice(5) + ':') && Number(row.slice(36)) > 0,
        );
      if (leaked) {
        throw new BadRequestException(
          'This password appeared in a data breach. Choose a different one.',
        );
      }
    }
  }
  return hashPassword(password);
}
