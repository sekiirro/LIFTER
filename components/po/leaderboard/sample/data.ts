/** Made-up workspaces, clients and months. Development only: every name is invented, nothing is read from a database. */
import type { Entry, Ledger, Out, Result, Tie } from '../model';
import { shift } from '../model';

export const TODAY = '2026-12-26';
export const STATES = ['demo', 'loading', 'failed', 'trouble'] as const;
export type SampleState = (typeof STATES)[number];

export type Situation = {
  id: string;
  label: string;
  finish: number;
  clients: number;
  /** For the prototype's own list only. */
  shows: string;
  ledger: () => Ledger;
  /** Somebody approved it on another device in the meantime. */
  taken?: boolean;
  /** Nobody meets the conditions, so preparing finds no one. */
  nobody?: boolean;
  /** Leaves the leaderboard while the page is open. */
  leaves?: string;
};

const NAMES =
  'mona.lifts nour.k youssef_h omar.hassan salma_runs hana.m karim.fit tarek90 laila.s farida_a ziad.m dina.w sherif_g amr.elsayed malak22 hossam.f yara.b seif_k rana.t khaled.z jana_r mazen.a nada.h bassem_l reem.o aly.m heba.n fady.s ingy.r wael_d sara.q marwan7 doha.e ramy.v lina_c adham.j nesma.p islam.y'.split(
    ' ',
  );
const id = (name: string) => `c-${name}`;

const order = (
  names: readonly string[],
  ties: Record<number, Tie> = {},
  hidden: readonly number[] = [],
): Entry[] =>
  names.map((name, i) => ({
    id: id(name),
    name: hidden.includes(i + 1) ? null : name,
    rank: i + 1,
    ...(ties[i + 1] ? { tie: ties[i + 1] } : {}),
  }));

