import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { seal, unseal } from '../../common/crypto/factors';
import { PrismaService } from '../../database/prisma.service';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface QueuedMailPayload {
  kind: 'otp' | 'security' | 'welcome' | 'invite';
  challengeId?: string;
  to: string;
  subject: string;
  heading: string;
  introText: string;
  otp?: string;
  detailLines?: string[];
  actionLabel?: string;
  actionUrl?: string;
  plainText: string;
  expiryMinutes?: number;
}

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private queueUnavailableLogged = false;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(
      () =>
        void this.drain().catch((err) => {
          if (!this.queueUnavailableLogged) {
            this.queueUnavailableLogged = true;
            const code = (err as { code?: string })?.code;
            const detail =
              code === 'P2021' || code === 'P2022'
                ? `Run Prisma migrations (${code}: security_mail table/columns missing)`
                : err instanceof Error
                  ? err.message.split('\n')[0].slice(0, 140)
                  : 'Database unavailable';
            this.logger.error(`Security mail queue unavailable: ${detail}`);
            if (code === 'P2021' || code === 'P2022') {
              clearInterval(this.timer);
            }
          }
        }),
      5000,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private resolveProvider(): 'resend' | 'smtp' | 'gmail' {
    const explicit = process.env.MAIL_PROVIDER?.trim().toLowerCase();
    if (explicit === 'resend' && process.env.RESEND_API_KEY?.trim()) {
      return 'resend';
    }
    if (explicit === 'ses' || explicit === 'smtp' || process.env.SMTP_HOST?.trim()) {
      return 'smtp';
    }
    if (process.env.RESEND_API_KEY?.trim() && process.env.NODE_ENV === 'production') {
      return 'resend';
    }
    return 'gmail';
  }

  private async enqueue(message: QueuedMailPayload, ttlMs: number) {
    await this.db.securityMail.create({
      data: {
        kind: message.kind,
        body: seal('mail', JSON.stringify(message)),
        expires: new Date(Date.now() + ttlMs),
      },
    });
    void this.drain().catch(() =>
      this.logger.error('Security mail queue unavailable'),
    );
  }

  async notify(to: string, action: string, detailLines: string[] = []) {
    const cleanAction = action.trim();
    await this.enqueue(
      {
        kind: 'security',
        to: to.trim().toLowerCase(),
        subject: 'PlayLedger security alert',
        heading: 'Account security notification',
        introText: cleanAction,
        detailLines,
        plainText: `${cleanAction}${detailLines.length ? '\n' + detailLines.join('\n') : ''}\nIf you did not perform this action, secure your account immediately and contact support.`,
      },
      86_400_000,
    ).catch(() => this.logger.error('Unable to queue security notification'));
  }

  async sendWelcomeEmail(params: {
    to: string;
    adminName: string;
    centerName: string;
  }) {
    const safeName = params.adminName.trim() || 'Center Admin';
    const safeCenter = params.centerName.trim() || 'your gaming center';
    await this.enqueue(
      {
        kind: 'welcome',
        to: params.to.trim().toLowerCase(),
        subject: `Welcome to PlayLedger, ${safeCenter}`,
        heading: 'Your PlayLedger workspace is ready',
        introText: `Hi ${safeName}, your gaming center "${safeCenter}" has been registered. We recommend enabling an authenticator app under Security settings to protect your center.`,
        plainText: `Hi ${safeName}, your gaming center "${safeCenter}" is registered on PlayLedger. Enable authenticator MFA in Security settings to protect your account.`,
      },
      86_400_000,
    ).catch(() => this.logger.error('Unable to queue welcome email'));
  }

  async sendEmployeeInvitation(params: {
    to: string;
    staffName: string;
    centerName: string;
    roleLabel: string;
    invitedBy: string;
  }) {
    const safeStaff = params.staffName.trim() || 'Team Member';
    const safeCenter = params.centerName.trim() || 'PlayLedger Center';
    const loginUrl =
      process.env.FRONTEND_URL?.trim() || 'https://getplayledger.xyz';
    await this.enqueue(
      {
        kind: 'invite',
        to: params.to.trim().toLowerCase(),
        subject: `You were added to ${safeCenter} on PlayLedger`,
        heading: 'Staff account created',
        introText: `Hi ${safeStaff}, ${params.invitedBy} created a ${params.roleLabel} account for you at "${safeCenter}". Sign in with the credentials shared securely by your center owner and update your passphrase in Security settings.`,
        detailLines: [`Center: ${safeCenter}`, `Role: ${params.roleLabel}`],
        actionLabel: 'Open PlayLedger Sign-In',
        actionUrl: `${loginUrl.replace(/\/+$/, '')}/center-admin/login`,
        plainText: `Hi ${safeStaff}, ${params.invitedBy} created a ${params.roleLabel} account for you at "${safeCenter}". Sign in at ${loginUrl.replace(/\/+$/, '')}/center-admin/login.`,
      },
      86_400_000,
    ).catch(() => this.logger.error('Unable to queue staff invitation email'));
  }

  async drain() {
    if (this.running) return;
    this.running = true;
    try {
      const now = new Date();
      await this.db.securityMail.deleteMany({
        where: { expires: { lte: now } },
      });
      const batch = await this.db.securityMail.findMany({
        where: { deadLettered: false, due: { lte: now }, attempts: { lt: 5 } },
        orderBy: { due: 'asc' },
        take: 8,
      });
      await Promise.all(
        batch.map(async (job) => {
          const lease = await this.db.securityMail.updateMany({
            where: {
              id: job.id,
              deadLettered: false,
              due: { lte: now },
              attempts: job.attempts,
            },
            data: {
              due: new Date(Date.now() + 120_000),
              attempts: { increment: 1 },
            },
          });
          if (!lease.count) return;
          try {
            const message = JSON.parse(
              unseal('mail', job.body),
            ) as QueuedMailPayload;
            if (message.challengeId) {
              const active = await this.db.emailOtp.findFirst({
                where: {
                  id: message.challengeId,
                  usedAt: null,
                  expiresAt: { gt: new Date() },
                },
                select: { id: true },
              });
              if (!active) {
                await this.db.securityMail.deleteMany({ where: { id: job.id } });
                return;
              }
            }
            await this.deliver(message, job.id);
            await this.db.securityMail.deleteMany({ where: { id: job.id } });
          } catch (error) {
            const nextAttempts = job.attempts + 1;
            const deadLettered = nextAttempts >= 5;
            const reason =
              error instanceof Error
                ? error.message.slice(0, 180)
                : 'Delivery failed';
            this.logger.error(
              `Security email delivery failed (attempt ${nextAttempts}/5): ${reason}`,
            );
            await this.db.securityMail.updateMany({
              where: { id: job.id },
              data: {
                deadLettered,
                lastError: reason,
                provider: this.resolveProvider(),
                due: new Date(Date.now() + 10_000 * 2 ** job.attempts),
              },
            });
          }
        }),
      );
      this.queueUnavailableLogged = false;
    } finally {
      this.running = false;
    }
  }

  private getSmtpCredentials() {
    const user = process.env.SMTP_USER?.trim() || process.env.APP_MAIL?.trim();
    const pass =
      process.env.SMTP_PASSWORD?.trim() ||
      process.env.APP_PASSWORD?.replace(/\s+/g, '').trim();
    if (!user || !pass) {
      throw new InternalServerErrorException(
        'Email delivery is not configured (APP_MAIL / APP_PASSWORD or SMTP credentials missing).',
      );
    }
    return { user, pass };
  }

  private renderHtml(params: QueuedMailPayload): string {
    const heading = escapeHtml(params.heading);
    const intro = escapeHtml(params.introText);
    const otpBlock = params.otp
      ? `<div style="background: #171922; border: 1px solid #2c3040; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #a2e54b;">${escapeHtml(params.otp)}</span>
        </div>`
      : '';
    const detailsBlock =
      params.detailLines && params.detailLines.length > 0
        ? `<ul style="margin: 0 0 18px; padding-left: 18px; color: #d4d4d8; font-size: 13px; line-height: 1.6;">
            ${params.detailLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
           </ul>`
        : '';
    const actionBlock =
      params.actionUrl && params.actionLabel
        ? `<p style="margin: 0 0 18px;"><a href="${escapeHtml(params.actionUrl)}" style="display: inline-block; background: #c8f031; color: #09090b; font-weight: 700; font-size: 13px; padding: 10px 18px; border-radius: 999px; text-decoration: none;">${escapeHtml(params.actionLabel)}</a></p>`
        : '';
    const footer = params.otp
      ? `This code expires in <strong>${params.expiryMinutes ?? 5} minutes</strong>. Never share it with anyone.`
      : 'If you did not trigger this event, change your password, revoke active sessions, and contact PlayLedger support immediately.';

    return `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; background: #0e1015; color: #f4f4f5; padding: 32px; border-radius: 16px; border: 1px solid #232632;">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 24px;">
          <span style="display: inline-block; width: 28px; height: 28px; line-height: 28px; text-align: center; border-radius: 7px; background: #a2e54b; color: #111827; font-weight: 900; font-size: 15px;">P</span>
          <span style="font-size: 18px; font-weight: 700; color: #ffffff;">PlayLedger</span>
        </div>
        <h2 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">${heading}</h2>
        <p style="margin: 0 0 18px; font-size: 14px; color: #a1a1aa; line-height: 1.5;">${intro}</p>
        ${otpBlock}
        ${detailsBlock}
        ${actionBlock}
        <p style="margin: 0; font-size: 12px; color: #71717a;">${footer}</p>
      </div>
    `;
  }

  private async deliver(params: QueuedMailPayload, jobId: string) {
    const provider = this.resolveProvider();
    const html = this.renderHtml(params);
    const defaultFrom =
      process.env.MAIL_FROM?.trim() ||
      process.env.APP_MAIL?.trim() ||
      'no-reply@getplayledger.xyz';

    if (provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY?.trim();
      if (!apiKey) {
        throw new InternalServerErrorException('RESEND_API_KEY missing.');
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': jobId,
        },
        body: JSON.stringify({
          from: `PlayLedger <${defaultFrom}>`,
          to: [params.to],
          subject: params.subject,
          text: params.plainText,
          html,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new InternalServerErrorException(
          `Resend rejected email (${res.status}): ${body.slice(0, 100)}`,
        );
      }
      return;
    }

    const { user, pass } = this.getSmtpCredentials();
    const transporter = nodemailer.createTransport({
      ...(provider === 'smtp' && process.env.SMTP_HOST?.trim()
        ? {
            host: process.env.SMTP_HOST.trim(),
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_PORT === '465',
            requireTLS: true,
          }
        : { service: 'gmail' }),
      connectionTimeout: 10_000,
      socketTimeout: 20_000,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from: `"PlayLedger" <${process.env.MAIL_FROM?.trim() || process.env.APP_MAIL?.trim() || user}>`,
      to: params.to,
      subject: params.subject,
      text: params.plainText,
      html,
    });
  }

  async sendRegistrationOtp(params: {
    to: string;
    otp: string;
    challengeId: string;
    centerName: string;
    adminName: string;
  }) {
    return this.enqueue(
      {
        kind: 'otp',
        challengeId: params.challengeId,
        to: params.to.trim().toLowerCase(),
        subject: 'PlayLedger verification code',
        heading: 'Verify your email address',
        introText: 'Enter this verification code in PlayLedger to finish creating your account.',
        otp: params.otp,
        expiryMinutes: 5,
        plainText: `Your PlayLedger verification code is ${params.otp}. It expires in 5 minutes.`,
      },
      300_000,
    );
  }

  async sendPasswordResetOtp(params: {
    to: string;
    otp: string;
    challengeId: string;
    centerName: string;
    adminName: string;
  }) {
    return this.enqueue(
      {
        kind: 'otp',
        challengeId: params.challengeId,
        to: params.to.trim().toLowerCase(),
        subject: 'PlayLedger password reset code',
        heading: 'Reset your PlayLedger password',
        introText: 'Enter this verification code in PlayLedger to authorize a password reset.',
        otp: params.otp,
        expiryMinutes: 5,
        plainText: `Your PlayLedger password reset code is ${params.otp}. It expires in 5 minutes.`,
      },
      300_000,
    );
  }
}
