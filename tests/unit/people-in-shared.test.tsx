// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { copyText } from '../../components/people-in/copy';
import { useDraftOf } from '../../components/po/links/logic';
import { ghostOf } from '../../components/po/links/motion';
import { OFFERS } from '../../components/po/links/showcase/samples';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('what adding people changed in the parts it shares with the registration links page', () => {
  it('a copy that fades away never takes the mark off the real choice', () => {
    document.body.innerHTML =
      '<div id="into"><div id="el"><input type="radio" name="pay" id="a"><input type="radio" name="pay" id="b" checked></div></div>';
    const real = document.querySelector<HTMLInputElement>('#b')!;
    const ghost = ghostOf(
      document.querySelector<HTMLElement>('#el'),
      document.querySelector<HTMLElement>('#into'),
    );
    Element.prototype.animate = vi.fn(
      () => ({ finished: Promise.resolve() }) as unknown as Animation,
    );
    ghost?.([{ opacity: 1 }, { opacity: 0 }], { duration: 1 });
    expect(real.checked).toBe(true);
    for (const x of document.querySelectorAll('.lrs-ghost input'))
      expect([x.getAttribute('name'), x.id]).toEqual([null, '']);
  });

  it('a draft is made from the packages it is given: price, payments, and one taken off sale leaves the choice open', () => {
    let d!: ReturnType<typeof useDraftOf>;
    const Probe = ({ offers }: { offers: typeof OFFERS }) => {
      d = useDraftOf({ offers, canSplit: true });
      return null;
    };
    const root = createRoot(
      document.body.appendChild(document.createElement('div')),
    );
    act(() => root.render(createElement(Probe, { offers: OFFERS })));
    expect(d.offer).toBeNull();
    const o = OFFERS[0]!;
    act(() => d.pick(o.versionId));
    expect(d.offer?.versionId).toBe(o.versionId);
    expect(d.terms()).toBeNull();
    expect(d.plan.parts.map((p) => String(p.amount))).toEqual([o.priceMinor]);
    act(() =>
      root.render(createElement(Probe, { offers: OFFERS.slice(1) as never })),
    );
    expect(d.offer?.versionId).not.toBe(o.versionId);
    act(() => root.unmount());
  });
});

describe('copying', () => {
  const clip = (writeText?: () => Promise<void>) =>
    Object.defineProperty(navigator, 'clipboard', {
      value: writeText && { writeText },
      configurable: true,
    });
  it('is true only when the browser took it', async () => {
    clip(() => Promise.resolve());
    expect(await copyText('a')).toBe(true);
    const old = vi.fn(() => true);
    document.execCommand = old;
    /* It says yes, but no copy event came: not confirmed. */
    clip(() => Promise.reject(new Error('no')));
    expect(await copyText('a')).toBe(false);
    clip(undefined);
    expect(await copyText('a')).toBe(false);
    expect(old).toHaveBeenCalledTimes(2);
    expect(document.querySelector('textarea')).toBeNull();
  });
  it('takes the older way when that one works', async () => {
    clip(undefined);
    document.execCommand = () => {
      const e = new Event('copy', { cancelable: true });
      const set = vi.fn();
      Object.assign(e, { clipboardData: { setData: set } });
      document.dispatchEvent(e);
      expect(set).toHaveBeenCalledWith('text/plain', 'a');
      return true;
    };
    expect(await copyText('a')).toBe(true);
  });
});
