import { HttpException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';

describe('AuthService.login', () => {
  const passwordHash = bcrypt.hashSync('correct-password', 4);
  const user = { id: 'u1', email: 'a@b.co', role: UserRole.MEMBER, isActive: true, passwordHash, member: null, orgStaff: null };
  let findUser: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    findUser = jest.fn().mockResolvedValue(user);
    const prisma = {
      bypassRls: (fn: () => unknown) => fn(),
      user: { findUnique: findUser },
      member: { findUnique: jest.fn().mockResolvedValue({ id: 'm1' }) },
      organization: { findUnique: jest.fn() },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
    const config = { get: () => 'secret' };
    const redis = new RedisService(new ConfigService({}));
    service = new AuthService(prisma as never, jwt as never, config as never, {} as never, {} as never, redis, {} as never, {} as never);
  });

  it('signs in with the right password', async () => {
    await expect(service.login({ email: 'a@b.co', password: 'correct-password' })).resolves.toMatchObject({ accessToken: 'token' });
  });

  it('rejects an unknown email with the same error as a wrong password', async () => {
    findUser.mockResolvedValue(null);
    await expect(service.login({ email: 'x@b.co', password: 'whatever-pass' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('pauses the account after 10 wrong passwords, even for the right one', async () => {
    for (let i = 0; i < 10; i++) {
      await expect(service.login({ email: 'a@b.co', password: 'wrong-password' })).rejects.toBeInstanceOf(UnauthorizedException);
    }
    const locked = service.login({ email: 'A@b.co', password: 'correct-password' });
    await expect(locked).rejects.toBeInstanceOf(HttpException);
    await expect(locked).rejects.toMatchObject({ status: 429 });
  });

  it('resets the count after a successful sign-in', async () => {
    for (let i = 0; i < 9; i++) {
      await expect(service.login({ email: 'a@b.co', password: 'wrong-password' })).rejects.toThrow();
    }
    await service.login({ email: 'a@b.co', password: 'correct-password' });
    await expect(service.login({ email: 'a@b.co', password: 'wrong-password' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
