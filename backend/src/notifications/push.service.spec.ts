import { Logger } from '@nestjs/common';
import { PushService } from './push.service';

const token = (n: number | string) => `ExponentPushToken[${n}]`;
const payload = { title: 'SOS', body: 'Help needed' };
const reply = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
});

describe('PushService.sendToTokens', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;
  let deleteMany: jest.Mock;
  let service: PushService;

  const sentBatches = () =>
    fetchMock.mock.calls.map(([, init]: [string, { body: string }]) =>
      (JSON.parse(init.body) as { to: string }[]).map((message) => message.to),
    );
  const accept = (init: { body: string }) =>
    reply(200, {
      data: (JSON.parse(init.body) as unknown[]).map(() => ({ status: 'ok' })),
    });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchMock = jest.fn((_url: string, init: { body: string }) =>
      Promise.resolve(accept(init)),
    );
    global.fetch = fetchMock as never;
    deleteMany = jest.fn().mockResolvedValue({ count: 1 });
    service = new PushService({ pushToken: { deleteMany } } as never);
  });

  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('sends nothing when there are no Expo tokens', async () => {
    await service.sendToTokens(['something-else'], payload);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the channel the app sets up, so a closed app still pops up', async () => {
    await service.sendToTokens([token(1)], payload);
    const [[, init]] = fetchMock.mock.calls as [[string, { body: string }]];
    expect(JSON.parse(init.body)).toEqual([
      expect.objectContaining({ channelId: 'default', priority: 'high' }),
    ]);
  });

  it('sends at most 100 per request and reaches everyone', async () => {
    const tokens = Array.from({ length: 250 }, (_, i) => token(i));
    await service.sendToTokens(tokens, payload);
    expect(sentBatches().map((batch) => batch.length)).toEqual([100, 100, 50]);
    expect(sentBatches().flat()).toEqual(tokens);
  });

  it('still sends the other batches when one fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await service.sendToTokens(
      Array.from({ length: 150 }, (_, i) => token(i)),
      payload,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends again per project when phones come from two Expo projects', async () => {
    const details = {
      '@old/student-safety': [token('old')],
      '@new/sayaa': [token('a'), token('b')],
    };
    fetchMock.mockResolvedValueOnce(
      reply(400, {
        errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', details }],
      }),
    );
    await service.sendToTokens(
      [token('a'), token('old'), token('b'), token('unlisted')],
      payload,
    );
    expect(sentBatches().slice(1)).toEqual([
      [token('old')],
      [token('a'), token('b')],
      [token('unlisted')],
    ]);
  });

  it('does not keep splitting if Expo refuses again', async () => {
    fetchMock.mockResolvedValue(
      reply(400, { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS' }] }),
    );
    await service.sendToTokens([token('a'), token('b')], payload);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('removes only the phones Expo says are gone, in any batch', async () => {
    const tokens = Array.from({ length: 101 }, (_, i) => token(i));
    fetchMock.mockImplementation((_url: string, init: { body: string }) => {
      const batch = JSON.parse(init.body) as { to: string }[];
      const data = batch.map(({ to }) =>
        to === token(100)
          ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok' },
      );
      return Promise.resolve(reply(200, { data }));
    });
    await service.sendToTokens(tokens, payload);
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { token: { in: [token(100)] } },
    });
  });
});
