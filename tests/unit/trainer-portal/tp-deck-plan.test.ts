import { describe, expect, it } from 'vitest';
import {
  hrefOf,
  pageLabel,
  type DeckKey,
} from '../../../components/po/deck/core';
import { ownerPlan } from '../../../components/po/deck/ownerPlan';
import { platformPlan } from '../../../components/po/deck/plan';
import { tpPlan } from '../../../components/po/deck/tpPlan';

const WS = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const stages = ['frame', 'today'] as const;
const keysOf = (p: ReturnType<typeof tpPlan>) =>
  p.groups(true).flatMap((g) => g.items);

describe("the owners' plans stay as they were", () => {
  it('keeps the bell on Priorities: no direct rows and no other "all" page', () => {
    for (const p of [ownerPlan, platformPlan]) {
      expect(p.bell.direct).toBeUndefined();
      expect(p.bell.all).toBeUndefined();
    }
  });
  it('never names or addresses the coach-only pages', () => {
    for (const key of ['requests', 'me'] as DeckKey[]) {
      expect(pageLabel(key, 'en')).toBe('');
      expect(pageLabel(key, 'ar')).toBe('');
      expect(hrefOf({ key, ws: WS })).toBe('/');
      expect(ownerPlan.groups(true).flatMap((g) => g.items)).not.toContain(key);
    }
  });
});

describe("a coach's plan", () => {
  it("wears the owners' frame, with no look of its own", () => {
    for (const s of stages) {
      const p = tpPlan(s) as unknown as Record<string, unknown>;
      expect(p).not.toHaveProperty('rhythm');
      expect(p).not.toHaveProperty('mark');
    }
  });
  it('names and addresses Food requests and My work itself, in both languages', () => {
    for (const s of stages) {
      const p = tpPlan(s);
      for (const [key, path] of [
        ['requests', '/requests'],
        ['me', '/me'],
      ] as const) {
        expect(p.label(key, 'en')).not.toBe('');
        expect(p.label(key, 'ar')).not.toBe('');
        expect(p.label(key, 'en')).not.toBe(p.label(key, 'ar'));
        expect(p.hrefOf({ key, ws: WS }).split('?')[0]).toBe(path);
        expect(
          p.placeFrom(path, new URLSearchParams(`workspace=${WS}`)).key,
        ).toBe(key);
      }
    }
  });
  it('gives every menu place a name, an address and a tour name', () => {
    for (const s of stages) {
      const p = tpPlan(s);
      for (const key of keysOf(p)) {
        expect(p.label(key, 'en'), key).not.toBe('');
        expect(p.label(key, 'ar'), key).not.toBe('');
        expect(p.hrefOf({ key, ws: WS }), key).not.toBe('/?');
        expect(p.tour(key), key).toMatch(/^tp-nav-/);
      }
    }
  });
  it('has the phone bar of each stage (COORDINATION point 2)', () => {
    expect(tpPlan('frame').tabs).toEqual([
      'priorities',
      'clients',
      'followups',
    ]);
    expect(tpPlan('today').tabs).toEqual(['followups', 'clients', 'me']);
    expect(tpPlan('today').label('home', 'en')).toBe(
      tpPlan('today').words('en').tabHome,
    );
  });
  it("never shows a gym's client total as the coach's own (decision 20)", () => {
    const p = tpPlan('today');
    const w = { id: WS, label: 'Nile', finish: 0, clients: 48, since: 2022 };
    for (const locale of ['en', 'ar'] as const) {
      const line = p.line(w, undefined, p.words(locale), locale);
      expect(line).toBe('');
      expect(p.line(w, { n: 3 } as never, p.words(locale), locale)).toContain(
        '3',
      );
    }
  });
});

it("the gym card's waiting number is the coach's whole open work; menu counts stay per place (COORDINATION 14)", () => {
  const plan = tpPlan('today');
  const tally = {
    a: { unread: 0, kinds: { review: 11, replacement: 3, plan: 2 } },
  };
  expect(plan.waits([], tally as never).get('a')?.n).toBe(16);
  expect(plan.count('followups', [], 'a', tally as never)).toBe(11);
  expect(plan.count('requests', [], 'a', tally as never)).toBe(3);
  expect(
    plan.waits([], { b: { unread: 0, kinds: {} } } as never).has('b'),
  ).toBe(false);
});
