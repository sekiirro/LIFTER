// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sample } from '../../components/home/day/samples';
import { Roll } from '../../components/home/light/bits';
import { Days, DayKey } from '../../components/home/light/Days';
import { LightContext, type Decide } from '../../components/home/light/decide';
import { Head } from '../../components/home/light/Head';
import { Packs } from '../../components/home/light/Packs';
import { Team } from '../../components/home/light/Team';
import { Week } from '../../components/home/light/Week';
import { lightWords } from '../../components/home/light/words';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

beforeAll(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  window.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});
afterEach(cleanup);

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
/** What the eye reads on a button: no hidden words, no signs and no rolling digits, which repeat the number. */
const seen = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('.hm-sr, [aria-hidden]').forEach((x) => x.remove());
  return flat(copy.textContent ?? '');
};
const day = {
  value: null,
  onPick: () => {},
  today: '2026-12-29',
  marked: '2026-12-28',
  mark: 'Signed up',
  label: 'When did it come?',
};
const Light = ({
  locale,
  children,
}: {
  locale: 'en' | 'ar';
  children: ReactNode;
}) => (
  <LightContext value={{ locale, t: lightWords(locale), to: (x) => x }}>
    {children}
  </LightContext>
);

/* WCAG 2.5.3: whoever says the words on a button must reach that button. A name of its own hides them. */
it('says a rolling number once', () => {
  const { container } = render(<Roll n={1319} />);
  const copy = container.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden=true]').forEach((x) => x.remove());
  expect(flat(copy.textContent ?? '')).toBe('1,319');
});

describe.each(['en', 'ar'] as const)(
  'what Home’s buttons are called (%s)',
  (locale) => {
    it.each([
      [
        'the two figures',
        '.hm-fig',
        2,
        (d: ReturnType<typeof sample>) => (
          <Head
            d={
              { day: d, asking: false, again: async () => {} } as never as Pick<
                Decide,
                'day' | 'asking' | 'again'
              >
            }
          />
        ),
      ],
      [
        'the coaches',
        '.hm-coach',
        2,
        (d: ReturnType<typeof sample>) => (
          <Team
            team={d.team!}
            ws="g"
            kept={{ notes: new Map() } as never}
            onLeave={() => {}}
          />
        ),
      ],
      [
        'the packages',
        '.hm-packs li > button',
        2,
        (d: ReturnType<typeof sample>) => (
          <Packs
            packs={d.packs!}
            total={d.total!}
            ws="g"
            kept={{ notes: new Map() } as never}
          />
        ),
      ],
      [
        'the week’s days',
        '.hm-cols > button',
        7,
        (d: ReturnType<typeof sample>) => (
          <Week
            ends={d.ends!}
            ws="g"
            kept={{ notes: new Map() } as never}
            onLeave={() => {}}
          />
        ),
      ],
      ['the days', '.hm-days > button', 4, () => <Days {...day} />],
      [
        'one person’s day',
        '.hm-key > button',
        1,
        () => <DayKey {...day} about="Mona Ali" onClear={() => {}} />,
      ],
    ] as const)('%s keep the words on them', (_n, on, least, make) => {
      const { container } = render(
        <Light locale={locale}>{make(sample('busy'))}</Light>,
      );
      const all = [...container.querySelectorAll(on)];
      expect(all.length).toBeGreaterThanOrEqual(least);
      for (const el of all) {
        expect(el.getAttribute('aria-label'), seen(el)).toBeNull();
        expect(el.getAttribute('aria-labelledby'), seen(el)).toBeNull();
        expect(seen(el)).not.toBe('');
      }
    });
  },
);
