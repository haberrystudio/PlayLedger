import { PrismaClient } from '@prisma/client';
import { createInterface } from 'node:readline/promises';
import { enrollment, confirmEnrollment } from '../common/crypto/factors';
import { loadAppEnv } from '../config/env.config';

// Trusted operator only. No HTTP enrollment path for platform administrators.
async function main() {
  loadAppEnv();
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error('Use a private interactive terminal.');
  const db = new PrismaClient();
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const email = (await input.question('Platform email: '))
      .trim()
      .toLowerCase();
    const admin = await db.platformAdmin.findUniqueOrThrow({
      where: { email, enabled: true },
    });
    const subject = 'platform:' + admin.id;
    const existing = await db.loginFactor.findUnique({ where: { subject } });
    if (
      existing &&
      (await input.question(
        'Already enrolled. To replace and invalidate sessions type the full verified email again: ',
      )) !== email
    )
      return;
    const draft = enrollment(subject, admin.email);
    const resolvedDraft = await draft;
    console.log(
      'Add this time-based setup key to the verified administrator’s authenticator:',
      resolvedDraft.manualKey,
    );
    const confirmed = confirmEnrollment(
      subject,
      resolvedDraft.ticket,
      (await input.question('Six digit code: ')).trim(),
    );
    await db.$transaction([
      ...(existing
        ? [
            db.loginFactor.delete({
              where: { subject, secret: existing.secret },
            }),
          ]
        : []),
      db.loginFactor.create({ data: confirmed.data }),
      db.platformSession.deleteMany({ where: { adminId: admin.id } }),
      db.loginEvent.create({
        data: {
          subject,
          action: existing
            ? 'Platform authenticator replaced'
            : 'Platform authenticator enrolled',
        },
      }),
    ]);
    console.log(
      'Save these recovery codes privately. Each works once.\n' +
        confirmed.codes.join('\n'),
    );
  } finally {
    input.close();
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    'Enrollment failed. Verify the account, database, encryption key and code.',
  );
  process.exitCode = 1;
});
