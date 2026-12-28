import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { MailService } from './mail.service';
import { GoogleTokenService } from './google-token.service';
import { OrganizationTypesModule } from '../organization-types/organization-types.module';

@Module({
  imports: [PassportModule, JwtModule.register({}), OrganizationTypesModule],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, MailService, GoogleTokenService],
  exports: [AuthService],
})
export class AuthModule {}
