import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import type { Mail } from '../mail/mail.service';
import { RedisService } from '../redis/redis.service';
import { SupportService } from './support.service';

describe('SupportService.contact', () => {
  const user = {
    id: 'u1',
    email: 'a@b.co',
    role: UserRole.MEMBER,
    organizationId: 'o1',
    collegeId: 'o1',
  };
  let send: jest.Mock<Promise<boolean>, [Mail]>;
  let service: SupportService;
  const supportReceived = jest.fn();

  beforeEach(() => {
    supportReceived.mockClear();
    send = jest.fn<Promise<boolean>, [Mail]>().mockResolvedValue(true);
    const prisma = {
      organization: {
        findUnique: jest.fn().mockResolvedValue({ name: 'Test College' }),
      },
    };
    service = new SupportService(
      prisma as never,
      { send } as never,
      { supportReceived } as never,
      new RedisService(new ConfigService({})),
      new ConfigService({ SUPPORT_EMAIL: 'help@b.co' }),
    );
  });

  it('emails support, with replies going to the person who wrote', async () => {
    await service.contact(user, { message: 'I need help', caseCode: 'INC-7' });
    expect(supportReceived).toHaveBeenCalledWith('a@b.co');
    const mail = send.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: 'help@b.co',
      replyTo: 'a@b.co',
      subject: 'Conversation reported (case INC-7)',
    });
    expect(mail.content.paragraphs.join('\n')).toMatch(
      /I need help[\s\S]*Test College[\s\S]*INC-7/,
    );
  });

  it('reports a failure instead of pretending it was sent', async () => {
    send.mockResolvedValue(false);
    await expect(
      service.contact(user, { message: 'I need help' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(supportReceived).not.toHaveBeenCalled();
  });

  it('allows 5 messages an hour', async () => {
    for (let i = 0; i < 5; i++)
      await service.contact(user, { message: 'I need help' });
    await expect(
      service.contact(user, { message: 'I need help' }),
    ).rejects.toMatchObject({ status: 429 });
    expect(send).toHaveBeenCalledTimes(5);
  });
});
