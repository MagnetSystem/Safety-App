import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import type { MailContent } from './mail.template';

type Recipient = { id: string; email: string; role: UserRole };

const HOUR_MS = 60 * 60 * 1000;
const RESET_LINK_MS = HOUR_MS;
const INVITE_LINK_MS = 72 * HOUR_MS;

/**
 * Anyone can sign up with somebody else's address, so a name must not carry a message or a link into the
 * email we send there. Returns null for anything that does not look like a name.
 */
export function safeName(
  name: string | null | undefined,
  max = 80,
): string | null {
  const clean = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > max) return null;
  if (/:\/\/|www\.|@|[<>]|\p{L}\.\p{L}{2,}/iu.test(clean)) return null;
  return clean;
}

const firstName = (name: string) => safeName(name.trim().split(/\s+/)[0], 30);
const greet = (name: string, text: string) => {
  const first = firstName(name);
  return first ? `Hi ${first}, ${text}` : text[0].toUpperCase() + text.slice(1);
};

/**
 * Every email Sayaa sends to a person. Nothing here throws or holds up the caller.
 * Reports and SOS alerts are never emailed: other people may read the same inbox.
 */
@Injectable()
export class EmailsService {
  private readonly logger = new Logger(EmailsService.name);

  constructor(
    private readonly mail: MailService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  welcomeMember(to: string, name: string, organizationName: string | null) {
    const organization = safeName(organizationName) ?? 'your organization';
    this.send(to, 'Welcome to Sayaa', {
      welcome: true,
      preview: 'Three quick steps to get ready.',
      heading: 'Welcome to Sayaa',
      paragraphs: [
        greet(
          name,
          organizationName
            ? `your account is ready and connected to ${organization}. Their safety team gets your SOS alerts and reports.`
            : 'your account is ready. Sayaa helps you get help fast, from people you trust.',
        ),
        'Take two minutes now, so everything is ready if you ever need it:',
      ],
      steps: [
        {
          title: 'Add people you trust',
          text: organizationName
            ? 'Up to 5 family members or friends. They are alerted when you send an SOS.'
            : 'Up to 5 family members or friends. Your SOS goes to them, so add at least one.',
        },
        {
          title: 'Fill in your emergency details',
          text: 'Blood group, allergies and an emergency contact, for the people who come to help.',
        },
        {
          title: 'Turn on notifications and location',
          text: 'So you see replies at once, and helpers can find you when you send an SOS.',
        },
      ],
      note: 'Sayaa does not replace the emergency services. In immediate danger, call 112 first if you can.\nDid you not create this account? Reply to this email and we will remove it.',
    });
  }

  welcomeOwner(
    to: string,
    name: string,
    organizationName: string,
    joinCode: string,
  ) {
    const organization = safeName(organizationName) ?? 'Your organization';
    this.send(to, `${organization} is ready on Sayaa`, {
      welcome: true,
      preview: 'Your join code and the first steps.',
      heading: `${organization} is ready`,
      paragraphs: [
        greet(
          name,
          'thank you for making safety easier for your people. Share this code so members can join:',
        ),
      ],
      code: { label: 'Join code', value: joinCode },
      steps: [
        {
          title: 'Add your safety team',
          text: 'The staff who will answer SOS alerts and reports.',
        },
        {
          title: 'Invite your members',
          text: 'They install the Sayaa app and enter your join code.',
        },
        {
          title: 'Turn on notifications',
          text: 'Everyone on the team should allow them in the app, so no SOS is missed.',
        },
      ],
      button: { label: 'Open your dashboard', url: this.site() },
      note: 'Only share the join code with your own members. You can change it at any time in Settings.\nDid you not create this organization? Reply to this email.',
    });
  }

  /** For accounts somebody else made. The link lets them choose a password that only they know. */
  addedToTeam(user: Recipient, name: string, organizationName: string) {
    const organization = safeName(organizationName) ?? 'an organization';
    const role =
      {
        [UserRole.OWNER as string]: 'the owner',
        [UserRole.ADMIN as string]: 'an admin',
      }[user.role] ?? 'staff';
    this.inBackground(async () => {
      const url = await this.passwordLink(user, INVITE_LINK_MS);
      this.send(user.email, `You've been added to ${organization} on Sayaa`, {
        welcome: true,
        preview: 'Choose your password to get started.',
        heading: 'Welcome to the team',
        paragraphs: [
          greet(
            name,
            `you've been added to ${organization} on Sayaa as ${role}. You will help answer SOS alerts and reports from its members.`,
          ),
          `Your sign-in email is ${user.email}. Choose your own password to get started:`,
        ],
        button: { label: 'Choose my password', url },
        note: "This link works once, for 3 days. After that, use “Forgot password” on the sign-in page.\nIf you don't know this organization, you can ignore this email.",
      });
    });
  }

  resetPassword(user: Recipient) {
    this.inBackground(async () => {
      const url = await this.passwordLink(user, RESET_LINK_MS);
      this.send(user.email, 'Reset your Sayaa password', {
        preview: 'The link works for 1 hour.',
        heading: 'Reset your password',
        paragraphs: [
          'We got a request to reset the password of your Sayaa account.',
        ],
        button: { label: 'Choose a new password', url },
        note: "This link works once, for 1 hour. If you didn't ask for it, you can ignore this email. Your password stays the same.",
      });
    });
  }

  passwordChanged(to: string) {
    this.send(to, 'Your Sayaa password was changed', {
      heading: 'Your password was changed',
      paragraphs: [
        'The password of your Sayaa account was just changed. If this was you, there is nothing to do.',
      ],
      button: {
        label: "This wasn't me",
        url: `${this.site()}/forgot-password`,
      },
      note: 'If this was not you, choose a new password now and reply to this email so we can help.',
    });
  }

  passwordSetByAdmin(to: string) {
    this.send(to, 'Your Sayaa password was reset', {
      heading: 'Your password was reset',
      paragraphs: [
        'An administrator set a new password for your Sayaa account. Ask them for it, or choose your own now:',
      ],
      button: {
        label: 'Choose my own password',
        url: `${this.site()}/forgot-password`,
      },
      note: "If you didn't expect this, choose your own password and reply to this email.",
    });
  }

  supportReceived(to: string) {
    this.send(to, 'We got your message', {
      heading: 'We got your message',
      paragraphs: [
        'Thank you for writing to Sayaa support. We read every message and will reply to this email address.',
        'To add something, just reply to this email.',
      ],
      note: 'Support cannot send help in an emergency. In immediate danger, use SOS in the app or call 112.',
    });
  }

  accountDeleted(to: string) {
    this.send(to, 'Your Sayaa account was deleted', {
      heading: 'Your account was deleted',
      paragraphs: [
        'Your Sayaa account, profile, medical details and trusted contacts have been removed, as you asked.',
        'Reports you sent stay with your organization for its safety records, but they are no longer linked to your name.',
        'Thank you for using Sayaa. You are welcome back at any time.',
      ],
      note: "If you didn't delete your account, reply to this email straight away.",
    });
  }

  private site() {
    return this.config.get<string>('ADMIN_PORTAL_URL')!.replace(/\/$/, '');
  }

  private send(to: string, subject: string, content: MailContent) {
    this.inBackground(() => this.mail.send({ to, subject, content }));
  }

  private inBackground(task: () => Promise<unknown>) {
    task().catch((err: Error) =>
      this.logger.error(`Email not sent: ${err.message}`),
    );
  }

  private async passwordLink(
    user: Recipient,
    lifetimeMs: number,
  ): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + lifetimeMs),
      },
    });
    // Members get the web page too: mail apps such as Gmail don't open links that start with an app's own scheme.
    return `${this.site()}/reset-password?token=${token}${user.role === UserRole.MEMBER ? '&from=app' : ''}`;
  }
}
