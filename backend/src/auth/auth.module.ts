import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../mail/mail.module';
import { GoogleTokenService } from './google-token.service';
import { OrganizationTypesModule } from '../organization-types/organization-types.module';

@Module({
  imports: [PassportModule, JwtModule.register({}), MailModule, NotificationsModule, OrganizationTypesModule],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, GoogleTokenService],
  exports: [AuthService],
})
export class AuthModule {}
