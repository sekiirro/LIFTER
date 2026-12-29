/**
 * Invented clients for the Clients list and file, the same ones every time. Nobody here exists. Both the page's first answer and
 * the later ones come from here, so the sample behaves like the real list: search, filters, order, pages and place.
 */
import { figureFor } from '../../people/figure';
import type { ClientDirectoryRow } from '../../../../lib/client-directory/directory-v2';
import { add, between, dayOf } from '../model';
import type { Raw } from '../live';

export const GYMS = {
  nile: {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Nile Strength Club',
    many: 48,
  },
  helio: {
    id: '10000000-0000-4000-8000-000000000002',
    name: 'Nile Strength Club Heliopolis',
    many: 1200,
  },
  nour: {
    id: '10000000-0000-4000-8000-000000000003',
    name: 'ستوديو نور',
    many: 0,
  },
} as const;
export type GymKey = keyof typeof GYMS;
const id = (kind: number, n: number) =>
  `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const COACHES = [
  'Nadine Farouk',
  'كريم سمير',
  'Hana Mostafa',
  'Tarek Aziz',
].map((name, i) => ({ id: id(3, i + 1), name, look: figureFor(name, i) }));
export const PACKS = [
  { name: 'Essential', tier: 1, days: 30, minor: 90_000 },
  { name: 'Essential', tier: 1, days: 90, minor: 240_000 },
  { name: 'Performance', tier: 2, days: 90, minor: 390_000 },
  { name: 'Performance', tier: 2, days: 180, minor: 690_000 },
  { name: 'Elite Coaching', tier: 3, days: 90, minor: 630_000 },
].map((p, i) => ({ ...p, id: id(4, i + 1) }));

const FIRST =
  'Mariam Omar سلمى Youssef كريم Hana أحمد Nour ياسمين Tarek منى Adham Farida محمود Laila حسام Seif دينا Ziad ريم'.split(
    ' ',
  );
const LAST =
  'Adel الشرقاوي Nabil Khaled عبدالفتاح Fathy منصور El-Sayed Hegazy سالم Mostafa البدري Zaki Ramadan عثمان Gaber'.split(
    ' ',
  );
/** The ones every brief meets first. */
const FIXED = [
  ['Mariam Adel', 'mariam.adel'],
  ['عبدالرحمن محمد عبدالفتاح الشرقاوي', 'abdo.sharkawy'],
  ['Mariam Adel', 'mariam.elsayed_2027'],
  ['م', 'm'],
  ['Omar Khaled', 'omarkhaled'],
  ['سلمى عادل', 'salma.adel'],
] as const;

export type Person = {
  id: string;
  gym: GymKey;
  row: ClientDirectoryRow;
  sort: Record<'status' | 'package' | 'expiry' | 'urgency', string>;
  coach: number | null;
  pack: number;
  bucket: string;
  words: string;
  /** What the server would send for a row's drawing, and for the file. */
  term: Raw;
  weeks: Raw[];
  weights: [string, number][];
};
const mix = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) % 10_000) / 10_000;
};
const HOUR = 3_600_000;

function person(gym: GymKey, n: number, now: number): Person {
  const g = GYMS[gym],
    at = gym === 'nile' ? 1 : 2,
    r = (k: number) => mix(at * 100_000 + n, k),
    today = dayOf(now),
    cid = id(2, at * 100_000 + n);
  const fixed = FIXED[n],
    name =
      fixed?.[0] ??
      `${FIRST[Math.floor(r(1) * FIRST.length)]} ${LAST[Math.floor(r(2) * LAST.length)]}`,
    username = fixed?.[1] ?? `client.${at}${String(n).padStart(4, '0')}`;
  const p = r(3),
    owed = n < (gym === 'nile' ? 7 : 74);
  const life = owed
    ? n % 9 === 5
      ? 'expiring'
      : 'active'
    : p < 0.56
      ? 'active'
      : p < 0.62
        ? 'expiring'
        : p < 0.8
          ? 'expired'
          : p < 0.86
            ? 'frozen'
            : p < 0.92
              ? 'awaiting_activation'
              : p < 0.96
                ? 'pending_approval'
                : 'refunded';
  const pack = Math.floor(r(4) * PACKS.length),
    days = PACKS[pack]!.days,
    began = !['awaiting_activation', 'pending_approval'].includes(life),
    left =
      life === 'expiring'
        ? 1 + Math.floor(r(5) * 2)
        : life === 'expired'
          ? -1 - Math.floor(r(5) * 60)
          : life === 'refunded'
            ? 0
            : 4 + Math.floor(r(5) * (days - 5)),
    end = began ? add(today, left) : null,
    start = end ? add(end, -days) : null,
    back = life === 'frozen' && r(6) > 0.3 ? add(today, 3 + (n % 9)) : null;
  /* 0 to 11 days late, many of them by the same hour: a busy day has ties. */
  const late = owed ? (n < 3 ? 288 - n * 20 : (((n * 7) % 60) - 6) * 4) : 0;
  const running = life === 'active' || life === 'expiring';
  const planOwed = owed && n % 6 === 4,
    due = owed
      ? now - late * HOUR
      : running && r(7) < 0.5
        ? now + (8 + Math.floor(r(8) * 80)) * HOUR
        : null;
  const urgency =
    due === null
      ? 'LOW'
      : due <= now + 24 * HOUR
        ? 'HIGH'
        : due <= now + 72 * HOUR
          ? 'MID'
          : 'LOW';
  const weeks: Raw[] = [];
  if (start && end)
    for (let k = 1; k * 7 < days; k++) {
      const on = add(start, k * 7);
      if (on > today) break;
      const last = add(on, 7) > today,
        sent = Date.parse(`${on}T10:00:00Z`) + r(20 + k) * 30 * HOUR;
      if (last && owed && !planOwed)
        weeks.push({
          id: id(5, at * 100_000 + n * 60 + k),
          on,
          until: null,
          sent: new Date(due! - 24 * HOUR).toISOString(),
          seen: null,
          by: null,
        });
      else if (!last || sent < now - 30 * HOUR)
        weeks.push({
          id: id(5, at * 100_000 + n * 60 + k),
          on,
          until: `${add(on, 4)}T21:00:00Z`,
          ...(r(40 + k) < 0.12
            ? { sent: null, seen: null, by: null }
            : {
                sent: new Date(sent).toISOString(),
                seen: new Date(
                  sent + (3 + r(60 + k) * 19) * HOUR,
                ).toISOString(),
                by: COACHES[n % 4]!.id,
                mark: 'reported',
              }),
        });
    }
  const w0 = 62 + r(9) * 40,
    slope = (r(10) - 0.62) * 0.9;
  const weights = weeks.flatMap((w, k): [string, number][] =>
    w.sent
      ? [
          [
            w.on as string,
            Math.round((w0 + slope * k + (r(80 + k) - 0.5) * 0.8) * 10) / 10,
          ],
        ]
      : [],
  );
  const coach = n % 14 === 11 ? null : n % 4,
    space = name.indexOf(' '),
    secs = end ? (Date.parse(`${end}T00:00:00+02:00`) - now) / 1000 : null;
  const row: ClientDirectoryRow = {
    clientId: cid,
    workspaceId: g.id,
    workspaceName: g.name,
    platformUsername: username,
    telegramUsername: r(11) < 0.7 ? `${username.split('.')[0]}_tg` : null,
    firstName: space < 0 ? name : name.slice(0, space),
    lastName: space < 0 ? null : name.slice(space + 1),
    lifecycleState: life,
    effectiveExpiry: end ? `${end}T00:00:00+02:00` : null,
    remainingSeconds: running && secs !== null ? Math.round(secs) : null,
    elapsedSeconds: life === 'expired' ? Math.round(-secs!) : null,
    resumptionDate: back,
    packageVersionId: PACKS[pack]!.id,
    packageName:
      life === 'pending_approval' && r(12) < 0.4 ? null : PACKS[pack]!.name,
    packageTierRank: PACKS[pack]!.tier,
    purchasedDuration: days,
    responsibleTrainerName: coach === null ? null : COACHES[coach]!.name,
    isAssignedToMe: false,
    hasResponsibleTrainer: coach !== null,
    initialWorkoutDeliveredAt: began ? `${start}T08:00:00Z` : null,
    initialNutritionDeliveredAt: began ? `${start}T08:00:00Z` : null,
    joinedAt: `${add(start ?? today, -4)}T09:00:00Z`,
    urgency,
    pendingActivation: life === 'awaiting_activation',
    urgencyKind: due === null ? null : planOwed ? 'plan' : 'review',
    urgencyDueAt: due === null ? null : new Date(due).toISOString(),
    urgencyRemainingSeconds:
      due === null ? null : Math.round((due - now) / 1000),
    urgencySourceAssignmentId: due === null ? null : id(6, at * 100_000 + n),
    urgencySourceSubmissionId: owed ? id(7, at * 100_000 + n) : null,
  };
  return {
    id: cid,
    gym,
    row,
    coach,
    pack,
    bucket: !end
      ? 'awaiting_activation'
      : life === 'frozen'
        ? 'frozen'
        : left < 1
          ? 'expired'
          : left <= 3
            ? 'expiring_72h'
            : 'active_over_72h',
    words: `${name} ${username} ${row.telegramUsername ?? ''}`
      .normalize('NFKC')
      .toLowerCase(),
    sort: {
      status: `${life === 'pending_approval' ? 0 : 1}:${life}`,
      package: `${4 - PACKS[pack]!.tier}:${PACKS[pack]!.name}`,
      expiry: end ? `0:${end}` : '9',
      urgency: `${urgency === 'HIGH' ? 0 : urgency === 'MID' ? 1 : 2}:${due === null ? '9'.repeat(16) : String(due).padStart(16, '0')}`,
    },
    term: {
      id: id(8, at * 100_000 + n),
      how: 'first',
      pack: {
        id: PACKS[pack]!.id,
        version: PACKS[pack]!.id,
        name: PACKS[pack]!.name,
        days,
        tier: PACKS[pack]!.tier,
      },
      was: [],
      start,
      end,
      contract: end,
      price: PACKS[pack]!.minor,
      cur: 'EGP',
      payments: [
        {
          id: id(9, at * 100_000 + n),
          due: start,
          paid: start,
          booked: start,
          minor: PACKS[pack]!.minor,
          n: 1,
          of: 1,
          back: 0,
        },
      ],
      freezes: back
        ? [
            {
              id: id(6, 900_000 + n),
              on: add(today, -4),
              days: between(add(today, -4), back),
              held: between(add(today, -4), back),
              stopped: null,
              removed: false,
            },
          ]
        : [],
    },
    weeks,
    weights,
  };
}

const made = new Map<string, Person[]>();
/** Everybody in one gym, as of this quarter of an hour, so the server and the browser say the same. */
export function peopleOf(gym: GymKey, now: number): Person[] {
  const at = Math.floor(now / 900_000) * 900_000,
    key = `${gym}:${at}`;
  let list = made.get(key);
  if (!list) {
    if (made.size > 6) made.clear();
    list = Array.from({ length: GYMS[gym].many }, (_, n) => person(gym, n, at));
    made.set(key, list);
  }
  return list;
}
