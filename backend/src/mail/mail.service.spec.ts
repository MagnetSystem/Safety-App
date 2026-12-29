import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

const mail = {
  to: 'a@b.co',
  replyTo: 'c@d.co',
  subject: 'Hello\r\nBcc: x@y.co',
  content: {
    heading: 'Hi',
    paragraphs: ['<img src=x>\nline two'],
    button: { label: 'Open', url: 'https://x.co/?token=secret&from=app' },
  },
};

describe('MailService', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  const withEnv = (env: Record<string, string>) =>
    new MailService(
      new ConfigService({
        MAIL_FROM: 'Sayaa <no-reply@sayaa.in>',
        ADMIN_PORTAL_URL: 'https://admin.sayaa.in',
        SUPPORT_EMAIL: 'help@b.co',
        ...env,
      }),
    );

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => jest.restoreAllMocks());

  it('sends through Resend with the reply address, and escapes what people typed', async () => {
    fetchMock.mockResolvedValue(new Response('{"id":"1"}'));
    await expect(withEnv({ RESEND_API_KEY: 're_1' }).send(mail)).resolves.toBe(
      true,
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init!.headers).toMatchObject({ Authorization: 'Bearer re_1' });
    const body = JSON.parse(init!.body as string) as Record<string, string>;
    expect(body).toMatchObject({
      from: 'Sayaa <no-reply@sayaa.in>',
      to: 'a@b.co',
      reply_to: 'c@d.co',
      subject: 'Hello Bcc: x@y.co',
    });
    expect(body.html).toContain('&lt;img src=x&gt;<br>line two');
    expect(body.html).not.toContain('<img src=x');
    expect(body.text).toContain('https://x.co/?token=secret&from=app');
  });

  it('says so when Resend refuses or cannot be reached', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('domain is not verified', { status: 403 }),
    );
    await expect(withEnv({ RESEND_API_KEY: 're_1' }).send(mail)).resolves.toBe(
      false,
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('domain is not verified'),
    );
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(withEnv({ RESEND_API_KEY: 're_1' }).send(mail)).resolves.toBe(
      false,
    );
  });

  it('never writes a reset link to the live logs', async () => {
    await expect(withEnv({ NODE_ENV: 'production' }).send(mail)).resolves.toBe(
      false,
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
    await withEnv({ NODE_ENV: 'development' }).send(mail);
    expect(JSON.stringify(warn.mock.calls)).toContain('secret');
  });
});
