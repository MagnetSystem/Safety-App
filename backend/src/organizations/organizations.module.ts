import { Module } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { MailModule } from '../mail/mail.module';
import { EvidenceModule } from '../evidence/evidence.module';
import { OrganizationTypesModule } from '../organization-types/organization-types.module';

@Module({
  imports: [OrganizationTypesModule, MailModule, EvidenceModule],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
