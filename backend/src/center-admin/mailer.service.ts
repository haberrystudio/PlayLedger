import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  private getCredentials() {
    const user = process.env.APP_MAIL?.trim();
    const pass = process.env.APP_PASSWORD?.replace(/\s+/g, '').trim();
    if (!user || !pass) {
      throw new InternalServerErrorException(
        'Email delivery is not configured (APP_MAIL / APP_PASSWORD missing).',
      );
    }
    return { user, pass };
  }

  async sendRegistrationOtp(params: {
    to: string;
    otp: string;
    centerName: string;
    adminName: string;
  }) {
    const { user, pass } = this.getCredentials();
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    });

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; background: #0e1015; color: #f4f4f5; padding: 32px; border-radius: 16px; border: 1px solid #232632;">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 24px;">
          <span style="display: inline-block; width: 28px; height: 28px; line-height: 28px; text-align: center; border-radius: 7px; background: #a2e54b; color: #111827; font-weight: 900; font-size: 15px;">P</span>
          <span style="font-size: 18px; font-weight: 700; color: #ffffff;">PlayLedger</span>
        </div>
        <h2 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Verify your email address</h2>
        <p style="margin: 0 0 20px; font-size: 14px; color: #a1a1aa; line-height: 1.5;">
          Hi <strong style="color: #ffffff;">${params.adminName}</strong>, use the verification code below to complete registration for <strong style="color: #a2e54b;">${params.centerName}</strong>.
        </p>
        <div style="background: #171922; border: 1px solid #2c3040; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #a2e54b;">${params.otp}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #71717a;">
          This code expires in <strong>10 minutes</strong>. If you did not request this registration, you can safely ignore this email.
        </p>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"PlayLedger" <${user}>`,
        to: params.to,
        subject: `${params.otp} is your PlayLedger verification code`,
        text: `Hi ${params.adminName}, your PlayLedger verification code for ${params.centerName} is ${params.otp}. It expires in 10 minutes.`,
        html,
      });
      this.logger.log(`Sent registration OTP email from ${user} to ${params.to}`);
    } catch (error) {
      this.logger.error(
        `Failed to send OTP email to ${params.to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new InternalServerErrorException(
        'Could not send OTP email. Check Gmail SMTP configuration or connectivity.',
      );
    }
  }
}

