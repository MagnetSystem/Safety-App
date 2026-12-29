import { Module } from '@nestjs/common';
import { EmailsService } from './emails.service';
import { MailService } from './mail.service';

@Module({
  providers: [MailService, EmailsService],
  exports: [MailService, EmailsService],
})
export class MailModule {}
