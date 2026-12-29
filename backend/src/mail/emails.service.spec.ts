import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { EmailsService, safeName } from './emails.service';
import type { Mail } from './mail.service';
import { mailHtml, mailText } from './mail.template';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const brand = { site: 'https://admin.sayaa.in', supportEmail: 'help@b.co' };

describe('EmailsService', () => {
  const send = jest.fn<Promise<boolean>, [Mail]>();
  const create = jest.fn<Promise<unknown>, [{ data: { expiresAt: Date } }]>();
  const emails = new EmailsService(
    { send } as never,
    { passwordResetToken: { create } } as never,
    new ConfigService({ ADMIN_PORTAL_URL: 'https://admin.sayaa.in/' }),
  );
  const last = () => send.mock.calls[send.mock.calls.length - 1][0];
  const text = () => mailText(last().content, brand);

  beforeEach(() => {
    jest.resetAllMocks();
    send.mockResolvedValue(true);
    create.mockResolvedValue({});
  });

  it('welcomes members, and tells people without an organization to add a contact first', () => {
    emails.welcomeMember('a@b.co', 'Asha Rao', 'Test College');
    expect(text()).toMatch(/Hi Asha, .*connected to Test College/);
    emails.welcomeMember('a@b.co', 'Asha Rao', null);
    expect(text()).toContain('add at least one');
    expect(text()).not.toContain('organization');
  });

  it('gives owners their join code', () => {
    emails.welcomeOwner('a@b.co', 'Asha', 'Test College', 'AB12CD34');
    expect(last().subject).toBe('Test College is ready on Sayaa');
    expect(text()).toContain('Join code: AB12CD34');
  });

  it('invites staff with a link that lasts 3 days, and never a password', async () => {
    const user = { id: 'u1', email: 'a@b.co', role: UserRole.STAFF };
    emails.addedToTeam(user, 'Asha', 'Test College');
    await settle();
    const hours =
      (create.mock.calls[0][0].data.expiresAt.getTime() - Date.now()) /
      3_600_000;
    expect(Math.round(hours)).toBe(72);
    expect(last().content.button!.url).toMatch(
      /^https:\/\/admin\.sayaa\.in\/reset-password\?token=[0-9a-f]{64}$/,
    );
  });

  it('never breaks the caller when a link cannot be made', async () => {
    create.mockRejectedValue(new Error('database is down'));
    const logged = jest.spyOn(emails['logger'], 'error').mockImplementation();
    emails.resetPassword({ id: 'u1', email: 'a@b.co', role: UserRole.MEMBER });
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
  });

  it('does not let a made-up name carry a message or a link to a stranger', () => {
    for (const bad of [
      'Win at evil.com',
      'http://evil.co',
      'www.evil',
      '<b>x</b>',
      'a@b.co',
      'x'.repeat(81),
      ' ',
    ]) {
      expect(safeName(bad)).toBeNull();
    }
    for (const good of [
      "St. Mary's College",
      'आशा राव',
      'A. P. J. School (North)',
      'Rao & Sons',
    ]) {
      expect(safeName(good)).toBe(good);
    }
    emails.welcomeMember('a@b.co', 'evil.com/win now', 'Go to evil.com');
    expect(text()).not.toContain('evil');
    expect(text()).toContain('Your account is ready');
  });

  it('escapes everything in the page version', () => {
    const html = mailHtml(
      {
        heading: '<i>',
        paragraphs: ['<script>'],
        code: { label: 'x', value: '"<' },
        steps: [{ title: '<u>', text: '&' }],
      },
      brand,
    );
    expect(html).not.toMatch(/<i>|<script>|<u>/);
  });
});
