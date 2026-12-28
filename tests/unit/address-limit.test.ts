/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { forgiveAddress } from '../../lib/address-limit';

/** Safari's rule: after so many changes it throws. */
function safari(limit: number, error: Error) {
  const seen: string[] = [];
  return {
    seen,
    replaceState: (_: unknown, __: string, url?: string | URL | null) => {
      if (seen.length >= limit) throw error;
      seen.push(String(url));
    },
  };
}

it('keeps the page when Safari has had enough of its address', () => {
  const history = safari(100, new DOMException('100 times', 'SecurityError'));
  forgiveAddress(history);
  for (let i = 0; i < 130; i += 1) history.replaceState(null, '', `?q=${i}`);
  expect(history.seen).toHaveLength(100);
  expect(history.seen.at(-1)).toBe('?q=99');
});

it('hides no other mistake', () => {
  const foreign = safari(0, new DOMException('foreign', 'SecurityError'));
  forgiveAddress(foreign);
  expect(() => foreign.replaceState(null, '', 'https://example.test/')).toThrow(
    'foreign',
  );
  const broken = safari(0, new TypeError('broken'));
  forgiveAddress(broken);
  expect(() => broken.replaceState(null, '', '?q=1')).toThrow('broken');
});
