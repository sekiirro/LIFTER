import { describe, expect, it } from 'vitest';
import type { Known } from '../../../lib/tours/health';
import {
  find,
  inMenu,
  keyPart,
  partAt,
  ROLES,
  type Part,
} from '../../../lib/tours/find';
import { homeDevice, known } from '../../../components/po/tours-studio/known';

const ask = (q: string, locale: 'en' | 'ar' = 'en') =>
  find(q, ROLES, known as Known, homeDevice, locale);
const r = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
});

describe('finding where a tour begins', () => {
  it('keeps two pages with one name apart by their role', () => {
    const hits = ask('clients').filter(
      (f) => !f.anchor && f.name === 'Clients',
    );
    expect(hits.map((f) => f.role.id)).toEqual(['trainer', 'workspace_owner']);
    expect(new Set(hits.map((f) => f.page.id)).size).toBe(2);
  });
  it('finds a part of a page, and says which page it is on', () => {
    const [first] = ask('your pay');
    expect(first).toMatchObject({ name: 'Your pay', anchor: 'tp-my-pay' });
    expect(first!.page.name.en).toBe('My work');
  });
  it('finds in either language, however the letters are written', () => {
    expect(ask('الايام الجاية', 'ar')[0]).toMatchObject({
      name: 'الأيام الجاية',
    });
    expect(ask('coming days', 'ar')[0]).toMatchObject({
      name: 'الأيام الجاية',
    });
    expect(ask('متابعات')[0]?.page.path).toBe('/trainer-check-ins');
  });
  it('narrows a page by its role', () => {
    const hits = ask('home sales').filter((f) => !f.anchor);
    expect(hits[0]?.role.id).toBe('sales');
  });
  it('puts pages before parts, and never lists the menu or a whole page twice', () => {
    const hits = ask('check');
    expect(hits[0]).toMatchObject({ anchor: null, name: 'Check-ins' });
    expect(hits.every((f) => !f.anchor || !inMenu(f.anchor))).toBe(true);
    expect(ask('whole')).toEqual([]);
  });
  it('says nothing for nothing', () => {
    expect(ask('   ')).toEqual([]);
    expect(ask('zzzz')).toEqual([]);
  });
});

describe('the part that shows what a page is', () => {
  const view = { width: 1000, height: 1000 };
  const parts: Part[] = [
    { anchor: 'tp-nav-today', rect: r(0, 0, 200, 1000) },
    { anchor: 'all', rect: r(200, 0, 800, 1000) },
    { anchor: 'week', rect: r(220, 100, 760, 150) },
    { anchor: 'queue', rect: r(220, 300, 500, 900) },
    { anchor: 'tiny', rect: r(220, 60, 100, 30) },
  ];
  it('takes the biggest that leaves the page around it, never the menu', () =>
    expect(keyPart(parts, view)?.anchor).toBe('week'));
  it('passes over a column down the side', () =>
    expect(
      keyPart([...parts, { anchor: 'side', rect: r(720, 260, 260, 700) }], view)
        ?.anchor,
    ).toBe('week'));
  it('takes the next bigger one before one too small to see', () =>
    expect(keyPart([parts[1]!, parts[3]!, parts[4]!], view)?.anchor).toBe(
      'queue',
    ));
  it('counts only what is in view', () =>
    expect(
      keyPart(
        [parts[2]!, { anchor: 'below', rect: r(0, 990, 1000, 900) }],
        view,
      )?.anchor,
    ).toBe('week'));
  it('takes the whole page when there is nothing smaller', () =>
    expect(keyPart([parts[1]!, parts[4]!], view)?.anchor).toBe('all'));
  it('has none on a page that names only its menu', () =>
    expect(keyPart([parts[0]!], view)).toBeNull());
  it('points at the smallest part under the pointer', () => {
    expect(partAt(parts, 230, 70)?.anchor).toBe('tiny');
    expect(partAt(parts, 230, 400)?.anchor).toBe('queue');
    expect(partAt(parts, 990, 990)?.anchor).toBe('all');
    expect(partAt(parts, 2000, 10)).toBeNull();
  });
});
