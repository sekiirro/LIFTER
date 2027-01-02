import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AVATAR_KEYS, avatarOf, GIVEN_KEYS } from '../../lib/avatars/presets';
import { isMonth, monthFrom } from '../../lib/leaderboard/month';
import { parseLook } from '../../lib/platform-owner/look';
import { countOf, NONE, reviewedFrom, workFrom } from '../../lib/team/work';
import peeps from '../../components/po/people/peeps.json';
import { labelledAnswers } from '../../lib/workforce/checkin-answers';
import { joined } from '../../components/wo/coaches/store';
import { quietOf } from '../../components/wo/coaches/team/pick';
import { whoDid, wordsFor } from '../../components/wo/coaches/words';

const at = '2026-12-20T15:17:04.287294+00:00';
const row = (kind: string, client: string, ref = `r-${client}`) => ({
  kind,
  ref,
  client,
  name: 'Mona',
  handle: null,
  at,
});
const answer = (patch: object = {}) => ({
  status: 'ok',
  as_of: '2026-12-29T19:17:06.789205+00:00',
  unsent: 2,
  item: null,
  coaches: [
    {
      id: 'c1',
      name: 'Karim Mahmoud',
      look: null,
      clients: 4,
      kinds: {
        checkin: { count: 12, late: 3, oldest: at },
        plan: { count: 1, late: 0, oldest: '2026-12-28T00:00:00+00:00' },
      },
      items: [row('checkin', 'a')],
      reviewed: 2,
      rejected: 1,
    },
    {
      id: null,
      name: null,
      look: null,
      clients: 0,
      kinds: {},
      items: [],
      reviewed: 0,
      rejected: 0,
    },
  ],
  ...patch,
});

