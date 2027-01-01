'use client';

import { useSearchParams } from 'next/navigation';
import { useDeckPage } from '../../po/deck/context';
import { useShellCopy } from '../../shell/wo/hooks';
import { Finance } from '../me/finance/Finance';
import {
  dayIn,
  halves,
  REASONS,
  reasonOf,
  sum,
  type Event,
  type Kind,
  type MonthPoints,
  type Pay,
} from '../me/finance/model';
import { LangCtx } from '../me/finance/parts';

const WS = '00000000-0000-4000-8000-0000000000a1';
/** Invented lines of one coach in one gym: month, day, kind, points, client. */
const LINES: [string, number, Kind, number, string?][] = [
  ['2026-12', 3, 'plan_nutrition', 0.5, 'سلمى عادل'],
  ['2026-12', 3, 'plan_workout', 0.5, 'سلمى عادل'],
  ['2026-12', 8, 'plan_nutrition', 0.5, 'Omar Khaled'],
  ['2026-12', 9, 'checkin_delay', -0.5, 'محمود سعيد'],
  ['2026-12', 11, 'checkin_coverage', 0.5, 'هنا مصطفى'],
  ['2026-12', 15, 'plan_delay', -1, 'طارق منصور'],
  ['2026-12', 19, 'plan_workout', 0.5, 'نادين فؤاد'],
  ['2026-12', 22, 'results', 2],
  ['2026-11', 5, 'plan_workout', 0.5, 'مازن شريف'],
  ['2026-11', 12, 'checkin_coverage', 0.5, 'رنا شريف'],
  ['2026-11', 28, 'results', 3],
  ['2026-10', 6, 'plan_nutrition', 0.5, 'Laila Fathy'],
  ['2026-10', 14, 'plan_delay', -1, 'كريم أشرف'],
  ['2026-10', 21, 'checkin_delay', -0.5, 'كريم أشرف'],
];
const EVENTS: Event[] = LINES.map(([month, d, kind, points, name], i) => ({
  id: `line-${i}`,
  ws: WS,
  kind,
  points: points.toFixed(2),
  at: `${month}-${String(d).padStart(2, '0')}T10:00:00Z`,
  month,
  client: name ? { name } : null,
  cause: kind === 'checkin_delay' ? 'missed' : null,
}));
const sums = (es: Event[]) => ({
  up: sum(es.filter((e) => halves(e.points) > 0)),
  down: sum(es.filter((e) => halves(e.points) < 0)),
  n: es.length,
});
const monthOf = (month: string, ws: string, name: string): MonthPoints => {
  const events = EVENTS.filter((e) => e.month === month)
    .map((e) => ({ ...e, ws }))
    .reverse();
  const all = sums(events);
  return {
    month,
    net: all.up + all.down,
    up: all.up,
    down: all.down,
    count: all.n,
    ups: events.filter((e) => halves(e.points) > 0).length,
    downs: events.filter((e) => halves(e.points) < 0).length,
    closed: month < '2026-12',
    salaryMonth: month,
    gyms: events.length ? [{ ws, name, left: false, ...all }] : [],
    reasons: REASONS.map((key) => ({
      key,
      ...sums(events.filter((e) => reasonOf(e) === key)),
    })).filter((r) => r.n),
    days: [...new Set(events.map((e) => dayIn(e, month)))]
      .sort((a, b) => a - b)
      .map((d) => {
        const es = events.filter((e) => dayIn(e, month) === d);
        return { d, net: sum(es), n: es.length };
      }),
    events,
    pending: [],
  };
};
const pay = (
  month: string,
  paid: [total: string, points: string, on: string] | null,
  adjustments: Pay['adjustments'] = [],
): Pay => ({
  month,
  status: 'ok',
  basic: '10000.00',
  currency: 'EGP',
  approved: !!paid,
  approvedTotal: paid?.[0] ?? null,
  markedPaidOn: paid?.[2] ?? null,
  incentives: adjustments.length ? '750.00' : '0.00',
  deductions: '0.00',
  pointsFrom: month,
  pointsStatus: paid ? 'paid' : 'open',
  pointsAmount: paid?.[1] ?? null,
  adjustments,
});
const PAY = [
  pay('2026-10', ['10000.00', '0.00', '2026-11-01']),
  pay('2026-11', ['10600.00', '600.00', '2026-12-01']),
  pay('2026-12', null, [
    { amountMinor: '75000', reason: 'يوم التدريب المفتوح', on: '2026-12-18' },
  ]),
];
const NOW = '2026-12-24';

/** The real My work on an invented month that is the same at every hour: scenario=busy | new. */
export function TrainerShowcaseMe() {
  const fresh = useSearchParams().get('scenario') === 'new';
  const { locale } = useShellCopy();
  const deck = useDeckPage();
  const ws = deck.ws?.id ?? WS;
  const name = deck.ws?.label ?? 'Nile Strength Club';
  const months = fresh ? [] : ['2026-10', '2026-11'];
  const points = [...months, '2026-12'].map((m) => monthOf(m, ws, name));
  return (
    <LangCtx.Provider value={locale === 'ar' ? 'ar' : 'en'}>
      <Finance
        me={{
          now: NOW,
          points: fresh
            ? points.map((m) => ({
                ...m,
                ...{ net: 0, up: 0, down: 0, count: 0, ups: 0, downs: 0 },
                ...{ gyms: [], reasons: [], days: [], events: [] },
              }))
            : points,
          pay: fresh ? [{ ...pay('2026-12', null), basic: null }] : PAY,
        }}
        ws={ws}
        goTo={() => {}}
        names={{ [ws]: name }}
        work={() =>
          fresh
            ? {
                ws,
                ...{ checkin: 0, food: 0, plan: 0, late: 0 },
                month: { sent: 0, done: 0 },
              }
            : {
                ws,
                ...{ checkin: 5, food: 1, plan: 2, late: 2 },
                month: { sent: 31, done: 26 },
              }
        }
        port={async () => ({ lines: [], next: null })}
        lost={{}}
        retry={async () => {}}
      />
    </LangCtx.Provider>
  );
}
