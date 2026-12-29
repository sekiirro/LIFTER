/** INVENTED DATA for the Line of a workspace owner. Every person, amount, date and sentence here is made up. */
import { figureFor } from '../../people/figure';
import { DAY, type Item, type LastDay, type Person, type Row } from '../model';
import type { Coach } from '../owner/ownerPlan';

export const SCENES = [
  'day',
  'quiet',
  'failed',
  'loading',
  'stale',
  'part',
  'long',
  'same',
  'slow',
  'deaf',
] as const;
export type Scene = (typeof SCENES)[number];
const NAMES = [
  'Mariam Adel',
  'سلمى عادل',
  'Omar Khaled',
  'يوسف نبيل',
  'Dina Ashraf',
  'فريدة كمال',
  'Hassan Fathy',
  'Mariam Adel',
  'م',
  'شريف نبيل',
  'Laila Mahmoud',
  'كريم مصطفى',
  'Nour Hassan',
  'أحمد فؤاد',
  'Ziad Ashraf',
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
];
const PACKS = [
  'Transform 12',
  'Strength Base',
  'Transform 6',
  'Remote Coaching',
];
const SWAPS: readonly (readonly [string, string])[] = [
  ['Tuna', 'التونة بتتعبني، ينفع فراخ أو بيض مكانها؟'],
  ['Oats', 'Can I have something savoury instead? I train before work.'],
  ['Cottage cheese', 'مش لاقياها في المنصورة خالص.'],
  ['Brown rice', 'ممكن أبدلها ببطاطس يوم التمرين بس؟'],
];
const TEAM = [
  'Nadine Farouk',
  'كريم سمير',
  'Hana Mostafa',
  'Tarek Aziz',
] as const;
const HELIO = 'gym-helio';