describe('what waits with the coaches', () => {
  it('is read as the database says it, down to the microsecond the next page begins after', () => {
    const w = workFrom(answer())!;
    expect(countOf(w.groups[0], 'all')).toEqual({
      count: 13,
      late: 3,
      oldest: Date.parse(at),
    });
    expect(w.groups[0]!.items[0]).toMatchObject({ stamp: at, coach: 'c1' });
    expect(w.groups[1]).toMatchObject({ id: NONE, name: null });
    expect(countOf(undefined, 'plan').count).toBe(0);
  });

  it('an answer that is not whole is no answer, never an empty gym', () => {
    for (const bad of [
      null,
      {},
      { status: 'ok' },
      answer({ coaches: null }),
      answer({ unsent: -1 }),
      answer({ coaches: [{ ...answer().coaches[0], name: '' }] }),
      answer({
        coaches: [{ ...answer().coaches[0], items: [{ ...row('x', 'a') }] }],
      }),
    ])
      expect(workFrom(bad)).toBeNull();
  });

  it('one line per client and kind, oldest first, without what was just reviewed', () => {
    const [g] = workFrom(
      answer({
        coaches: [
          {
            ...answer().coaches[0],
            items: [
              { ...row('checkin', 'b'), at: '2026-12-22T00:00:00+00:00' },
              row('checkin', 'a'),
              row('plan', 'a', 'p'),
            ],
          },
        ],
      }),
    )!.groups;
    const twice = { ...g!.items[0]!, id: 'other week' };
    const gone = {
      'r-a': { item: g!.items[1]!, at: 1, you: true, by: null, lifter: false },
    };
    expect(joined(g!.items, [twice], {}).map((i) => i.id)).toEqual([
      'r-a',
      'p',
      'r-b',
    ]);
    expect(joined(g!.items, [], gone).map((i) => i.id)).toEqual(['p', 'r-b']);
  });

  it('says a coach has finished only when nothing of any kind waits, whatever is loaded', () => {
    const of = (kinds: object, items: object[] = []) => {
      const a = answer();
      return workFrom({
        ...a,
        coaches: [{ ...a.coaches[0], kinds, items }],
      })!.groups[0]!;
    };
    const n = (count: number) => ({ count, late: 0, oldest: at });
    const picks = ['all', 'checkin', 'plan', 'swap'] as const;
    for (const k of picks) expect(quietOf(of({}), k)).toBe('calm');
    for (const kind of ['checkin', 'plan', 'swap'] as const)
      for (const k of picks)
        expect(quietOf(of({ [kind]: n(1) }), k)).toBe(
          k === 'all' || k === kind ? 'more' : 'noKind',
        );
    for (const l of ['ar', 'en'] as const) {
      const t = wordsFor(l);
      expect(t.clear + t.free).not.toMatch(/مخلّص|اتراجع|has been|finished/);
    }
  });
  it('writes thousands the same way in both languages, and each language its own comma', () => {
    const ar = wordsFor('ar');
    const en = wordsFor('en');
    expect([en.things(3883), en.clients(1), en.count(1200)]).toEqual([
      '3,883 tasks waiting',
      '1 client',
      '1,200 tasks',
    ]);
    expect(ar.things(3883)).toContain('3,883 ');
    /* A place in the order is a name, not an amount. */
    expect(en.place(1234)).toBe('Place 1234');
    expect([en.comma, ar.comma]).toEqual([', ', '، ']);
    const said = Object.values(en).filter((x) => typeof x === 'string');
    expect(said.join('')).not.toMatch(/[،؛؟]/);
  });
  it('says LIFTER only for the platform, never for an account that is gone', () => {
    const t = wordsFor('en');
    const x = { you: false, by: null, lifter: false };
    expect(whoDid(t, { ...x, lifter: true }, 'today')).toContain('LIFTER');
    expect(whoDid(t, x, 'today')).toBe('Reviewed, today');
    expect(whoDid(t, { ...x, by: 'Omar Khalil' }, 'today')).toContain('Omar');
    expect(whoDid(t, { ...x, you: true }, 'today')).toContain('You');
    const past = reviewedFrom({
      status: 'ok',
      items: [
        {
          ref: 'r',
          client: 'c',
          name: 'M',
          at,
          state: 'rejected',
          reason: 'Short',
          by: 'Omar',
          you: false,
          lifter: false,
        },
      ],
    });
    expect(past![0]).toMatchObject({ state: 'rejected', reason: 'Short' });
  });
});

describe('what a client wrote', () => {
  it('keeps the form’s own unit beside an answer, and none beside a question without one', () => {
    const questions = [
      {
        id: 'w',
        label: { ar: 'الوزن', en: 'Weight' },
        unit: { ar: 'كجم', en: 'kg' },
      },
      {
        id: 'h',
        label: { ar: 'الوسط', en: 'Waist' },
        unit: { ar: 'سم', en: 'cm' },
      },
      { id: 'n', label: { ar: 'النوم', en: 'Sleep' } },
    ];
    expect(labelledAnswers({ w: 63.3, n: 7 }, { questions }, 'ar')).toEqual([
      { label: 'الوزن', value: '63.3', unit: 'كجم' },
      { label: 'الوسط', value: '' },
      { label: 'النوم', value: '7' },
    ]);
    /* Whoever shows only label and value reads what they read before the unit was told. */
    const plain = questions.map(({ id, label }) => ({ id, label }));
    const old = labelledAnswers({ w: 63.3, n: 7 }, { questions: plain }, 'ar');
    expect(
      labelledAnswers({ w: 63.3, n: 7 }, { questions }, 'ar').map((x) => ({
        label: x.label,
        value: x.value,
      })),
    ).toEqual(old);
  });
});

