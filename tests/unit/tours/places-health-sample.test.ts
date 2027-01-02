import { describe, expect, it } from 'vitest';
import {
  newTourStep,
  type Tour,
  type TourStep,
} from '../../../lib/platform-owner/releases';
import { TOUR_PAGES } from '../../../lib/platform-owner/tour-pages';
import {
  covered,
  placeTooltip,
  roundRect,
  veilPath,
  visiblePart,
} from '../../../lib/tours/engine';
import {
  canTake,
  likelyMatch,
  stepHealth,
  todo,
  tourHealth,
  type Known,
} from '../../../lib/tours/health';
import {
  canPress,
  MOVED,
  PLACES,
  placeName,
  pressLeadsTo,
} from '../../../lib/tours/places';
import { pageAt, samplePathFor } from '../../../lib/tours/sample';

const step = (part: Partial<TourStep> = {}): TourStep => ({
  ...newTourStep('/home', 'tab-workout'),
  title: { en: 'Your workout', ar: 'تمرينك' },
  ...part,
});
const tour = (steps: TourStep[]): Tour => ({
  id: 't',
  name: 'T',
  portal: 'client',
  steps,
  updatedAt: '2026-12-25T00:00:00.000Z',
});
const page = (census: Record<string, number>): Known => {
  return (portal, path) =>
    portal === 'client' && path === '/home' ? census : null;
};
const HOME = page({ 'tab-workout': 1, 'today-workout': 1, account: 1 });

describe('places a tour can point at', () => {
  it('only waits for presses that move around the app', () => {
    for (const [name, place] of Object.entries(PLACES)) {
      expect(Boolean(place.press && place.holdsActions), name).toBe(false);
      const to = pressLeadsTo(name);
      if (to)
        expect(
          TOUR_PAGES.some((p) => p.path === to),
          name,
        ).toBe(true);
    }
    expect(canPress('tab-workout')).toBe(true);
    expect(canPress('sales-links-create')).toBe(false);
    expect(canPress('tp-requests-answer')).toBe(false);
    expect(canPress('something-new')).toBe(false);
    expect(canPress(null)).toBe(false);
  });

  it('calls an unlisted place by the words on it, cut to one line', () => {
    expect(placeName('x-new-thing', 'en')).toBe('X new thing');
    expect(placeName('x-new-thing', 'en', '  Save \n my plan ')).toBe(
      'Save my plan',
    );
    expect(placeName('x', 'en', 'a'.repeat(90)).length).toBeLessThanOrEqual(40);
  });
});

describe('is a tour still true', () => {
  it('tells a skipped step from one shown in the middle', () => {
    const gone = { anchor: 'tab-old' };
    expect(
      stepHealth(step({ ...gone, optional: true }), 'client', HOME).problem,
    ).toBe('gone_skipped');
    expect(
      stepHealth(step({ ...gone, optional: false }), 'client', HOME).problem,
    ).toBe('gone_middle');
    expect(
      stepHealth(step({ anchor: null }), 'client', HOME).problem,
    ).toBeNull();
  });

  it('believes the open page over the last photograph', () => {
    const seen = { path: '/home', device: 'phone' as const, census: {} };
    expect(
      stepHealth(step({ optional: true }), 'client', HOME).problem,
    ).toBeNull();
    expect(
      stepHealth(step({ optional: true }), 'client', HOME, seen).problem,
    ).toBe('gone_skipped');
  });

  it('says when a page is gone, a name is used twice, or a press is unsafe', () => {
    expect(stepHealth(step({ path: '/gone' }), 'client', HOME).problem).toBe(
      'page_gone',
    );
    expect(
      stepHealth(step(), 'client', page({ 'tab-workout': 2 })).problem,
    ).toBe('twice');
    expect(
      stepHealth(
        step({ anchor: 'today-workout', waitForClick: true }),
        'client',
        HOME,
      ).problem,
    ).toBe('unsafe_press');
    expect(
      stepHealth(step({ waitForClick: true }), 'client', HOME).problem,
    ).toBeNull();
  });

  it('knows a place that one screen size hides', () => {
    const known: Known = (_p, _path, device) => ({
      'tab-workout': device === 'phone' ? 1 : 0,
    });
    expect(stepHealth(step(), 'client', known)).toMatchObject({
      problem: null,
      hiddenOn: ['desktop'],
    });
  });

  it('offers a rename, never one that is already used or unlike it', () => {
    for (const [old, now] of Object.entries(MOVED))
      expect(likelyMatch(old, { [now]: 1 })).toBe(now);
    expect(likelyMatch('today-workout-card', { 'today-workout': 1 })).toBe(
      'today-workout',
    );
    expect(
      likelyMatch('today-workout-card', { 'today-workout': 1 }, [
        'today-workout',
      ]),
    ).toBeNull();
    expect(likelyMatch('today-workout', { account: 1, bell: 1 })).toBeNull();
    expect(
      likelyMatch('tp-checkins-filter', { 'tp-checkins-list': 1 }),
    ).toBeNull();
    // Two names that are just as near: no hint.
    expect(
      likelyMatch('tp-requests-tabs', {
        'tp-requests-tabs-top': 1,
        'tp-requests-tabs-side': 1,
      }),
    ).toBeNull();
  });

  it('lists what is missing and which tours an audience can take', () => {
    expect(todo(tour([]))).toEqual([{ step: null, what: 'steps' }]);
    expect(todo(tour([step({ title: { en: 'A', ar: ' ' } })]))).toEqual([
      { step: 0, what: 'title_ar' },
    ]);
    expect(
      tourHealth(tour([step(), step({ anchor: 'x' })]), HOME),
    ).toMatchObject({ lost: [1], ok: false });
    expect(canTake(null, 'client')).toEqual({ ok: false, reason: 'missing' });
    expect(canTake(tour([]), 'client').ok).toBe(false);
    expect(canTake(tour([step()]), 'trainer')).toEqual({
      ok: false,
      reason: 'wrong_portal',
    });
    expect(canTake(tour([step({ anchor: 'x' })]), 'client', HOME)).toEqual({
      ok: false,
      reason: 'broken',
    });
    expect(canTake(tour([step()]), 'client', HOME)).toEqual({ ok: true });
  });
});

