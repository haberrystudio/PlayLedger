// Only runs against the isolated PostgreSQL service in the backend CI job.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { AuthService } = require('../src/modules/auth/auth.service');
const { challengeHash } = require('../src/common/crypto/challenge');
const {
  confirmEnrollment,
  enrollment,
  totp,
  unseal,
  verifyFactor,
} = require('../src/common/crypto/factors');

assert.equal(
  process.env.DATABASE_URL,
  'postgresql://postgres:test@127.0.0.1:5432/postgres',
);
process.env.IDENTITY_KEY = process.env.IDENTITY_KEY || 'ab'.repeat(32);

const db = new PrismaClient();
const email = randomUUID() + '@example.invalid';
const subject = 'center:' + randomUUID();

async function run() {
  const purpose = 'center_password_reset';
  const otp = '345678';
  const data = {
    email,
    purpose,
    codeHash: challengeHash(purpose, email, otp),
    expiresAt: new Date(Date.now() + 60000),
    payload: { adminId: randomUUID() },
  };
  await db.emailOtp.create({ data });
  await assert.rejects(db.emailOtp.create({ data }), { code: 'P2002' });

  const service = new AuthService(db, {}, {});
  const tasks = await Promise.allSettled([
    service.verifyPasswordResetOtp({ email, otp }),
    service.verifyPasswordResetOtp({ email, otp }),
  ]);
  assert.equal(tasks.filter((t) => t.status === 'fulfilled').length, 1);
  assert.equal(
    tasks.find((t) => t.status === 'rejected').reason.getStatus(),
    400,
  );
  assert.equal(
    await db.emailOtp.count({
      where: { email, purpose: 'center_password_reset_token', usedAt: null },
    }),
    1,
  );

  // Concurrent recovery code consumption: only one winner allowed.
  const draft = await enrollment(subject, email);
  const raw = JSON.parse(unseal('enroll:' + subject, draft.ticket));
  const code = totp(
    Buffer.from(raw.secret, 'hex'),
    Math.floor(Date.now() / 30000),
  );
  const confirmed = confirmEnrollment(subject, draft.ticket, code);
  await db.loginFactor.create({ data: confirmed.data });
  const recovery = confirmed.codes[0];
  const recoveryTasks = await Promise.allSettled([
    verifyFactor(db, subject, recovery),
    verifyFactor(db, subject, recovery),
  ]);
  assert.equal(
    recoveryTasks.filter((t) => t.status === 'fulfilled').length,
    1,
  );
}

run()
  .finally(async () => {
    await db.loginFactor.deleteMany({ where: { subject } });
    await db.emailOtp.deleteMany({ where: { email } });
    await db.$disconnect();
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
