import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { EmailsService } from '../mail/emails.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { ContactSupportDto } from './dto/contact-support.dto';

const MAX_MESSAGES = 5;
const WINDOW_SECONDS = 60 * 60;

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly emails: EmailsService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async contact(user: AuthenticatedUser, dto: ContactSupportDto) {
    if (
      (await this.redis.incr(`support-contact:${user.id}`, WINDOW_SECONDS)) >
      MAX_MESSAGES
    ) {
      throw new HttpException(
        'You have sent several messages already. Please try again in an hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const organization = user.organizationId
      ? await this.prisma.organization.findUnique({
          where: { id: user.organizationId },
          select: { name: true },
        })
      : null;
    const details = [
      `From: ${user.email}`,
      `Role: ${user.role}`,
      `Organization: ${organization?.name ?? 'none'}`,
      dto.caseCode && `Case: ${dto.caseCode}`,
      dto.device && `Device: ${dto.device}`,
    ].filter(Boolean);

    const sent = await this.mail.send({
      to: this.config.get<string>('SUPPORT_EMAIL')!,
      replyTo: user.email,
      subject: dto.caseCode
        ? `Conversation reported (case ${dto.caseCode})`
        : `Support message from ${user.email}`,
      content: {
        heading: dto.caseCode
          ? 'A conversation was reported'
          : 'New support message',
        paragraphs: [dto.message, details.join('\n')],
        note: 'Reply to this email to answer them.',
      },
    });
    if (!sent)
      throw new ServiceUnavailableException(
        'Your message could not be sent. Please try again, or email us instead.',
      );
    this.emails.supportReceived(user.email);
    return { message: 'Your message was sent. We will reply by email.' };
  }
}
