// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { newDay } from '../../../components/workout-lab/actions';
import { Start } from '../../../components/workout-lab/Lab';
import {
  createLab,
  LabContext,
  useLab,
  type Lab,
  type Locale,
} from '../../../components/workout-lab/store';
import { unsaved } from '../../../components/workout-lab/Template';
import { AddDay } from '../../../components/workout-lab/Week';
import { WritingLine } from '../../../components/workout-lab/Write';
import { NOBODY, type Version } from '../../../components/workout-lab/client';
import { checkProgram } from '../../../lib/workout-lab/diff';
import {
  addDay,
  addItems,
  blankDay,
  settled,
  untouched,
} from '../../../lib/workout-lab/ops';
import type { Item, Program } from '../../../lib/workout-lab/types';

const EMPTY: Program = { note: '', days: [] };
const item: Item = {
  id: 'i1',
  ex: 'x',
  reps: null,
  seconds: null,
  rir: null,
  rest: null,
  note: '',
  alts: [],
  sets: [],
};
const lab = (locale: Locale, program = EMPTY, versions: Version[] = []) =>
  createLab(
    {
      client: NOBODY,
      template: true,
      name: '',
      program,
      versions,
      planId: 'new',
      shelf: [],
    },
    'test',
    locale,
  );

/* The page as the lab puts it together: the start page until there is a day, then the line of the open day. */
function Page() {
  const day = useLab(
    (s) => s.program.days.find((d) => d.id === s.dayId) ?? null,
  );
  const any = useLab((s) => s.program.days.length > 0);
  return any ? (
    <div className="ec">
      <AddDay />
      {day?.kind === 'session' && <WritingLine key={day.id} day={day} />}
    </div>
  ) : (
    <Start />
  );
}

describe('the first thing after a new day is its first exercise', () => {
  let root: Root, host: HTMLDivElement;
  const show = async (l: Lab) => {
    await act(async () =>
      root.render(
        <LabContext.Provider value={l}>
          <Page />
        </LabContext.Provider>,
      ),
    );
  };
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Element.prototype.scrollIntoView = () => undefined;
    Element.prototype.hasPointerCapture = () => false;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
  const writing = () =>
    document.activeElement?.matches('[data-write]') ?? false;

  it.each(['ar', 'en'] as const)(
    'has the focus before the click is over (%s)',
    async (locale) => {
      const l = lab(locale);
      await show(l);
      const go = host.querySelector<HTMLButtonElement>('.ec-go')!;
      let at = false;
      await act(async () => {
        go.click();
        at = writing();
      });
      expect(at).toBe(true);
      expect(writing()).toBe(true);
    },
  );

  it('does the same for a day added later from the menu, and gives nothing back to the menu button', async () => {
    const l = lab('en', addDay(EMPTY, { ...blankDay('session'), title: 'A' }));
    await show(l);
    const button = host.querySelector<HTMLButtonElement>('.ec-add-day')!;
    button.focus();
    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    const entry = document.querySelector<HTMLElement>('[role="menuitem"]')!;
    await act(async () => entry.click());
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(l.get().program.days).toHaveLength(2);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(writing()).toBe(true);
  });

  it('leaves the focus alone for a rest day', async () => {
    const l = lab('en', addDay(EMPTY, blankDay('session')));
    await show(l);
    await act(async () => newDay(l, 'rest'));
    expect(l.get().ask).toBeNull();
    expect(writing()).toBe(false);
  });
});

describe('a day that was only opened is not kept', () => {
  const one = addDay(EMPTY, blankDay('session'));
  const first = (patch: object): Program => ({
    ...one,
    days: [{ ...one.days[0]!, ...patch }],
  });
  const saved = (program: Program): Version => ({
    v: 1,
    when: { ar: '', en: '' },
    name: '',
    program,
  });

  it('stores the program without it, and changes nothing else', () => {
    expect(untouched(one)).toBe(true);
    expect(settled(one).days).toEqual([]);
    expect(settled(EMPTY)).toBe(EMPTY);
  });
  it('keeps every incomplete draft the coach meant', () => {
    const second = addDay(one, blankDay('session'));
    for (const p of [
      first({ title: 'Push' }),
      first({ note: 'Slow' }),
      first({ kind: 'rest' }),
      { ...one, note: 'For beginners' },
      second,
      addItems(one, one.days[0]!.id, [item]),
    ])
      expect(settled(p)).toBe(p);
  });
  it('asks nothing on the way out of a page that was only opened', () => {
    expect(unsaved(lab('en', one).get())).toBe(0);
    expect(unsaved(lab('en', one, [saved(EMPTY)]).get())).toBe(0);
    expect(unsaved(lab('en', EMPTY, [saved(one)]).get())).toBe(0);
    expect(unsaved(lab('en', first({ title: 'Push' })).get())).toBe(1);
    expect(
      unsaved(lab('en', first({ title: 'Push' }), [saved(EMPTY)]).get()),
    ).toBeGreaterThan(0);
  });
  it('still refuses to publish an empty training day', () => {
    expect(checkProgram(one).stops.map((s) => s.kind)).toContain('empty_day');
    expect(
      checkProgram(first({ title: 'Push' })).stops.map((s) => s.kind),
    ).toContain('empty_day');
    expect(checkProgram(settled(one)).stops.map((s) => s.kind)).toContain(
      'no_days',
    );
  });
});
