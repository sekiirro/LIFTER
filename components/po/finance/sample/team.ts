/** The people of the samples: the same ones as on the Team page, with the same faces. Nobody here is real. */
import { finishOf } from '../../deck/core';
import { anyone, type Figure } from '../../people/figure';

export type Role = 'owner' | 'coach' | 'sales';
export type Place = { ws: string; since: string; clients: number };
export type Left = { ws: string; since: string; until: string };
export type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  added: string;
  places: Place[];
  left: Left[];
  /** Null once they have opened their link. */
  invite: { sentAt: number; times: number } | null;
  joined: string | null;
  seen: number | null;
  pay: { minor: number; currency: string; month: string } | null;
};
export type Workspace = {
  id: string;
  name: string;
  finish: number;
  clients: number;
};

const place = (id: string, name: string): Workspace => ({
  id,
  name,
  finish: finishOf(id),
  clients: 0,
});
const FIVE = [
  { ...place('ws-nile', 'Nile Strength Club'), finish: 1 },
  { ...place('ws-zamalek', 'Zamalek Performance'), finish: 4 },
  { ...place('ws-alex', 'Alex Coastal Fitness'), finish: 0 },
  { ...place('ws-riyadh', 'Riyadh Online Coaching'), finish: 6 },
  { ...place('ws-giza', 'Giza Iron House'), finish: 3 },
];
const MORE = [
  'Maadi Barbell House',
  'Heliopolis Athletics',
  'Dokki Movement Co',
  'Sheikh Zayed Lab',
  'Mansoura Training Hall',
  'Smouha Ladies Club',
  'Hurghada Boxing Gym',
].map((n, i) => place(`ws-m${i}`, n));