describe('sample pages', () => {
  it('finds the tour page behind a sample address, an old one or a real one', () => {
    for (const p of TOUR_PAGES) {
      expect(pageAt(p.portal, p.preview!)?.path).toBe(p.path);
      expect(pageAt(p.portal, `${p.path}?x=1`)?.path).toBe(p.path);
    }
    expect(pageAt('trainer', '/showcase/trainer/checkins')?.path).toBe(
      '/trainer-check-ins',
    );
    expect(pageAt('client', '/billing')).toBeNull();
  });
  it('asks for one look without touching the viewer’s own', () => {
    expect(
      samplePathFor('client', '/home', { locale: 'ar', theme: 'dark' }),
    ).toMatch(/\?sample-locale=ar&sample-theme=dark$/);
    expect(
      samplePathFor('client', '/nope', { locale: 'ar', theme: 'dark' }),
    ).toBeNull();
  });
});

describe('light and card geometry', () => {
  const VIEW = { width: 390, height: 780 };
  const CARD = { width: 340, height: 180 };
  it('covers as little of a tall target as it can', () => {
    const target = { x: 10, y: 60, width: 370, height: 640 };
    const at = placeTooltip(target, CARD, VIEW, 'auto', false);
    expect(covered(target, at, CARD)).toBeLessThan(CARD.width * CARD.height);
    expect(at.y).toBeGreaterThanOrEqual(12);
    expect(at.y + CARD.height).toBeLessThanOrEqual(768);
  });
  it('leaves the beginning of something as tall as the screen in view', () => {
    const at = placeTooltip(
      { x: 12, y: 75, width: 366, height: 692 },
      CARD,
      VIEW,
      'auto',
      true,
    );
    expect(at).toMatchObject({ side: 'bottom' });
    expect(at.y).toBeGreaterThan(500);
  });
  it('cuts a target to what can be seen of it', () => {
    const t = { x: 0, y: 700, width: 100, height: 200 };
    expect(visiblePart(t, [{ x: 0, y: 0, ...VIEW }])).toEqual({
      x: 0,
      y: 700,
      width: 100,
      height: 80,
    });
    expect(
      visiblePart(t, [{ x: 0, y: 0, width: 390, height: 600 }]),
    ).toBeNull();
  });
  it('never draws a corner larger than half the opening', () => {
    expect(roundRect({ x: 0, y: 0, width: 10, height: 4 }, 40)).toContain(
      'A2 2',
    );
    expect(veilPath(VIEW, { x: 0, y: 0, width: 0, height: 0 }, 8)).toMatch(
      /^M0 0H390V780H0Z/,
    );
  });
});