/** The same people a month earlier: everyone moves a little, a few move a lot. */
function drift(names: readonly string[], seed: number, reach: number) {
  let s = seed;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return names
    .map((n, i) => ({
      n,
      k: i + (rnd() - 0.5) * reach * (rnd() > 0.86 ? 3 : 1),
    }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.n);
}

const approved = (
  month: string,
  entries: Entry[],
  reasons = false,
): Result => ({
  id: `r-${month}`,
  month,
  state: 'approved',
  prepared: `${month}-28`,
  decided: `${shift(month, 1)}-01`,
  entries,
  out: null,
  reasons,
});

const NOV =
  'youssef_h mona.lifts karim.fit salma_runs tarek90 nour.k laila.s hana.m dina.w farida_a omar.hassan sherif_g ziad.m malak22 hossam.f seif_k amr.elsayed yara.b khaled.z jana_r rana.t nada.h mazen.a reem.o bassem_l aly.m ahmed_ziad heba.n fady.s wael_d ingy.r sara.q doha.e ramy.v lina_c maha.g adham.j'.split(
    ' ',
  );
export const OUT: Out[] = [
  { id: id('maha.g'), name: 'maha.g', why: 'checkin' },
  { id: id('ola.samir'), name: 'ola.samir', why: 'checkin' },
  { id: id('tamer_b'), name: 'tamer_b', why: 'weight' },
  { id: id('hady.w'), name: 'hady.w', why: 'goal' },
  { id: id('hala.s'), name: 'hala.s', why: 'days', days: 9 },
  { id: id('ahmed_ziad'), name: 'ahmed_ziad', why: 'frozen' },
  { id: id('nermine.f'), name: 'nermine.f', why: 'overdue' },
  { id: id('gehad_k'), name: 'gehad_k', why: 'opted' },
];
const waiting = (
  month: string,
  entries: Entry[],
  out: Out[] | null = OUT,
  prepared = TODAY,
): Result => ({
  id: `r-${month}-w`,
  month,
  state: 'waiting',
  prepared,
  entries,
  out,
  reasons: true,
});

const history = (
  names: readonly string[],
  months: readonly string[],
  seed = 7,
) =>
  months.map((m, i) =>
    approved(
      m,
      order(
        drift(names, seed + i * 131, 9).slice(
          0,
          names.length - 2 * (months.length - i),
        ),
      ),
    ),
  );

/** yara.b switched the leaderboard off for herself after December was prepared. */
export const without = (l: Ledger, gone: string): Ledger => ({
  ...l,
  results: l.results.map((r) => ({
    ...r,
    entries: r.entries.map((e) => (e.id === gone ? { ...e, name: null } : e)),
  })),
});
const nile = (): Ledger =>
  without(
    {
      since: '2026-06',
      on: true,
      results: [
        ...history(NOV, ['2026-06', '2026-07', '2026-08', '2026-10']),
        // Names are read live, so whoever left is gone from every month.
        approved(
          '2026-11',
          order(NOV, { 9: 'date', 20: 'adherence' }, [18]),
          true,
        ),
        waiting(
          '2026-12',
          order(
            NAMES,
            {
              5: 'kept',
              11: 'adherence',
              12: 'date',
              23: 'registration',
              30: 'adherence',
            },
            [17],
          ),
        ),
      ],
    },
    id('yara.b'),
  );

const PEOPLE = Array.from({ length: 1000 }, (_, i) => {
  const a = NAMES[(i * 7) % NAMES.length]!.replace(/[._]?[a-z0-9]{0,2}$/u, '');
  return `${a}.${100 + i}`;
});
const few = ['farah.n', 'abdelrahman_mostafa9', 'shahd.o'];

export const SITUATIONS: readonly Situation[] = [
  {
    id: 'ws-nile',
    label: 'Nile Strength Club',
    finish: 1,
    clients: 46,
    shows: 'Waiting for approval',
    ledger: nile,
  },
  {
    id: 'ws-zamalek',
    label: 'أكاديمية الزمالك للأداء الرياضي واللياقة البدنية',
    finish: 4,
    clients: 31,
    shows: 'Month not prepared, long Arabic name',
    ledger: () => ({
      since: '2026-08',
      on: true,
      results: history(
        NAMES.slice(4, 30),
        ['2026-08', '2026-10', '2026-11'],
        41,
      ),
    }),
  },
  {
    id: 'ws-maadi',
    label: 'Maadi Barbell House',
    finish: 6,
    clients: 29,
    shows: 'Already approved',
    ledger: () => {
      const names = NAMES.slice(8, 34);
      return {
        since: '2026-09',
        on: true,
        results: [
          ...history(names, ['2026-09', '2026-10', '2026-11'], 91),
          {
            ...approved(
              '2026-12',
              order(names, { 3: 'adherence', 14: 'date' }),
              true,
            ),
            prepared: '2026-12-24',
            decided: '2026-12-25',
            out: OUT.slice(1, 5),
          },
        ],
      };
    },
  },
  {
    id: 'ws-giza',
    label: 'Giza Iron House',
    finish: 0,
    clients: 22,
    shows: 'Approved on another device meanwhile',
    taken: true,
    ledger: () => {
      const names = NAMES.slice(14, 33);
      return {
        since: '2026-10',
        on: true,
        results: [
          ...history(names, ['2026-10', '2026-11'], 23),
          waiting(
            '2026-12',
            order(names, { 7: 'adherence' }),
            OUT.slice(0, 2),
            '2026-12-23',
          ),
        ],
      };
    },
  },
  {
    id: 'ws-alex',
    label: 'Alexandria Movement Lab',
    finish: 3,
    clients: 18,
    shows: 'Leaderboard switched off',
    ledger: () => {
      const names = NAMES.slice(3, 18);
      return {
        since: '2026-10',
        on: false,
        results: [
          ...history(names, ['2026-10', '2026-11'], 57),
          waiting('2026-12', order(names), OUT.slice(0, 3), '2026-12-20'),
        ],
      };
    },
  },
  {
    id: 'ws-smouha',
    label: 'Smouha Ladies Club',
    finish: 2,
    clients: 7,
    shows: 'First month, three clients',
    ledger: () => ({
      since: '2026-12',
      on: true,
      results: [waiting('2026-12', order(few), OUT.slice(0, 4))],
    }),
  },
  {
    id: 'ws-luxor',
    label: 'Luxor Boxing Gym',
    finish: 5,
    clients: 2,
    shows: 'One client',
    ledger: () => ({
      since: '2026-11',
      on: true,
      results: [
        approved('2026-11', order(['mostafa.b'])),
        waiting('2026-12', order(['mostafa.b']), [OUT[3]!]),
      ],
    }),
  },
  {
    id: 'ws-cairo',
    label: 'Cairo Performance Academy',
    finish: 7,
    clients: 1031,
    shows: '1,000 clients, a name leaves meanwhile',
    leaves: 'ingy.104',
    ledger: () => ({
      since: '2026-01',
      on: true,
      results: [
        ...history(
          PEOPLE,
          [
            '2026-01',
            '2026-02',
            '2026-03',
            '2026-04',
            '2026-05',
            '2026-06',
            '2026-07',
            '2026-08',
            '2026-09',
            '2026-10',
            '2026-11',
          ],
          13,
        ),
        waiting(
          '2026-12',
          order(PEOPLE, { 5: 'adherence', 40: 'date', 118: 'adherence' }),
        ),
      ],
    }),
  },
  {
    id: 'ws-tanta',
    label: 'Tanta Training Hall',
    finish: 1,
    clients: 4,
    shows: 'Nothing yet, nobody qualifies',
    nobody: true,
    ledger: () => ({ since: '2026-12', on: true, results: [] }),
  },
];

/** What preparing December finds in the sample. */
export function prepared(ws: string): Result {
  const s = SITUATIONS.find((x) => x.id === ws)!;
  const last = s.ledger().results.at(-1);
  const names = (last?.entries ?? []).flatMap((e) => (e.name ? [e.name] : []));
  return {
    ...waiting(
      '2026-12',
      order(drift(names, 77, 8), { 6: 'adherence' }),
      OUT.slice(0, 5),
    ),
    id: `r-2026-12-${ws}-${Math.round(performance.now())}`,
  };
}
