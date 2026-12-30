import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';
import { GoogleTokenService } from './google-token.service';

const profile = { googleId: 'g1', email: 'jo_e@b.co', name: 'Jo' };
const idToken = 'a-token-from-google-000';

describe('AuthService.loginWithGoogle', () => {
  const welcomeMember = jest.fn();
  const passwordHash = bcrypt.hashSync('correct-password', 4);
  const account = (over = {}) => ({
    id: 'u1',
    email: 'jo_e@b.co',
    googleId: null,
    role: UserRole.MEMBER,
    isActive: true,
    passwordHash,
    member: null,
    orgStaff: null,
    ...over,
  });
  let user: Record<'findUnique' | 'findMany' | 'update' | 'create', jest.Mock>;
  let organization: { findUnique: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    user = {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      create: jest
        .fn()
        .mockImplementation(({ data }: { data: object }) =>
          Promise.resolve({ id: 'new', ...data }),
        ),
    };
    organization = {
      findUnique: jest.fn().mockResolvedValue({ id: 'o1', status: 'ACTIVE' }),
    };
    const prisma = {
      bypassRls: (fn: () => unknown) => fn(),
      user,
      organization,
      member: { findUnique: jest.fn().mockResolvedValue({ id: 'm1' }) },
      orgStaff: { findUnique: jest.fn().mockResolvedValue({ id: 's1' }) },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
    const redis = new RedisService(new ConfigService({}));
    const google = { verify: jest.fn().mockResolvedValue(profile) };
    welcomeMember.mockClear();
    service = new AuthService(
      prisma as never,
      jwt as never,
      { get: () => 'secret' } as never,
      { welcomeMember } as never,
      {} as never,
      redis,
      google as never,
      {} as never,
    );
  });

  it('signs in an account that is already connected', async () => {
    user.findUnique.mockResolvedValue(account({ googleId: 'g1' }));
    await expect(service.loginWithGoogle({ idToken })).resolves.toMatchObject({
      user: { id: 'u1' },
    });
  });

  it('never connects an existing account on a matching email alone', async () => {
    user.findMany.mockResolvedValue([account()]);
    const error = await service
      .loginWithGoogle({ idToken, createAccount: true })
      .catch((e: ConflictException) => e);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'GOOGLE_PASSWORD_NEEDED',
    });
    expect(user.update).not.toHaveBeenCalled();
    expect(user.create).not.toHaveBeenCalled();
  });

  it('connects an existing account once its password is right', async () => {
    user.findMany.mockResolvedValue([account({ email: 'Jo_E@b.co' })]);
    await service.loginWithGoogle({ idToken, password: 'correct-password' });
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { googleId: 'g1' },
    });
  });

  it('does not connect with a wrong password, and pauses after 10 tries', async () => {
    user.findMany.mockResolvedValue([account()]);
    for (let i = 0; i < 10; i++) {
      await expect(
        service.loginWithGoogle({ idToken, password: 'wrong-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    await expect(
      service.loginWithGoogle({ idToken, password: 'correct-password' }),
    ).rejects.toMatchObject({ status: 429 });
    expect(user.update).not.toHaveBeenCalled();
  });

  it('does not connect a deactivated account', async () => {
    user.findMany.mockResolvedValue([account({ isActive: false })]);
    await expect(
      service.loginWithGoogle({ idToken, password: 'correct-password' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(user.update).not.toHaveBeenCalled();
  });

  it('refuses staff of a suspended organization', async () => {
    organization.findUnique.mockResolvedValue({ status: 'SUSPENDED' });
    user.findUnique.mockResolvedValue(
      account({
        googleId: 'g1',
        role: UserRole.STAFF,
        orgStaff: { organizationId: 'o1', orgRole: 'STAFF' },
      }),
    );
    await expect(service.loginWithGoogle({ idToken })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('keeps support accounts on passwords', async () => {
    user.findMany.mockResolvedValue([account({ role: UserRole.SUPPORT })]);
    await expect(
      service.loginWithGoogle({ idToken, password: 'correct-password' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(user.update).not.toHaveBeenCalled();
  });

  it('ignores a different email that only matches through the "_" wildcard', async () => {
    user.findMany.mockResolvedValue([account({ email: 'joxe@b.co' })]);
    await expect(service.loginWithGoogle({ idToken })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates an account only when asked to', async () => {
    await expect(service.loginWithGoogle({ idToken })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(user.create).not.toHaveBeenCalled();
    await service.loginWithGoogle({
      idToken,
      createAccount: true,
      joinCode: 'ab12cd34',
      dateOfBirth: '1990-05-14',
    });
    expect(organization.findUnique).toHaveBeenCalledWith({
      where: { joinCode: 'AB12CD34' },
    });
    const [[created]] = user.create.mock.calls as [[{ data: object }]];
    expect(created.data).toMatchObject({
      email: 'jo_e@b.co',
      googleId: 'g1',
      role: UserRole.MEMBER,
      member: { create: { name: 'Jo', organizationId: 'o1' } },
    });
    expect(welcomeMember).toHaveBeenCalledTimes(1);
  });
});

describe('GoogleTokenService', () => {
  const build = (ids: string) =>
    new GoogleTokenService(new ConfigService({ GOOGLE_CLIENT_IDS: ids }));
  const answer = (payload: object) =>
    jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockImplementation(
        () => Promise.resolve({ getPayload: () => payload }) as never,
      );
  afterEach(() => jest.restoreAllMocks());

  it('is off until client IDs are set', async () => {
    const check = answer({});
    await expect(build(' , ').verify(idToken)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(check).not.toHaveBeenCalled();
  });

  it('accepts only tokens made for our client IDs', async () => {
    const check = answer({
      sub: 'g1',
      email: 'Jo@B.co',
      email_verified: true,
      name: 'Jo',
    });
    await expect(build('web-id, android-id').verify(idToken)).resolves.toEqual({
      googleId: 'g1',
      email: 'jo@b.co',
      name: 'Jo',
    });
    expect(check).toHaveBeenCalledWith({
      idToken,
      audience: ['web-id', 'android-id'],
    });
  });

  it('refuses an email Google has not verified, and a fake token', async () => {
    answer({ sub: 'g1', email: 'jo@b.co', email_verified: false });
    await expect(build('web-id').verify(idToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    jest.restoreAllMocks();
    await expect(
      build('web-id').verify('not.a.realtoken000000000'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
