/** Invented days for the mockup (T02-D-today). Nothing here reaches a server. Thursday 31 December 2026, 13:40 in Cairo. */
import type { Look } from '../../../lib/platform-owner/look';
import {
  count,
  DAY,
  seats,
  type Day,
  type Finished,
  type Item,
  type Kind,
  type Owed,
  type Person,
} from './model';

const NOW = 820;
const H = 60;

const NAMES: [string, string, string | null][] = [
  ['mahmoud', 'محمود سعيد', 'mahmoud_said'],
  ['omar', 'عمر خالد', 'omarkhaled9'],
  ['heba', 'هبة عادل', 'heba_adel'],
  ['salma', 'سلمى الشريف', 'salma_sh'],
  ['youssef', 'يوسف رمضان', 'youssef_r'],
  ['karim', 'كريم مصطفى', null],
  ['nadine', 'نادين فؤاد', 'nadine_fouad'],
  ['mazen', 'مازن حلمي', 'mazen_h'],
  ['tarek', 'طارق منصور', 'tarek_mansour'],
  ['mona', 'منى رأفت', 'mona_raafat'],
  ['dina', 'دينا أشرف', 'dina_ashraf'],
  ['ahmed', 'أحمد فؤاد', 'ahmed_fouad'],
  ['yasmin', 'ياسمين علي', 'yasmin_ali'],
  ['laila', 'ليلى حمدي', 'laila_hamdy'],
  ['shady', 'شادي فؤاد', null],
  ['rami', 'رامي سمير', 'rami_s'],
  ['esraa', 'إسراء نبيل', 'esraa_n'],
  ['adham', 'أدهم رضا', 'adham_r'],
  ['farida', 'فريدة لطفي', 'farida_l'],
  ['ziad', 'زياد منصور', 'ziad_m'],
  ['lina', 'لينا حسن', 'lina_hassan'],
  ['marwan', 'مروان عاطف', 'marwan_a'],
  ['nada', 'ندى سامح', 'nada_sameh'],
  ['hazem', 'حازم وليد', null],
  ['reem', 'ريم شاكر', 'reem_shaker'],
];
/* Drawn to suit the name; a real client brings the drawing they were given. */
const L = (
  head: string,
  face: string,
  body: string,
  beard?: string,
  glasses?: string,
): Omit<Look, 'ground'> => ({
  head,
  face,
  body,
  ...(beard ? { beard } : {}),
  ...(glasses ? { glasses } : {}),
  skin: 1,
  hair: 0,
  wear: 0,
});
const LOOKS: Record<string, Omit<Look, 'ground'>> = {
  mahmoud: L('Short 4', 'Smile', 'Hoodie', 'Full'),
  omar: L('hat-beanie', 'Calm', 'Shirt and Coat'),
  heba: L('Hijab', 'Smile Big', 'Striped Tee'),
  salma: L('Long', 'Cute', 'Sweater Dots'),
  youssef: L('Pomp', 'Smile', 'Tee Arms Crossed', 'Moustache 1'),
  karim: L('Flat Top', 'Cheeky', 'Button Shirt 1'),
  nadine: L('Bun', 'Smile', 'Turtleneck', '', 'Glasses 2'),
  mazen: L('Twists', 'Smile Teeth Gap', 'Hoodie', 'Goatee 1'),
  tarek: L('Shaved 2', 'Driven', 'jacket', 'Full 2', 'Glasses'),
  mona: L('Medium Bangs 2', 'Calm', 'Sweater'),
  dina: L('Long Curly', 'Smile Big', 'Striped Pocket Tee'),
  ahmed: L('Short 1', 'Smile', 'Polo and Sweater'),
  yasmin: L('Hijab', 'Cute', 'Blazer Black Tee'),
  laila: L('Medium Straight', 'Calm', 'Tee 2'),
  shady: L('hat-hip', 'Cheeky', 'Striped Tee', 'Goatee 2'),
  rami: L('Short 5', 'Calm', 'Tee 1'),
  esraa: L('Hijab', 'Smile', 'Dress'),
  adham: L('Shaved 1', 'Smile', 'Hoodie', 'Full 3'),
  farida: L('Buns', 'Smile Big', 'Tee 2'),
  ziad: L('Short 2', 'Smile', 'Button Shirt 2'),
  lina: L('Bangs', 'Cute', 'Sweater'),
  marwan: L('Medium 1', 'Calm', 'jacket', 'Full'),
  nada: L('Long Bangs', 'Calm', 'Shirt and Coat'),
  hazem: L('No Hair 2', 'Smile', 'Tee 1', 'Full 4'),
  reem: L('Hijab', 'Calm', 'Sweater Dots', '', 'Glasses 3'),
};
const GROUND = [0, 3, 2, 5, 8, 1, 4, 10, 6, 7, 9];
const PEOPLE: Record<string, Person> = Object.fromEntries(
  NAMES.map(([id, name, telegram], fig) => [
    id,
    { id, name, telegram, look: { ...LOOKS[id]!, ground: GROUND[fig % 11]! } },
  ]),
);

