import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { JwtSignOptions } from '@nestjs/jwt';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { GoogleTokenService, type GoogleProfile } from './google-token.service';
import { RegisterMemberDto } from './dto/register-member.dto';
import { RegisterOrganizationDto } from './dto/register-organization.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { MailService } from '../mail/mail.service';
import { effectiveOrgUserRole } from '../common/org-roles';
import type { JwtPayload } from './types/jwt-payload.interface';
import { generateJoinCode, slugCodeFromName } from '../common/codes';
import { OrganizationTypesService } from '../organization-types/organization-types.service';
import { RedisService } from '../redis/redis.service';

const BCRYPT_ROUNDS = 10;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** Wrong passwords allowed per account before login is paused for that account. */
const MAX_FAILED_LOGINS = 10;
const FAILED_LOGIN_WINDOW_SECONDS = 15 * 60;
const failedLoginKey = (email: string) => `login-failed:${email.trim().toLowerCase()}`;
/** Reset emails one account can be sent per hour, so nobody can flood an inbox. */
const MAX_RESET_EMAILS = 5;
type UserWithProfile = Prisma.UserGetPayload<{ include: { member: true; orgStaff: true } }>;
/** Compared against when the email is unknown, so response time doesn't reveal which emails exist. */
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mail: MailService,
    private readonly orgTypes: OrganizationTypesService,
    private readonly redis: RedisService,
    private readonly google: GoogleTokenService,
  ) {}

  async registerMember(dto: RegisterMemberDto) {
    return this.prisma.bypassRls(async () => {
      const organizationId = await this.organizationForJoinCode(dto.joinCode);

      const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (existing) throw new ConflictException('An account with this email already exists');

      const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          role: UserRole.MEMBER,
          member: {
            create: {
              name: dto.name,
              organizationId,
              mobile: dto.mobile,
            },
          },
        },
      });

      return this.issueTokens(user.id, user.email, user.role, organizationId);
    });
  }

  async registerOrganization(dto: RegisterOrganizationDto) {
    return this.prisma.bypassRls(async () => {
      const industry = (dto.industry ?? 'EDUCATION').toUpperCase();
      const catalog = await this.orgTypes.resolve(industry);
      const typeRow = await this.orgTypes.findTypeRow(industry);
      const settings = {
        ...(await this.orgTypes.settingsForSlug(industry)),
        orgSetup: dto.setup ?? {},
      };
      const code = dto.organizationCode?.trim() || slugCodeFromName(dto.organizationName);
      const existingOrg = await this.prisma.organization.findUnique({ where: { code } });
      if (existingOrg) throw new ConflictException('An organization with this code already exists');

      const existingUser = await this.prisma.user.findUnique({ where: { email: dto.ownerEmail } });
      if (existingUser) throw new ConflictException('An account with this email already exists');

      const passwordHash = await bcrypt.hash(dto.ownerPassword, BCRYPT_ROUNDS);
      const joinCode = await this.uniqueJoinCode();

      const result = await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: {
            name: dto.organizationName,
            code,
            joinCode,
            industry: catalog.id,
            organizationTypeId: typeRow?.id,
            state: dto.state,
            district: dto.district,
            contactName: dto.contactName,
            phone: dto.phone,
            email: dto.organizationEmail,
            address: dto.address,
            settings: settings as unknown as Prisma.InputJsonValue,
            status: 'ACTIVE',
          },
        });

        const user = await tx.user.create({
          data: {
            email: dto.ownerEmail,
            passwordHash,
            role: UserRole.OWNER,
            orgStaff: {
              create: {
                name: dto.ownerName,
                phone: dto.ownerPhone,
                organizationId: organization.id,
                orgRole: 'OWNER',
              },
            },
          },
        });

        return { organization, user };
      });

      const templates = catalog.defaultDepartments;
      if (templates.length > 0) {
        await this.prisma.department.createMany({
          data: templates.map((t, i) => ({
            organizationId: result.organization.id,
            name: t.name,
            slug: t.slug,
            description: t.description,
            isDefault: i === 0,
          })),
        });
      }

      return this.issueTokens(
        result.user.id,
        result.user.email,
        result.user.role,
        result.organization.id,
      );
    });
  }

  private async organizationForJoinCode(joinCode?: string): Promise<string | null> {
    if (!joinCode) return null;
    const organization = await this.prisma.organization.findUnique({
      where: { joinCode: joinCode.trim().toUpperCase() },
    });
    if (!organization || organization.status !== 'ACTIVE') {
      throw new BadRequestException('Join code is invalid or the organization is not active');
    }
    return organization.id;
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.bypassRls(() =>
      this.prisma.user.findUnique({
        where: { email: dto.email },
        include: { member: true, orgStaff: true },
      }),
    );
    await this.checkPassword(dto.email, dto.password, user);
    return this.signIn(user!);
  }

  /** Throws unless the password is right. Counts wrong tries per account, for every way of signing in. */
  private async checkPassword(email: string, password: string, user: UserWithProfile | null) {
    const failedKey = failedLoginKey(email);
    const failures = Number((await this.redis.get(failedKey)) ?? '0');
    if (failures >= MAX_FAILED_LOGINS) {
      const minutes = Math.max(1, Math.ceil((await this.redis.ttl(failedKey)) / 60));
      throw new HttpException(
        `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Hash outside the transaction: a pooled DB connection is not held while bcrypt runs.
    const passwordValid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !passwordValid) {
      await this.redis.incr(failedKey, FAILED_LOGIN_WINDOW_SECONDS);
      throw new UnauthorizedException('Invalid email or password');
    }
    if (failures > 0) await this.redis.del(failedKey);
  }

  /**
   * "Continue with Google". Sign-up never checks that people own their email address, so a matching
   * email is not proof enough: an existing account is connected only with its password.
   */
  async loginWithGoogle(dto: GoogleLoginDto) {
    const profile = await this.google.verify(dto.idToken);
    const include = { member: true, orgStaff: true } as const;

    const connected = await this.prisma.bypassRls(() =>
      this.prisma.user.findUnique({ where: { googleId: profile.googleId }, include }),
    );
    if (connected) {
      this.refuseSupport(connected);
      return this.signIn(connected);
    }

    const sameEmail = await this.prisma.bypassRls(() =>
      this.prisma.user.findMany({ where: { email: { equals: profile.email, mode: 'insensitive' } }, include }),
    );
    // Case-insensitive matching treats "_" as a wildcard, so compare again here.
    const existing = sameEmail.find((user) => user.email.toLowerCase() === profile.email);
    if (existing) {
      this.refuseSupport(existing);
      if (existing.googleId) {
        throw new ConflictException('This account is connected to a different Google account. Sign in with your password.');
      }
      if (!dto.password) {
        throw new ConflictException({
          code: 'GOOGLE_PASSWORD_NEEDED',
          message: 'You already have a Sayaa account with this email. Enter its password once to connect Google.',
        });
      }
      await this.checkPassword(existing.email, dto.password, existing);
      // Sign in first: a deactivated or suspended account must not get connected.
      const session = await this.signIn(existing);
      await this.prisma.bypassRls(() =>
        this.prisma.user.update({ where: { id: existing.id }, data: { googleId: profile.googleId } }),
      );
      return session;
    }

    if (!dto.createAccount) {
      throw new NotFoundException({
        code: 'GOOGLE_NO_ACCOUNT',
        message: `There is no Sayaa account for ${profile.email} yet.`,
      });
    }
    return this.registerWithGoogle(profile, dto.joinCode);
  }

  private async registerWithGoogle(profile: GoogleProfile, joinCode?: string) {
    // Nobody knows this password. "Forgot password" can set a real one later.
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
    return this.prisma.bypassRls(async () => {
      const organizationId = await this.organizationForJoinCode(joinCode);
      const user = await this.prisma.user.create({
        data: {
          email: profile.email,
          googleId: profile.googleId,
          passwordHash,
          role: UserRole.MEMBER,
          member: { create: { name: profile.name, organizationId } },
        },
      });
      return this.issueTokens(user.id, user.email, user.role, organizationId);
    });
  }

  /** Support can open every organization, so it always needs its own password. */
  private refuseSupport(user: { role: UserRole }) {
    if (user.role === UserRole.SUPPORT) {
      throw new UnauthorizedException('Support accounts sign in with their password.');
    }
  }

  private async signIn(user: UserWithProfile) {
    if (!user.isActive) throw new UnauthorizedException('This account has been deactivated');

    const organizationId = user.member?.organizationId ?? user.orgStaff?.organizationId ?? null;
    if (organizationId) {
      const organization = await this.prisma.bypassRls(() =>
        this.prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true } }),
      );
      if (!organization || organization.status !== 'ACTIVE') {
        throw new UnauthorizedException('This organization account has been suspended');
      }
    }

    const effectiveRole = effectiveOrgUserRole(user.role, user.orgStaff?.orgRole);
    return this.issueTokens(user.id, user.email, effectiveRole, organizationId);
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.bypassRls(() =>
      this.prisma.user.findUnique({ where: { id: payload.sub }, include: { orgStaff: true, member: true } }),
    );
    if (!user || !user.isActive) throw new UnauthorizedException('Account no longer active');

    const organizationId = user.role === UserRole.SUPPORT
      ? payload.organizationId ?? payload.collegeId ?? null
      : user.member?.organizationId ?? user.orgStaff?.organizationId ?? null;
    if (organizationId) {
      const organization = await this.prisma.bypassRls(() =>
        this.prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true } }),
      );
      if (!organization || organization.status !== 'ACTIVE') {
        throw new UnauthorizedException('This organization account has been suspended');
      }
    }
    const effectiveRole = effectiveOrgUserRole(user.role, user.orgStaff?.orgRole);
    return this.issueTokens(user.id, user.email, effectiveRole, organizationId);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.bypassRls(() => this.prisma.user.findUnique({ where: { email: dto.email } }));
    if (user && user.isActive) {
      // Not awaited: a slower answer would tell a stranger that this email has an account.
      this.sendResetLink(user).catch((err: Error) => this.logger.error(`Password reset failed: ${err.message}`));
    }
    return { message: 'If that email has an account, a reset link is on its way.' };
  }

  private async sendResetLink(user: { id: string; email: string; role: UserRole }) {
    const sent = await this.redis.incr(`reset-email:${user.id}`, RESET_TOKEN_TTL_MS / 1000);
    if (sent > MAX_RESET_EMAILS) return;

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });
    await this.mail.send({
      to: user.email,
      subject: 'Reset your Sayaa password',
      content: {
        heading: 'Reset your password',
        paragraphs: ['We got a request to reset the password of your Sayaa account.'],
        button: { label: 'Choose a new password', url: this.buildResetLink(user.role, rawToken) },
        note: "This link works once, for 1 hour. If you didn't ask for it, you can ignore this email.",
      },
    });
  }

  /** Tells the owner of the account, in case somebody else changed it. */
  private sendPasswordChanged(email: string) {
    void this.mail.send({
      to: email,
      subject: 'Your Sayaa password was changed',
      content: {
        heading: 'Your password was changed',
        paragraphs: [
          'The password of your Sayaa account was just changed.',
          `If this was not you, reset your password now and write to ${this.configService.get<string>('SUPPORT_EMAIL')}.`,
        ],
      },
    });
  }

  private buildResetLink(role: JwtPayload['role'], token: string): string {
    // Members get the web page too: mail apps such as Gmail don't open links that start with an app's own scheme.
    const base = (this.configService.get<string>('ADMIN_PORTAL_URL') ?? '').replace(/\/$/, '');
    return `${base}/reset-password?token=${token}${role === UserRole.MEMBER ? '&from=app' : ''}`;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = createHash('sha256').update(dto.token).digest('hex');
    const record = await this.prisma.bypassRls(() =>
      this.prisma.passwordResetToken.findUnique({ where: { tokenHash } }),
    );

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('This reset link is invalid or has expired.');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const user = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) throw new BadRequestException('This reset link is invalid or has expired.');
      const updated = await tx.user.update({ where: { id: record.userId }, data: { passwordHash }, select: { email: true } });
      await tx.passwordResetToken.deleteMany({
        where: { userId: record.userId, usedAt: null, id: { not: record.id } },
      });
      return updated;
    });
    // Too many wrong guesses may be why they came here, so let them sign in straight away.
    await this.redis.del(failedLoginKey(user.email));
    this.sendPasswordChanged(user.email);

    return { message: 'Your password has been updated. You can now sign in.' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    this.sendPasswordChanged(user.email);
    return { success: true };
  }

  async me(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        member: { include: { organization: { select: { id: true, name: true, code: true, industry: true, joinCode: false, settings: true } } } },
        orgStaff: { include: { organization: true } },
      },
    });
  }

  async enterOrganizationAsSupport(userId: string, organizationId: string, ipAddress?: string) {
    const organization = await this.prisma.bypassRls(() =>
      this.prisma.organization.findUnique({ where: { id: organizationId } }),
    );
    if (!organization) throw new BadRequestException('Organization not found');

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.role !== UserRole.SUPPORT) throw new UnauthorizedException();

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        organizationId,
        action: 'SUPPORT_ORG_ACCESS',
        entityType: 'Organization',
        entityId: organizationId,
        metadata: { reason: 'support_enter' },
        ipAddress: ipAddress ?? null,
      },
    });

    return this.issueTokens(user.id, user.email, user.role, organizationId);
  }

  async leaveOrganizationAsSupport(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.role !== UserRole.SUPPORT) throw new UnauthorizedException();
    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'SUPPORT_ORG_LEAVE',
        entityType: 'Organization',
        metadata: { reason: 'support_leave' },
      },
    });
    return this.issueTokens(user.id, user.email, user.role, null);
  }

  async updateProfile(userId: string, dto: { name?: string; phone?: string }) {
    const staff = await this.prisma.orgStaff.findUnique({ where: { userId } });
    if (!staff) return { success: true };
    await this.prisma.orgStaff.update({
      where: { userId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      },
    });
    return this.me(userId);
  }

  private async uniqueJoinCode(): Promise<string> {
    for (let i = 0; i < 8; i++) {
      const code = generateJoinCode(8);
      const taken = await this.prisma.organization.findUnique({ where: { joinCode: code } });
      if (!taken) return code;
    }
    return generateJoinCode(10);
  }

  private async issueTokens(
    userId: string,
    email: string,
    role: JwtPayload['role'],
    organizationId: string | null,
  ) {
    let memberId: string | null = null;
    let orgStaffId: string | null = null;

    if (role === UserRole.MEMBER) {
      const member = await this.prisma.bypassRls(() =>
        this.prisma.member.findUnique({ where: { userId }, select: { id: true } }),
      );
      memberId = member?.id ?? null;
    } else if (role === UserRole.STAFF || role === UserRole.ADMIN || role === UserRole.OWNER) {
      const staff = await this.prisma.bypassRls(() =>
        this.prisma.orgStaff.findUnique({ where: { userId }, select: { id: true } }),
      );
      orgStaffId = staff?.id ?? null;
    }

    const payload: JwtPayload = {
      sub: userId,
      email,
      role,
      organizationId,
      collegeId: organizationId,
      memberId,
      orgStaffId,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') as JwtSignOptions['expiresIn'],
    });
    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') as JwtSignOptions['expiresIn'],
    });

    return {
      accessToken,
      refreshToken,
      user: { id: userId, email, role, organizationId, collegeId: organizationId, memberId, orgStaffId },
    };
  }
}