const day = (iso: string) => `${iso}T09:00:00Z`;
type Row = [
  name: string,
  email: string,
  role: Role,
  added: string,
  places: string,
  extra?: {
    sent?: number;
    times?: number;
    left?: Left[];
    seen?: number;
    pay?: [number, string];
  },
];
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
/* places: "nile 14 2024-03-03, alex 4 2025-01-10" */
const FULL: Row[] = [
  [
    'Laila Mansour',
    'laila.mansour',
    'owner',
    '2026-12-24',
    'giza',
    { sent: 22 * MIN },
  ],
  [
    'Hossam Fathy',
    'hossam.fathy',
    'coach',
    '2026-12-22',
    'giza',
    { sent: 2 * DAY, times: 2, pay: [9000, 'EGP'] },
  ],
  [
    'أحمد رجب',
    'ahmed.ragab',
    'sales',
    '2026-12-24',
    'nile',
    { sent: 5 * HOUR, pay: [7500, 'EGP'] },
  ],
  [
    'مريم سامي',
    'mariam.samy',
    'owner',
    '2024-02-03',
    'nile, zamalek 0 2024-05-20',
    { seen: 40 * MIN },
  ],
  [
    'Tarek Nabil',
    'tarek.nabil',
    'owner',
    '2024-06-18',
    'alex',
    { seen: 3 * HOUR },
  ],
  [
    'هشام الدسوقي',
    'hesham.eldesouky',
    'owner',
    '2025-01-12',
    'riyadh, giza 0 2025-08-02',
    { seen: DAY },
  ],
  [
    'كريم محمود',
    'karim.mahmoud',
    'coach',
    '2024-03-03',
    'nile 14, zamalek 9 2024-06-11, alex 4 2025-09-01',
    { seen: 12 * MIN, pay: [14000, 'EGP'] },
  ],
  [
    'Yasmin Ali',
    'yasmin.ali',
    'coach',
    '2024-04-21',
    'nile 11',
    { seen: HOUR, pay: [11000, 'EGP'] },
  ],
  [
    'عمر حسن',
    'omar.hassan',
    'coach',
    '2024-07-09',
    'zamalek 12, riyadh 8 2025-02-14',
    { seen: 5 * HOUR, pay: [12500, 'EGP'] },
  ],
  [
    'سلمى إبراهيم',
    'salma.ibrahim',
    'coach',
    '2024-09-30',
    'nile 7, giza 6 2025-08-02',
    { seen: 26 * HOUR, pay: [10500, 'EGP'] },
  ],
  [
    'Hana Fouad',
    'hana.fouad',
    'coach',
    '2024-11-05',
    'alex 13',
    { seen: 2 * HOUR, pay: [11500, 'EGP'] },
  ],
  [
    'مصطفى عادل',
    'mostafa.adel',
    'coach',
    '2025-01-19',
    'riyadh 16',
    { seen: 30 * MIN, pay: [420, 'USD'] },
  ],
  [
    'Omar Sherif',
    'omar.sherif',
    'coach',
    '2025-03-02',
    'riyadh 10, giza 5 2025-10-12',
    { seen: 9 * HOUR, pay: [380, 'USD'] },
  ],
  [
    'نورهان خالد',
    'nourhan.khaled',
    'coach',
    '2025-04-16',
    'zamalek 6, nile 3 2026-02-01',
    { seen: 3 * DAY, pay: [9500, 'EGP'] },
  ],
  [
    'Youssef Gamal',
    'youssef.gamal',
    'coach',
    '2025-08-28',
    'alex 7',
    { seen: 7 * HOUR, pay: [9000, 'EGP'] },
  ],
  [
    'دينا رؤوف',
    'dina.raouf',
    'coach',
    '2025-10-12',
    'giza 9',
    { seen: 50 * MIN, pay: [9800, 'EGP'] },
  ],
  [
    'فرح ياسر',
    'farah.yasser',
    'coach',
    '2026-12-20',
    'nile 0',
    { seen: 4 * HOUR, pay: [8000, 'EGP'] },
  ],
  [
    'Adam Wael',
    'adam.wael',
    'coach',
    '2025-05-06',
    '',
    {
      seen: 24 * DAY,
      pay: [8500, 'EGP'],
      left: [
        { ws: 'ws-nile', since: day('2025-05-06'), until: day('2026-11-30') },
      ],
    },
  ],
  [
    'نور الشريف',
    'nour.elsherif',
    'sales',
    '2024-05-20',
    'nile, zamalek',
    { seen: 25 * MIN, pay: [9000, 'EGP'] },
  ],
  [
    'Dina Kamal',
    'dina.kamal',
    'sales',
    '2024-12-01',
    'alex',
    { seen: 6 * HOUR, pay: [8500, 'EGP'] },
  ],
  [
    'Sherif Zaki',
    'sherif.zaki',
    'sales',
    '2025-02-11',
    'riyadh, giza 0 2025-08-20',
    { seen: 2 * DAY, pay: [9200, 'EGP'] },
  ],
];
const SMALL: Row[] = [
  [
    'Lab Workspace Owner',
    'workspace.owner',
    'owner',
    '2026-12-22',
    'nile',
    { seen: 2 * HOUR },
  ],
  [
    'Karim Mahmoud',
    'coach.01',
    'coach',
    '2026-12-22',
    'nile 5',
    { seen: 3 * HOUR, pay: [9000, 'EGP'] },
  ],
  [
    'Yasmin Ali',
    'coach.02',
    'coach',
    '2026-12-22',
    'nile 4',
    { seen: 4 * HOUR, pay: [9000, 'EGP'] },
  ],
  [
    'Omar Hassan',
    'coach.03',
    'coach',
    '2026-12-22',
    'nile 4',
    { seen: DAY, pay: [9000, 'EGP'] },
  ],
  [
    'Salma Ibrahim',
    'coach.04',
    'coach',
    '2026-12-22',
    'nile 4',
    { seen: DAY, pay: [9000, 'EGP'] },
  ],
];
const FIRST =
  'أمير,Mina,سارة,Ziad,هبة,Rami,ليلى,Khaled,منى,Seif,جميلة,Tamer,رنا,Fady,وليد,Nada,إسلام,Jana,باسم,Aya,زياد,Marwan,شيماء,Hady'.split(
    ',',
  );
