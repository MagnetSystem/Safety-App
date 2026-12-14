import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsString, Length } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { GuardiansService } from './guardians.service';

class AcceptTrustedContactDto {
  @IsString()
  @Length(6, 20)
  code!: string;
}

/** Trusted contacts. The API keeps the historical name "guardians". */
@Controller('guardians')
@Roles(UserRole.MEMBER, UserRole.GUARDIAN)
export class GuardiansController {
  constructor(private readonly guardians: GuardiansService) {}

  @Post('invite')
  @Roles(UserRole.MEMBER)
  @Audit({ action: 'TRUSTED_CONTACT_INVITED', entityType: 'GuardianLink' })
  invite(@CurrentUser() user: AuthenticatedUser) {
    return this.guardians.invite(user.id);
  }

  @Get('mine')
  @Roles(UserRole.MEMBER)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.guardians.listMine(user.id);
  }

  @Delete('mine/:id')
  @Roles(UserRole.MEMBER)
  @Audit({ action: 'TRUSTED_CONTACT_REMOVED', entityType: 'GuardianLink' })
  revoke(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.guardians.revoke(user.id, id);
  }

  @Post('accept')
  @Audit({ action: 'TRUSTED_CONTACT_ACCEPTED', entityType: 'GuardianLink' })
  accept(@CurrentUser() user: AuthenticatedUser, @Body() dto: AcceptTrustedContactDto) {
    return this.guardians.accept(user, dto.code);
  }

  @Get('protecting')
  listProtecting(@CurrentUser() user: AuthenticatedUser) {
    return this.guardians.listProtecting(user.id);
  }

  @Delete('protecting/:id')
  @Audit({ action: 'TRUSTED_CONTACT_LEFT', entityType: 'GuardianLink' })
  stopProtecting(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.guardians.stopProtecting(user.id, id);
  }

  @Get('alerts')
  listAlerts(@CurrentUser() user: AuthenticatedUser) {
    return this.guardians.listAlerts(user.id);
  }

  @Get('alerts/:id')
  getAlert(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.guardians.getAlert(user.id, id);
  }
}
