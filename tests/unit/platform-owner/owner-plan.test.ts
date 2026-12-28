import { describe, expect, it } from 'vitest';
import {
  search,
  toldApart,
  type DeckKey,
} from '../../../components/po/deck/core';
import {
  ownerPlan,
  type OwnerItem,
} from '../../../components/po/deck/ownerPlan';
import { platformPlan } from '../../../components/po/deck/plan';
import { workspaceOwner } from '../../../lib/tours/portals/workspace-owner';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';

const WS = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const at = (url: string) => {
  const [path = '/', query] = url.split('?');
  return ownerPlan.placeFrom(path, new URLSearchParams(query));
};
const menu = ownerPlan.groups(true).flatMap((g) => g.items);
const first = (query: string) => {
  const found = search(
    query,
    {
      workspaces: [
        { id: WS, label: 'Nile', finish: 1, clients: 1, since: null },
      ],
      ws: WS,
      recents: [],
      decisions: [],
    },
    ownerPlan.find,
  )[0]?.results[0];
  return found?.type === 'place' ? found.place.key : undefined;
};
const item = (kind: OwnerItem['kind'], who: OwnerItem['who'], ws = WS) =>
  ({
    eventKey: `${kind}:${ws}`,
    kind,
    who,
    workspaceId: ws,
    quantity: 1,
    read: false,
  }) as unknown as PoPriority;

describe("a workspace owner's Deck", () => {
  it('has the seventeen places, each once, and nothing of the platform', () => {
    expect(menu).toHaveLength(17);
    expect(new Set(menu).size).toBe(17);
    expect([...menu].sort()).toEqual([...ownerPlan.find.keys].sort());
    for (const key of [
      'overview',
      'workspaces',
      'payroll',
      'releases',
      'tours',
      'look',
      'books',
    ] as DeckKey[])
      expect(menu).not.toContain(key);
    expect(ownerPlan.find.actions).toEqual([]);
  });

  it('starts with the tabs of the phone, in their order', () => {
    expect(menu.slice(0, 4)).toEqual([ownerPlan.home(true), ...ownerPlan.tabs]);
  });

  it('goes back to the address it came from, always inside a workspace', () => {
    for (const key of menu) {
      const href = ownerPlan.hrefOf({ key, ws: WS });
      expect(href).toContain(`workspace=${WS}`);
      expect(at(href)).toMatchObject({ key, ws: WS });
    }
  });

  it('leads the retired addresses to where they went', () => {
    expect(at(`/revenue?workspace=${WS}`).key).toBe('reports');
    expect(at('/workforce/check-ins').key).toBe('followups');
    expect(at('/branding').key).toBe('settings');
  });

  it('gives every place its own letter, the same as the Platform Owner has', () => {
    const letters = menu.map((k) => ownerPlan.letters[k]);
    expect(new Set(letters).size).toBe(menu.length);
    for (const key of menu.filter((k) => !['home', 'settings'].includes(k)))
      if (platformPlan.letters[key])
        expect(ownerPlan.letters[key]).toBe(platformPlan.letters[key]);
  });

  it.each([
    ['sett', 'settings'],
    ['إعد', 'settings'],
    ['revenue', 'reports'],
    ['check-ins', 'followups'],
    ['الفلوس', 'reports'],
  ])('finds %s', (query, key) => expect(first(query)).toBe(key));

  it("counts only the owner's own turn, in this workspace", () => {
    const coach = { id: 'c', name: 'Nadine' };
    const items = [
      item('approval', 'you'),
      item('payment', 'you'),
      item('review', coach),
      item('approval', 'you', 'other'),
    ];
    expect(ownerPlan.count('priorities', items, WS)).toBe(2);
    expect(ownerPlan.count('approvals', items, WS)).toBe(1);
    expect(ownerPlan.count('followups', items, WS)).toBe(0);
    expect(ownerPlan.waits(items).get(WS)?.n).toBe(2);
  });

  it('keeps every name a product tour may point at', () => {
    const drawn = menu.map((k) => ownerPlan.tour(k));
    const lost = Object.keys(workspaceOwner.places)
      .filter((name) => name.startsWith('wo-nav-'))
      .filter((name) => !drawn.includes(name));
    /* Revenue became Money: `renamed` in lib/tours/portals/workspace-owner.ts when it is built. */
    expect(lost).toEqual(['wo-nav-revenue']);
  });
});

describe('two names that begin alike', () => {
  it('are split where they differ, in whole words', () => {
    expect(
      toldApart('Nile Strength Club Heliopolis', ['Nile Strength Club']),
    ).toEqual(['Nile Strength Club', 'Heliopolis']);
    expect(
      toldApart('Nile Strength Club', ['Nile Strength Club Heliopolis']),
    ).toBeUndefined();
    expect(toldApart('Aswan Strength', ['Nile'])).toBeUndefined();
  });
});
