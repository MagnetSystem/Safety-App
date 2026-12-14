import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { IncidentsService } from './incidents.service';
import { IncidentsController } from './incidents.controller';
import { SosService } from './sos.service';
import { SosEscalationService } from './sos-escalation.service';

@Module({
  imports: [NotificationsModule],
  controllers: [IncidentsController],
  providers: [IncidentsService, SosService, SosEscalationService],
  exports: [IncidentsService, SosService],
})
export class IncidentsModule {}