const ci = (
  who: string,
  week: number,
  from: number,
  due: number,
  more: Partial<Item> = {},
): Item => ({
  id: `ci-${who}`,
  who,
  kind: 'checkin',
  week,
  from: NOW + from,
  due: NOW + due,
  ...more,
});
const ITEMS: Item[] = [
  ci('mahmoud', 6, -50 * H, -26 * H),
  {
    id: 'pl-omar',
    who: 'omar',
    kind: 'plan',
    from: NOW - 187 * H - 40,
    due: NOW - 19 * H - 40,
    halves: { workout: true, food: false },
  },
  ci('heba', 3, -27 * H, -3 * H),
  ci('salma', 11, -23 * H - 10, 50),
  ci('youssef', 9, -21 * H - 40, 140),
  ci('karim', 5, -19 * H - 55, 245),
  ci('nadine', 4, -18 * H - 10, 350),
  ci('mazen', 2, -15 * H - 30, 510),
  ci('tarek', 7, -280, 1160, { fresh: true }),
  ci('mona', 3, -220, 1220),
  ci('dina', 8, -100, 1340),
  ci('ahmed', 14, -20, 2740),
  {
    id: 'pl-yasmin',
    who: 'yasmin',
    kind: 'plan',
    from: NOW - 26 * H,
    due: 6 * DAY + 18 * H,
    halves: { workout: false, food: false },
  },
  {
    id: 'fd-laila',
    who: 'laila',
    kind: 'food',
    from: NOW - 26 * H,
    due: null,
    food: { ar: 'الشوفان', en: 'Oats' },
    words: 'الشوفان بيعملي انتفاخ كل يوم الصبح، ممكن حاجة تانية تشبّع؟',
  },
  {
    id: 'fd-nadine',
    who: 'nadine',
    kind: 'food',
    from: NOW - 5 * H,
    due: null,
    food: { ar: 'صدور الفراخ', en: 'Chicken breast' },
    words: 'زهقت من الفراخ في الغدا.',
    prepared: { ar: 'سمك بلطي', en: 'Tilapia' },
  },
  {
    id: 'fd-shady',
    who: 'shady',
    kind: 'food',
    from: NOW - 2 * H,
    due: null,
    food: { ar: 'الأرز الأبيض', en: 'White rice' },
    words: 'مسافر أسبوع ومش هعرف أطبخ رز.',
  },
];
const FINISHED: Finished[] = [
  { id: 'dn-1', who: 'rami', kind: 'checkin', at: 485 },
  { id: 'dn-2', who: 'esraa', kind: 'checkin', at: 520 },
  { id: 'dn-3', who: 'adham', kind: 'food', at: 560 },
  { id: 'dn-4', who: 'farida', kind: 'checkin', at: 655 },
  { id: 'dn-5', who: 'ziad', kind: 'plan', at: 690 },
  { id: 'dn-6', who: 'lina', kind: 'checkin', at: 730 },
  { id: 'dn-7', who: 'marwan', kind: 'checkin', at: 795 },
];
const START = { ar: 'استمارة البداية', en: 'Intake form' };
const OWED: Owed[] = [
  { id: 'ow-nada', who: 'nada', form: START, must: true, due: -2 * DAY },
  { id: 'ow-hazem', who: 'hazem', form: START, must: true, due: 0 },
  {
    id: 'ow-reem',
    who: 'reem',
    form: { ar: 'استمارة القياسات', en: 'Measurements form' },
    must: false,
    due: -5 * DAY,
  },
];
const daysOf = (items: Item[]) =>
  Array.from({ length: 7 }, (_, k) => ({
    day: k + 1,
    n: items.filter((i) => i.due !== null && Math.floor(i.due / DAY) === k + 1)
      .length,
  }));
