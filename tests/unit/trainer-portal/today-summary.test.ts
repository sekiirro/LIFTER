import { afterEach, expect, it, vi } from 'vitest';
import { screen } from '../../../components/tp/today/contract-sample';
import { livePort } from '../../../components/tp/today/live-port';
import { dayFrom } from '../../../components/tp/today/read';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const answers = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      vi.setSystemTime(5_000);
      return new Response(JSON.stringify(body), { status });
    }),
  );

it('hands the frame the summary of the same answer, with the moment it was asked', async () => {
  vi.useFakeTimers({ now: 1_000, toFake: ['Date'] });
  const take = vi.fn();
  answers({ ...screen(), summary: { status: 'ok' } });
  await livePort('w1', take).again(dayFrom(screen())!, null);
  expect(take).toHaveBeenCalledExactlyOnceWith({ status: 'ok' }, 1_000);
});
it.each([
  ['no summary', { ...screen(), summary: null }, 200],
  ['an answer that is not whole', { status: 'failed', summary: {} }, 200],
  ['a refusal', { summary: {} }, 403],
])('leaves the frame alone after %s', async (_, body, status) => {
  vi.useFakeTimers({ now: 1_000, toFake: ['Date'] });
  const take = vi.fn();
  answers(body, status);
  await livePort('w1', take).again(dayFrom(screen())!, null);
  expect(take).not.toHaveBeenCalled();
});