export type Sample = { items: Item[]; coaches: Map<string, Coach> };
export function sampleFor(
  ws: string,
  scene: Scene,
  now: number,
  base: string,
): Sample {
  const coaches = new Map<string, Coach>(
    TEAM.map((name, i) => [
      `c${i}`,
      { id: `c${i}`, name, figure: figureFor(`wo-${name}`, i) },
    ]),
  );
  if (scene === 'long')
    coaches.set('c0', {
      ...coaches.get('c0')!,
      name: 'عبدالرحمن محمد عبدالفتاح الشرقاوي',
    });
  let k = 0;
  const q = `?workspace=${ws}`;
  const person = (
    days: number,
    tab: string,
    more: Partial<Person> = {},
  ): Person => {
    const i = k++;
    const name = NAMES[i % NAMES.length]!;
    return {
      id: `${ws}-${i}`,
      event: `event:${ws}-${i}`,
      name,
      ...(name === 'Mariam Adel'
        ? { handle: i % 2 ? '@mariam_adel' : '@mariam.elsayed_2027' }
        : {}),
      href: `${base}/clients/${ws}-${i}${q}&tab=${tab}`,
      at: now - days * DAY,
      pack: PACKS[i % 4],
      ...more,
    };
  };
  const spread = (days: readonly number[]) => {
    const out = Array.from({ length: 31 }, () => 0);
    for (const d of days) out[Math.min(30, Math.floor(d))]! += 1;
    return out;
  };
  const work = (
    kind: 'checkin' | 'plan' | 'swap' | 'unsent' | 'ended',
    who: string,
    waits: readonly number[],
    each: (i: number) => Partial<Person> = () => ({}),
  ): Item => {
    const tab = {
      checkin: 'checkins',
      plan: 'workout',
      swap: 'nutrition',
      unsent: 'checkins',
      ended: 'subscription',
    }[kind];
    return {
      key: `${kind}:${who}`,
      kind,
      ws: who,
      hands: who === 'you' ? 'you' : who === 'client' ? 'client' : 'coach',
      since: now - waits[0]! * DAY,
      n: waits.length,
      people: waits.map((d, i) =>
        person(d, tab, {
          ...each(i),
          ...(i < 2 && who !== 'client' ? { fresh: true } : {}),
        }),
      ),
      ...(kind === 'checkin' ? { spread: spread(waits) } : {}),
    };
  };
  const pile = (n: number, oldest: number, bend = 1.8) =>
    Array.from({ length: n }, (_, i) => oldest * (1 - i / n) ** bend + 0.15);
  const rows = (
    kind: 'registration' | 'overdue',
    waits: readonly number[],
  ): Item => ({
    key: `${kind}:you`,
    kind,
    ws: 'you',
    hands: 'you',
    since: now - waits[0]! * DAY,
    n: waits.length,
    rows: waits.map((days): Row => {
      const p = person(days, '');
      const i = k % 4;
      return {
        id: p.id,
        event: p.event,
        fresh: i === 1,
        name: p.name,
        handle: p.handle,
        detail: p.pack!,
        minor: ['360000', '12000', '150000', '84000'][i]!,
        currency: i === 1 ? 'USD' : 'EGP',
        days,
        href:
          kind === 'registration'
            ? `${base}/registration-approvals/${p.id}${q}`
            : `${base}/payments/${p.id}${q}`,
      };
    }),
  });
  const half = (i: number): Partial<Person> => ({
    missing: (['nutrition', 'both', 'both', 'workout'] as const)[i % 4],
  });
  const swap = (i: number): Partial<Person> => {
    const [food, says] = SWAPS[i % SWAPS.length]!;
    return { food, says };
  };
  const ending = (counts: readonly number[]): Item => {
    const start = Date.parse(
      new Date(now).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }),
    );
    const days = counts.map((n, left): LastDay => ({
      day: new Date(start + left * DAY).toISOString().slice(0, 10),
      left,
      urgent: left < 3,
      n,
    }));
    /* The last moment of the last day in Cairo. */
    const people = days.flatMap((d) =>
      Array.from({ length: d.n }, () =>
        person(0, 'subscription', { at: Date.parse(`${d.day}T21:59:59Z`) }),
      ),
    );
    return {
      key: 'ending:client',
      kind: 'ending',
      ws: 'client',
      hands: 'client',
      since: null,
      days,
      people,
      n: people.length,
    };
  };
  if (ws === 'gym-nour') return { items: [], coaches: new Map() };
  if (scene === 'quiet')
    return { items: [ending([0, 1, 0, 0, 0, 1, 0])], coaches };
  if (ws !== HELIO)
    return {
      coaches,
      items: [
        rows('registration', [1.4]),
        rows('overdue', [4.4, 2.4]),
        work('checkin', 'c0', [2.3, 0.6]),
        work('plan', 'c1', [1.1], half),
        work('swap', 'c1', [0.4], swap),
        ending([0, 1, 0, 0, 0, 1, 0]),
      ],
    };
  const tied = scene === 'same';
  return {
    coaches,
    items: [
      rows('registration', [5.2, 3.1, 1.2, 0.3]),
      rows('overdue', [8.4, 3.4, 1.4]),
      work('checkin', 'you', [2.2]),
      work('swap', 'you', [tied ? 13.2 : 0.8], swap),
      work('checkin', 'c0', pile(40, 12)),
      work('plan', 'c0', [6.1, 4.2, 2.6, 1.1, 0.5], half),
      work('swap', 'c0', [2.1, 0.7], swap),
      work('checkin', 'c1', pile(5, 7.1)),
      work('plan', 'c1', [7.6, 3.1, 2.2, 0.4], half),
      work('swap', 'c1', [1.6, 0.2], swap),
      work('checkin', 'c2', pile(3, 3.2)),
      work('plan', 'c2', [2.7], half),
      work('swap', 'c2', [3.4], swap),
      work('checkin', 'c3', [1.9]),
      work('plan', 'c3', [0.9], half),
      ending([2, 5, 3, 4, 3, 4, 2]),
      work('unsent', 'client', [2.4, 2.4, 1.4, 1.4, 1.4, 0.4, 0.4], (i) => ({
        coach: i === 3 ? undefined : TEAM[i % 4],
      })),
      work('ended', 'client', [4.4, 2.4, 1.4]),
    ],
  };
}
