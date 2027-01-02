/** Invented gyms and updates for /showcase/tp-frame (T02-C-frame). A case may end in `-today`: Priorities gone into Today. */
import type { StaffNotice } from '../../../lib/progress-coaching/food-replacement/notice-projection';
import { gymsFor, HELIO, NILE, type OwnerCase } from './ownerCases';

export const TP_CASES = [
  'one',
  'twin',
  'orange',
  'green',
  'red',
  'black',
  'pale',
  'plain',
  'long',
  'suspended',
  'failed',
  'slow',
  'quiet',
  'big',
  'trap',
  /* Two branches, one colour, nearly one name: the sign alone cannot tell them apart. */
  'same',
  /* One gym with its own logo, one without. */
  'logo',
  /* Lab 5: the frame's own count carries no work; a page hands the numbers over (summary-test). */
  'summary',
  /* tp-lab-32: the frame asks R1 itself; one, two and five gyms, and two with one part failed ("at least"). */
  'solo',
  'partial',
  'five',
  'pair',
] as const;
export type TpCase = (typeof TP_CASES)[number];

export function tpCase(raw: string) {
  const today = raw.endsWith('-today');
  const kind = (today ? raw.slice(0, -6) : raw) as TpCase;
  return (TP_CASES as readonly string[]).includes(kind)
    ? { kind, stage: today ? ('today' as const) : ('frame' as const) }
    : null;
}

export function tpGyms(kind: TpCase) {
  const as: Partial<Record<TpCase, OwnerCase>> = {
    failed: 'twin',
    quiet: 'empty',
    big: 'twin',
    summary: 'twin',
    solo: 'one',
    partial: 'twin',
    pair: 'twin',
  };
  if (kind === 'five') return gymsFor('eleven').slice(0, 5);
  return gymsFor(as[kind] ?? (kind as OwnerCase));
}

const H = 36e5;
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NAMES: Record<string, readonly string[]> = {
  [NILE]: [
    'عبدالرحمن محمد عبدالفتاح الشرقاوي',
    'Mariam Adel',
    'م',
    'Omar Khaled',
    'سلمى عادل',
  ],
  [HELIO]: ['Farida Lotfy', 'زياد منصور', 'Laila Hamdy', 'Adham Reda'],
};
const names = (ws: string) => NAMES[ws] ?? ['Nour Hassan', 'هنا مصطفى'];

/** The open work of one gym, as the server would count it (T02-B's personal counts, simulated). */
export function tpOpenWork(kind: TpCase, ws: string) {
  if (kind === 'quiet') return { review: 0, replacement: 0, plan: 0 };
  if (kind === 'big') return { review: 1369, replacement: 42, plan: 18 };
  return ws === HELIO
    ? { review: 11, replacement: 3, plan: 2 }
    : { review: 4, replacement: 2, plan: 1 };
}

export function tpNotices(kind: TpCase, ws: string): StaffNotice[] {
  if (kind === 'quiet') return [];
  const now = Date.now();
  const n = names(ws);
  const base = ws === HELIO ? 100 : 0;
  const one = (
    i: number,
    k: StaffNotice['kind'],
    hours: number,
    more: Partial<StaffNotice> = {},
  ): StaffNotice => ({
    noticeId: `${ws}-n${i}`,
    workspaceId: ws,
    kind: k,
    requestId: ID(base + 50 + i),
    createdAt: new Date(now - hours * H).toISOString(),
    readAt: i > 4 ? new Date(now - (hours - 1) * H).toISOString() : null,
    clientName: n[i % n.length],
    clientId: ID(base + (i % n.length) + 1),
    ...more,
  });
  const list = [
    one(1, 'checkin_overdue', 30, {
      dueAt: new Date(now - 6 * H).toISOString(),
    }),
    one(2, 'checkin_due_soon', 3, {
      dueAt: new Date(now + 5 * H).toISOString(),
    }),
    one(3, 'food_replacement_open', 4),
    one(4, 'plan_overdue', 60, {
      dueAt: new Date(now - 20 * H).toISOString(),
      planTab: 'nutrition',
    }),
    one(5, 'subscription_expiring_t3', 26, { expiryDate: '2 Jan' }),
    one(6, 'client_assigned', 50),
    one(7, 'monthly_quality_reminder', 72, {
      clientName: undefined,
      clientId: undefined,
    }),
  ];
  if (kind !== 'big') return list;
  /* A gym of 10,000: the panel shows the latest, the number says how many. */
  return Array.from({ length: 60 }, (_, i) =>
    one(10 + i, i % 3 ? 'checkin_overdue' : 'checkin_due_soon', 2 + i, {
      readAt: null,
      dueAt: new Date(now - (i - 3) * H).toISOString(),
    }),
  ).concat(list);
}
export const tpUnread = (kind: TpCase, list: readonly StaffNotice[]) =>
  kind === 'big' ? 1284 : list.filter((x) => !x.readAt).length;
export const tpClientName = (ws: string, id: string) => {
  const n = names(ws);
  const i = Number(id.slice(-12)) - (ws === HELIO ? 101 : 1);
  return n[i] ?? null;
};
