import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { mailHtml, mailText, type MailContent } from './mail.template';

const RESEND_URL = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 10_000;

export interface Mail {
  to: string;
  subject: string;
  content: MailContent;
  /** Where "Reply" goes. Sayaa support when left out, because nobody reads MAIL_FROM. */
  replyTo?: string;
}

/**
 * Sends email through Resend (RESEND_API_KEY), or any SMTP server (SMTP_*).
 * With neither set nothing is sent; outside production the message is logged instead.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  /** Never throws. False means the email did not go out. */
  async send(mail: Mail): Promise<boolean> {
    const from = this.config.get<string>('MAIL_FROM')!;
    const supportEmail = this.config.get<string>('SUPPORT_EMAIL')!;
    const replyTo = mail.replyTo ?? supportEmail;
    const site = this.config
      .get<string>('ADMIN_PORTAL_URL')!
      .replace(/\/$/, '');
    const brand = { site, supportEmail };
    const message = {
      from,
      to: mail.to,
      subject: mail.subject.replace(/[\r\n]+/g, ' '),
      text: mailText(mail.content, brand),
      html: mailHtml(mail.content, brand),
    };

    try {
      const key = this.config.get<string>('RESEND_API_KEY');
      const smtp = key ? null : this.getTransport();
      if (key) {
        await this.sendWithResend(key, { ...message, reply_to: replyTo });
      } else if (smtp) {
        await smtp.sendMail({ ...message, replyTo });
      } else {
        this.logger.warn(
          `Email is not set up (RESEND_API_KEY), "${message.subject}" was not sent`,
        );
        // The text can hold a working password-reset link, so it must never reach the live logs.
        if (this.config.get<string>('NODE_ENV') !== 'production')
          this.logger.warn(`To ${mail.to}:\n${message.text}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.error(
        `Failed to send "${message.subject}": ${err instanceof Error ? err.message : err}`,
      );
      return false;
    }
  }

  private async sendWithResend(key: string, body: Record<string, unknown>) {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok)
      throw new Error(
        `Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
  }

  private getTransport(): nodemailer.Transporter | null {
    if (this.transporter) return this.transporter;

    const url = this.config.get<string>('SMTP_URL');
    const host = this.config.get<string>('SMTP_HOST');
    if (url) {
      this.transporter = nodemailer.createTransport(url);
    } else if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.config.get<number>('SMTP_PORT') ?? 587,
        auth: {
          user: this.config.get<string>('SMTP_USER'),
          pass: this.config.get<string>('SMTP_PASS'),
        },
      });
    }
    return this.transporter;
  }
}