const headsOf = (items: Item[], finished: Finished[]): Day['heads'] => ({
  all: seats(items, NOW, null, []).length,
  late: seats(items, NOW, 'late', []).length,
  today: seats(items, NOW, 'today', []).length,
  later: seats(items, NOW, 'later', []).length,
  done: finished.length,
});
const make = (
  items: Item[],
  finished: Finished[],
  owed: Owed[],
  more: Partial<Day> = {},
): Day => ({
  now: NOW,
  cal: { today: '2026-12-31' },
  people: PEOPLE,
  items,
  finished,
  owed,
  owedTotal: owed.length,
  totals: count(items, finished, NOW),
  heads: headsOf(items, finished),
  days: daysOf(items),
  failed: [],
  ...more,
});

const HARD = [
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Alexandra-Marie Papadopoulos',
  'م',
  'Mariam Adel El-Sayed',
];
function many(late: number, today: number, missed: number[] = []): Day {
  const people = { ...PEOPLE };
  const items: Item[] = [];
  const ids = Object.keys(PEOPLE);
  const add = (
    k: number,
    from: number,
    due: number,
    kind: Kind = 'checkin',
  ) => {
    const id = `m${k}`;
    const like = PEOPLE[ids[k % ids.length]!]!;
    people[id] = {
      ...like,
      id,
      name: k % 9 === 4 ? HARD[Math.floor(k / 9) % 4]! : like.name,
    };
    items.push({
      id: `mi${k}`,
      who: id,
      kind,
      week: (k % 14) + 1,
      from: NOW + from,
      due: NOW + due,
    });
  };
  for (let k = 0; k < Math.min(late, 14); k++)
    add(
      k,
      -(160 - k * 9) * H,
      -(136 - k * 9) * H,
      k % 6 === 5 ? 'plan' : 'checkin',
    );
  for (let k = 0; k < Math.min(today, 40); k++)
    add(20 + k, -(23 * H) + k * 20, 12 + ((k * 137) % 601));
  for (let k = 0; k < 3; k++)
    add(60 + k, -(200 - k * 40), DAY - 820 + 560 + k * 45);
  items.push(...ITEMS.filter((i) => i.kind === 'food'));
  const foods = ITEMS.filter((i) => i.kind === 'food');
  const more = late > 100 ? 12 : 1;
  for (let k = 0; k < more; k++) {
    const id = `f${k}`;
    people[id] = { ...PEOPLE[ids[(k * 5 + 7) % ids.length]!]!, id };
    items.push({
      ...foods[(k + 2) % 3]!,
      prepared: undefined,
      id: `mf${k}`,
      who: id,
      from: NOW - (30 + k * 7) * H,
    });
  }
  const owed: Owed[] = Array.from({ length: late > 100 ? 30 : 12 }, (_, k) => {
    const id = `o${k}`;
    people[id] = { ...PEOPLE[ids[(k * 3 + 2) % ids.length]!]!, id };
    return {
      ...OWED[k % 5 === 0 ? 0 : 2]!,
      id: `mo${k}`,
      who: id,
      due: -(1 + ((k * 5) % 13)) * DAY,
    };
  });
  const base = make(items, FINISHED, owed, { people });
  const totals = base.totals;
  totals.late = {
    checkin: late > 100 ? late - 12 : late - 1,
    plan: late > 100 ? 12 : 1,
    food: 0,
  };
  totals.today = { checkin: today, plan: 0, food: 0 };
  totals.later = {
    checkin: late > 100 ? 124 : 9,
    plan: late > 100 ? 6 : 2,
    food: late > 100 ? 42 : 4,
  };
  const open = Array.from({ length: 24 }, (_, h) =>
    h < 13 ? 0 : Math.round((today / 11) * (0.5 + ((h * 7) % 10) / 9)),
  );
  open[23]! += today - open.reduce((a, b) => a + b, 0);
  if (open[23]! < 0) {
    open[15]! += open[23]!;
    open[23] = 0;
  }
  return {
    ...base,
    totals,
    ...(today > 40
      ? {
          hours: {
            open,
            late: Array.from({ length: 24 }, (_, h) => missed[h - 9] ?? 0),
            done: Array.from(
              { length: 24 },
              (_, h) =>
                FINISHED.filter((f) => Math.floor(f.at / 60) === h).length,
            ),
          },
        }
      : {}),
    days: Array.from({ length: 7 }, (_, k) => ({
      day: k + 1,
      n: late > 100 ? [52, 31, 18, 0, 14, 9, 6][k]! : [4, 2, 0, 1, 3, 0, 1][k]!,
    })),
    owedTotal: late > 100 ? 64 : 12,
    heads: {
      ...base.heads,
      all: late > 100 ? 1184 : 41,
      late: late > 100 ? 1022 : late,
      today,
      later: late > 100 ? 158 : 13,
    },
  };
}