describe('one published month', () => {
  const month = {
    status: 'ok',
    month: '2026-11',
    months: ['2026-11', '2026-10'],
    current: true,
    total: 4,
    named: 3,
    places: [
      { n: 1, name: 'mona.lifts', drawing: 'sol' },
      {},
      { n: 2, name: 'tarek90', drawing: 'kai', rule: 'date' },
      { n: 3, name: 'nour.k', drawing: 'rio' },
    ],
    out: [{ why: 'days', count: 2, named: 1, names: ['reem.h'] }],
    hidden: 2,
  };
  it('keeps the public numbers and tells nothing about a place without a name', () => {
    const got = monthFrom(month)!;
    if (got.status !== 'ok') throw new Error(got.status);
    expect(got.month.rows.map((r) => [r.n, r.name, r.how])).toEqual([
      [1, 'mona.lifts', null],
      [null, null, null],
      [2, 'tarek90', 'date'],
      [3, 'nour.k', null],
    ]);
    expect(got.month.rows[1]!.drawing).toBeNull();
    /* A place is its position in this month: nothing that could be followed into another one. */
    expect(got.month.rows.map((r) => r.key)).toEqual([
      '2026-11-0',
      '2026-11-1',
      '2026-11-2',
      '2026-11-3',
    ]);
    const next = monthFrom(month, 60)!;
    expect(next.status === 'ok' && next.month.rows[0]!.key).toBe('2026-11-60');
  });
  it('tells switched off, nothing published, a month that is not there and a broken answer apart', () => {
    expect(monthFrom({ status: 'off' })).toEqual({ status: 'off' });
    expect(monthFrom({ status: 'empty' })).toEqual({ status: 'empty' });
    expect(monthFrom({ status: 'no_month', months: ['2026-11'] })).toEqual({
      status: 'no_month',
      months: ['2026-11'],
    });
    for (const bad of [
      null,
      { ...month, months: [] },
      { ...month, places: [{ name: 'x' }] },
      { ...month, out: [{ why: 'opted', count: 1, named: 0, names: [] }] },
    ])
      expect(monthFrom(bad)).toBeNull();
    expect([
      isMonth('2026-11'),
      isMonth('2026-13'),
      isMonth(['2026-11']),
    ]).toEqual([true, false, false]);
  });
});

describe('the drawings of clients', () => {
  const sql = readFileSync(
    'supabase/migrations/20270330020000_coaches_work_and_published_months.sql',
    'utf8',
  );
  const keys = (name: string) =>
    [
      .../'([a-z]+)'/g[Symbol.matchAll](
        new RegExp(
          `function app_private\\.${name}\\(\\)[\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`,
        ).exec(sql)![1]!,
      ),
    ].map((m) => m[1]);
  it('are the same ones in the database and here', () => {
    expect(keys('client_avatar_defaults')).toEqual(GIVEN_KEYS);
    expect([...GIVEN_KEYS, ...keys('client_avatar_choices')]).toEqual(
      AVATAR_KEYS,
    );
  });
  it('are all whole: every part is in the approved set', () => {
    const parts = peeps as unknown as Record<string, Record<string, unknown>>;
    for (const key of AVATAR_KEYS) {
      const f = avatarOf(key);
      expect(parseLook(f)).toEqual(f);
      expect(parts.head![f.head], `${key} ${f.head}`).toBeTruthy();
      expect(parts.face![f.face], `${key} ${f.face}`).toBeTruthy();
      expect(parts.body![f.body], `${key} ${f.body}`).toBeTruthy();
      if (f.beard) expect(parts['facial-hair']![f.beard]).toBeTruthy();
      if (f.glasses) expect(parts.accessories![f.glasses]).toBeTruthy();
    }
    expect(
      new Set(AVATAR_KEYS.map((k) => JSON.stringify(avatarOf(k)))).size,
    ).toBe(AVATAR_KEYS.length);
  });
  it('given without being asked say nothing about a person', () => {
    for (const key of GIVEN_KEYS) {
      const f = avatarOf(key);
      expect(f.beard).toBeUndefined();
      expect(f.head).not.toMatch(/Hijab|Turban|Gray|No Hair/);
    }
  });
  it('an unknown or retired key is a plain person, not a hole', () => {
    for (const key of ['retired', '', null, undefined, 'toString'])
      expect(parseLook(avatarOf(key))).not.toBeNull();
  });
});