const LAST =
  'فؤاد,Soliman,عبد الله,Hegazy,منير,Barakat,شوقي,Lotfy,الجندي,Wahba,رمزي,Fahmy,توفيق,Saleh,النجار,Morsi'.split(
    ',',
  );

function build(
  [name, mail, role, added, places, x = {}]: Row,
  i: number,
  all: readonly Workspace[],
  now: number,
): Person {
  const invited = x.sent !== undefined;
  return {
    id: `p-${mail.replace(/\./g, '-')}-${i}`,
    name,
    email: `${mail}@example.test`,
    role,
    added: day(added),
    places: places
      ? places.split(',').map((s) => {
          const [ws, n = '0', since = added] = s.trim().split(' ');
          return {
            ws: all.find((w) => w.id.endsWith(`-${ws}`))!.id,
            since: day(since!),
            clients: Number(n),
          };
        })
      : [],
    left: x.left ?? [],
    invite: invited ? { sentAt: now - x.sent!, times: x.times ?? 1 } : null,
    joined: invited ? null : day(added),
    seen: x.seen === undefined ? null : now - x.seen,
    pay: x.pay
      ? { minor: x.pay[0] * 100, currency: x.pay[1], month: added.slice(0, 7) }
      : null,
  };
}

export function team(
  state: 'full' | 'small' | 'huge',
  now: number,
): { people: Person[]; workspaces: Workspace[] } {
  const workspaces =
    state === 'huge'
      ? [...FIVE, ...MORE]
      : state === 'small'
        ? FIVE.slice(0, 2)
        : FIVE;
  let rows = state === 'small' ? SMALL : FULL;
  if (state === 'huge') {
    const keys = workspaces.map((w) => w.id.slice(3));
    rows = [
      ...FULL,
      ...Array.from({ length: 43 }, (_, i): Row => {
        /* Scripts are never mixed inside one name. */
        const f = FIRST[i % FIRST.length]!,
          l = LAST[((i % FIRST.length) % 2) + 2 * ((i * 5) % 8)]!;
        const role: Role =
          i % 9 === 0 ? 'owner' : i % 5 === 3 ? 'sales' : 'coach';
        const a = keys[(i * 5 + 5) % keys.length]!,
          b = keys[(i * 7 + 2) % keys.length]!;
        const n = role === 'coach' ? 3 + ((i * 7) % 15) : 0;
        return [
          `${f} ${l}`,
          `member.${i + 10}`,
          role,
          `2025-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + ((i * 3) % 27)).padStart(2, '0')}`,
          a !== b && i % 3 === 0
            ? `${a} ${n}, ${b} ${Math.ceil(n / 2)}`
            : `${a} ${n}`,
          {
            seen: (i % 8) * 5 * HOUR + 3 * HOUR,
            pay: role === 'owner' ? undefined : [8000 + (i % 7) * 500, 'EGP'],
          },
        ];
      }),
    ];
  }
  const people = rows.map((r, i) => build(r, i, workspaces, now));
  return {
    people,
    workspaces: workspaces.map((w) => ({
      ...w,
      clients: people.reduce(
        (n, p) => n + (p.places.find((x) => x.ws === w.id)?.clients ?? 0),
        0,
      ),
    })),
  };
}

