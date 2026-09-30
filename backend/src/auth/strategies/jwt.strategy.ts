import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { effectiveOrgUserRole } from '../../common/org-roles';
import type { AuthenticatedUser, JwtPayload } from '../types/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {

  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_ACCESS_SECRET')!,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const row = await this.prisma.bypassRls(() =>
      this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          orgStaff: { select: { id: true, orgRole: true, organization: { select: { id: true, status: true } } } },
          member: { select: { id: true, organization: { select: { id: true, status: true } } } },
        },
      }),
    );
    if (!row || !row.isActive) {
      throw new UnauthorizedException('Account no longer active');
    }

    const membership = row.member?.organization ?? row.orgStaff?.organization;
    const organizationId = row.role === 'SUPPORT'
      ? payload.organizationId ?? payload.collegeId ?? null
      : membership?.id ?? null;
    if (organizationId) {
      const org =
        row.orgStaff?.organization?.id === organizationId
          ? row.orgStaff.organization
          : row.member?.organization?.id === organizationId
            ? row.member.organization
            : await this.prisma.bypassRls(() =>
                this.prisma.organization.findUnique({
                  where: { id: organizationId },
                  select: { status: true },
                }),
              );
      if (!org || org.status !== 'ACTIVE') {
        throw new UnauthorizedException('Organization account has been suspended');
      }
    }

    const user: AuthenticatedUser = {
      id: row.id,
      email: row.email,
      role: effectiveOrgUserRole(row.role, row.orgStaff?.orgRole),
      organizationId,
      collegeId: organizationId,
      memberId: row.member?.id ?? null,
      orgStaffId: row.orgStaff?.id ?? null,
    };
    return user;
  }
}