export const CASES = {
  busy: () => make(ITEMS, FINISHED, OWED),
  one: () => make([ITEMS[4]!], FINISHED.slice(0, 1), []),
  quiet: () =>
    make(
      ITEMS.filter((i) => i.due !== null && i.due > DAY),
      FINISHED.slice(0, 3),
      [],
    ),
  clear: () => make([], FINISHED, []),
  empty: () => make([], [], []),
  many: () => many(9, 31),
  /* 1,369 open check-ins, as in the gym of 10,000. */
  huge: () => many(1216, 41),
  /* The same day with work missed since the morning: 9 of the 1,216 were due today. */
  missed: () => many(1216, 41, [2, 0, 4, 1, 2]),
  partial: () =>
    make(
      ITEMS.filter((i) => i.kind !== 'food'),
      FINISHED,
      [],
      { failed: ['food', 'owed'] },
    ),
  /* Check-ins could not be read; plans and food could. */
  nocheck: () =>
    make(
      ITEMS.filter((i) => i.kind !== 'checkin'),
      FINISHED,
      OWED,
      { failed: ['checkin'] },
    ),
  /* Nothing else is open, so an empty line would look like a finished day. */
  blind: () => make([], FINISHED, OWED, { failed: ['checkin'] }),
  failed: () =>
    make([], [], [], { failed: ['checkin', 'plan', 'food', 'done', 'owed'] }),
} satisfies Record<string, () => Day>;
export type CaseName = keyof typeof CASES;
export const isCase = (x: string): x is CaseName => x in CASES;

/** What the preview would fetch after a press. Two or three short answers, picked by the server. */
export const ANSWERS: Record<
  string,
  { q: { ar: string; en: string }; a: string }[]
> = {
  mahmoud: [
    {
      q: { ar: 'حاسس بإيه الأسبوع ده؟', en: 'How did this week feel?' },
      a: 'الركبة اليمين بتوجعني في السكوات من يوم الاتنين.',
    },
    { q: { ar: 'الوزن', en: 'Weight' }, a: '84.2 كجم، نزل 0.8' },
    { q: { ar: 'التزامك بالأكل', en: 'Sticking to the plan' }, a: '8 من 10' },
  ],
};
export const ANSWERS_ELSE = [
  {
    q: { ar: 'حاسس بإيه الأسبوع ده؟', en: 'How did this week feel?' },
    a: 'أحسن من اللي فات، بس النوم قليل شوية.',
  },
  { q: { ar: 'الوزن', en: 'Weight' }, a: '71.5 كجم، نزل 0.4' },
];