type Short = [
  head: string,
  face: string,
  body: string,
  beard?: string,
  glasses?: string,
  skin?: number,
  hair?: number,
  wear?: number,
];
/** The sample team, as if each had been chosen when the account was made. */
const LOOKS: Record<string, Short> = {
  'laila-mansour': ['Medium Bangs', 'Smile', 'Sweater', '', '', 0, 0, 6],
  'hossam-fathy': ['Short 4', 'Smile', 'Striped Tee', 'Full', '', 2, 0, 5],
  'ahmed-ragab': ['Twists', 'Cute', 'Button Shirt 2', '', 'Glasses 2', 1, 0, 2],
  'mariam-samy': ['Long', 'Calm', 'Blazer Black Tee', '', '', 1, 0, 7],
  'tarek-nabil': [
    'Gray Short',
    'Smile',
    'Polo and Sweater',
    'Moustache 9',
    'Glasses',
    1,
    0,
    3,
  ],
  'hesham-eldesouky': [
    'No Hair 1',
    'Smile Teeth Gap',
    'Shirt and Coat',
    'Full 3',
    '',
    2,
    0,
    2,
  ],
  'karim-mahmoud': ['Pomp', 'Cheeky', 'Hoodie', '', '', 1, 0, 0],
  'yasmin-ali': ['Long Curly', 'Smile Big', 'Striped Tee', '', '', 2, 0, 4],
  'omar-hassan': ['Shaved 1', 'Calm', 'Turtleneck', 'Full 2', '', 1, 0, 0],
  'salma-ibrahim': ['Hijab', 'Smile', 'Coffee', '', '', 0, 0, 5],
  'hana-fouad': ['Bun', 'Cute', 'jacket-polka-dots', '', 'Glasses 3', 0, 0, 1],
  'mostafa-adel': [
    'Flat Top',
    'Driven',
    'Button Shirt 1',
    'Goatee 2',
    '',
    3,
    0,
    8,
  ],
  'omar-sherif': ['Short 5', 'Smile', 'jacket', '', '', 1, 0, 0],
  'nourhan-khaled': ['Bangs 2', 'Calm', 'Explaining', '', '', 0, 0, 3],
  'youssef-gamal': ['Dreads 2', 'Smile', 'Paper', 'Chin', '', 3, 0, 0],
  'dina-raouf': ['Hijab', 'Calm', 'Macbook', '', 'Glasses 2', 1, 0, 6],
  'farah-yasser': [
    'Medium 3',
    'Eating Happy',
    'Tee Arms Crossed',
    '',
    '',
    1,
    0,
    0,
  ],
  'adam-wael': ['hat-beanie', 'Contempt', 'Tee 1', 'Full 4', '', 1, 2, 5],
  'nour-elsherif': ['Shaved 3', 'Cheeky', 'Whatever', '', 'Glasses 5', 1, 0, 0],
  'dina-kamal': [
    'Gray Bun',
    'Smile',
    'Sweater Dots',
    '',
    'Glasses 5 b',
    0,
    0,
    0,
  ],
  'sherif-zaki': ['Short 2', 'Smile', 'Device', 'Moustache 7', '', 2, 0, 3],
  g1: ['Medium 2', 'Smile', 'Dress'],
  g2: ['Short 1', 'Smile', 'Tee 2', 'Full'],
  g3: ['Dreads 1', 'Smile', 'Hoodie'],
  'workspace-owner': ['Medium 1', 'Smile', 'Shirt and Coat', '', '', 1, 0, 7],
  'coach-01': ['Pomp', 'Cheeky', 'Hoodie', '', '', 1, 0, 0],
  'coach-02': ['Long Curly', 'Smile Big', 'Striped Tee', '', '', 2, 0, 4],
  'coach-03': ['Shaved 1', 'Calm', 'Turtleneck', 'Full 2', '', 1],
  'coach-04': ['Hijab', 'Smile', 'Coffee', '', '', 0, 0, 5],
};
/* Neighbours never share a ground. */
const SPREAD = [0, 3, 2, 5, 8, 1, 4, 10, 6, 7, 9];
const roll = (seed: string) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
};
export function lookOf(id: string, i: number): Figure {
  const known = LOOKS[id] ?? LOOKS[id.replace(/^p-/, '').replace(/-\d+$/, '')],
    ground = SPREAD[i % SPREAD.length]!;
  if (!known) return { ...anyone(roll(id)), ground };
  const [head, face, body, beard, glasses, skin = 1, hair = 0, wear = 0] =
    known;
  return {
    head,
    face,
    body,
    ...(beard ? { beard } : {}),
    ...(glasses ? { glasses } : {}),
    skin,
    hair,
    wear,
    ground,
  };
}
