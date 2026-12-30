import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { createHash } from 'crypto';
import type { Mail } from '../mail/mail.service';
import { EmailsService } from '../mail/emails.service';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('AuthService password reset', () => {
  let user: {
    id: string;
    email: string;
    role: UserRole;
    isActive: boolean;
  } | null;
  let tokens: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt: Date | null;
  }[];
  let send: jest.Mock<Promise<boolean>, [Mail]>;
  let redis: RedisService;
  let service: AuthService;
  const updateUser = jest.fn().mockResolvedValue({ email: 'a@b.co' });

  beforeEach(() => {
    user = { id: 'u1', email: 'a@b.co', role: UserRole.MEMBER, isActive: true };
    tokens = [];
    send = jest.fn<Promise<boolean>, [Mail]>().mockResolvedValue(true);
    const prisma = {
      bypassRls: (fn: () => unknown) => fn(),
      $transaction: (fn: (tx: unknown) => unknown) => fn(prisma),
      user: { findUnique: () => Promise.resolve(user), update: updateUser },
      passwordResetToken: {
        create: ({ data }: { data: (typeof tokens)[number] }) =>
          Promise.resolve(
            tokens.push({ ...data, id: `t${tokens.length}`, usedAt: null }),
          ),
        findUnique: ({ where }: { where: { tokenHash: string } }) =>
          Promise.resolve(
            tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
          ),
        updateMany: ({ where }: { where: { id: string } }) => {
          const token = tokens.find((t) => t.id === where.id && !t.usedAt);
          if (token) token.usedAt = new Date();
          return Promise.resolve({ count: token ? 1 : 0 });
        },
        deleteMany: () => Promise.resolve({ count: 0 }),
      },
    };
    const config = new ConfigService({
      ADMIN_PORTAL_URL: 'https://admin.sayaa.in/',
      SUPPORT_EMAIL: 'help@b.co',
    });
    redis = new RedisService(new ConfigService({}));
    service = new AuthService(
      prisma as never,
      {} as never,
      config,
      new EmailsService({ send } as never, prisma as never, config),
      {} as never,
      redis,
      {} as never,
      {} as never,
    );
  });

  const askForLink = async () => {
    const answer = await service.forgotPassword({ email: 'a@b.co' });
    await settle();
    return answer;
  };
  const tokenIn = (mail: Mail) =>
    new URL(mail.content.button!.url).searchParams.get('token')!;

  it('emails members a web link, not an app link, and stores only the hash', async () => {
    await askForLink();
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe('a@b.co');
    expect(mail.content.button!.url).toMatch(
      /^https:\/\/admin\.sayaa\.in\/reset-password\?token=[0-9a-f]{64}&from=app$/,
    );
    expect(tokens[0].tokenHash).toBe(
      createHash('sha256').update(tokenIn(mail)).digest('hex'),
    );
  });

  it('gives the same answer for an unknown email, and sends nothing', async () => {
    const known = await askForLink();
    user = null;
    send.mockClear();
    expect(await askForLink()).toEqual(known);
    expect(send).not.toHaveBeenCalled();
  });

  it('does not wait for the email, so the time taken gives nothing away', async () => {
    send.mockReturnValue(new Promise(() => undefined));
    await expect(
      service.forgotPassword({ email: 'a@b.co' }),
    ).resolves.toBeDefined();
  });

  it('stops after 5 emails in an hour', async () => {
    for (let i = 0; i < 7; i++) await askForLink();
    expect(send).toHaveBeenCalledTimes(5);
  });

  it('changes the password once, unlocks sign-in and tells the owner', async () => {
    await redis.set('login-failed:a@b.co', '10', 900);
    await askForLink();
    const dto = {
      token: tokenIn(send.mock.calls[0][0]),
      newPassword: 'new-password',
    };
    await service.resetPassword(dto);
    expect(updateUser).toHaveBeenCalled();
    expect(await redis.get('login-failed:a@b.co')).toBeNull();
    expect(send.mock.calls[1][0].subject).toBe(
      'Your Sayaa password was changed',
    );
    await expect(service.resetPassword(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
