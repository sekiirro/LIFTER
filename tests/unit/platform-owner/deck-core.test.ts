import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  altitude,
  decisionPlace,
  hrefOf,
  placeFrom,
  search,
  type DeckKey,
} from '../../../components/po/deck/core';
import {
  parsePrefs,
  prefsCookie,
  serializePrefs,
} from '../../../components/po/deck/port';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';

const WS = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const at = (url: string, base = '') => {
  const [path = '/', query] = url.split('?');
  return placeFrom(path, new URLSearchParams(query), base);
};

describe('where an address is', () => {
  it.each([
    ['/', 'overview', undefined],
    [`/workspaces/${WS}`, 'home', WS],
    ['/workspaces', 'workspaces', undefined],
    [`/payments?workspace=${WS}`, 'payments', WS],
    ['/reports?workspace=all', 'reports', undefined],
    [`/workforce/strikes?workspace=${WS}`, 'workforce', WS],
    [`/settings?workspace=${WS}`, 'settings', WS],
  ])('%s', (url, key, ws) => {
    expect(at(url)).toMatchObject({ key, ws });
  });

  it('goes back to the address it came from', () => {
    for (const key of [
      'home',
      'clients',
      'payments',
      'packages',
      'forms',
      'leaderboard',
      'nutritionTemplates',
      'settings',
    ] as DeckKey[])
      expect(at(hrefOf({ key, ws: WS }))).toMatchObject({ key, ws: WS });
  });

  it("finds the coaches' work inside Team", () => {
    const href = hrefOf({ key: 'workforce', ws: WS });
    expect(href).toBe(`/team?view=performance&workspace=${WS}`);
    expect(at(href)).toMatchObject({ key: 'people' });
  });

  it('never puts a workspace in the address of a platform page', () => {
    for (const key of ['overview', 'people', 'payroll', 'tours'] as DeckKey[]) {
      expect(altitude(key)).toBe('never');
      expect(hrefOf({ key, ws: WS })).not.toContain(WS);
    }
  });

  it('opens what only one workspace can answer inside one workspace', () => {
    for (const key of [
      'workoutTemplates',
      'nutritionTemplates',
      'packages',
    ] as DeckKey[])
      expect(altitude(key)).toBe('needs');
  });

  it('opens the leaderboard on every workspace, or inside one', () => {
    expect(altitude('leaderboard')).toBe('may');
    expect(hrefOf({ key: 'leaderboard' })).toBe('/workspace-leaderboard');
  });

  it('opens the exercise library for everyone, or for one workspace', () => {
    expect(altitude('exerciseLibrary')).toBe('may');
    expect(hrefOf({ key: 'exerciseLibrary' })).toBe('/exercise-library');
    expect(at(hrefOf({ key: 'exerciseLibrary', ws: WS }))).toMatchObject({
      key: 'exerciseLibrary',
      ws: WS,
    });
  });

  it('sends a decision where its own link goes', () => {
    const d = (kind: string, href: string) =>
      decisionPlace({ kind, href, workspaceId: WS } as PoPriority);
    expect(d('capacity', '/workspaces')).toEqual({ key: 'home', ws: WS });
    expect(
      d('registration', `/registration-approvals?workspace=${WS}`),
    ).toEqual({ key: 'approvals', ws: WS });
  });

  it('opens salaries on the month that is waiting', () => {
    const place = decisionPlace({
      kind: 'payroll',
      href: '/payroll?month=2026-11',
      workspaceId: null,
    } as PoPriority);
    expect(hrefOf(place)).toBe('/payroll?month=2026-11');
  });
});

describe('what is remembered', () => {
  it('survives a round trip and belongs to one person', () => {
    const prefs = { rail: true, slots: [WS, 'b'], pins: [WS] };
    expect(parsePrefs(serializePrefs(prefs))).toEqual(prefs);
    expect(prefsCookie('a')).not.toBe(prefsCookie('b'));
  });

  it.each([undefined, '', '%', 'null', '[]', '{"s":5,"p":[1,{}],"r":"1"}'])(
    'treats %j as no preference',
    (raw) => {
      expect(parsePrefs(raw)).toEqual({ rail: false, slots: [], pins: [] });
    },
  );

  it('keeps only ids, once each, and never more than the wallet holds', () => {
    const many = ['a', 'a', '<b>', 'c', 'd', 'e', 'f', 'g'];
    const { slots, pins } = parsePrefs(JSON.stringify({ s: many, p: many }));
    expect(slots).toEqual(['a', 'c', 'd', 'e', 'f']);
    expect(pins).toHaveLength(4);
  });
});

describe('the master intake in the search', () => {
  const found = (query: string) =>
    search(query, { workspaces: [], recents: [], decisions: [] })
      .flatMap((section) => section.results)
      .filter((r) => r.type === 'action')
      .map((r) => r.action);
  it('is found by its name in both languages, and never offered unasked', () => {
    expect(found('master intake')).toContain('masterIntake');
    expect(found('الاستمارة الأساسية')).toContain('masterIntake');
    expect(found('')).not.toContain('masterIntake');
    expect(ACTIONS.masterIntake.to.href).toBe('/forms?tab=master');
  });
});
