/**
 * My Work's totals and lines (coach_points_months, coach_point_lines; 20270331022000), checked. Every total is the
 * database's; nothing is added up from a page. Points stay decimal text. Anything not whole is null.
 */
export const POINT_REASONS = [
  'plans',
  'cover',
  'results',
  'back',
  'hand',
  'missed',
  'refused',
  'delay',
  'planLate',
  'refund',
] as const;
export type PointReason = (typeof POINT_REASONS)[number];

type Sums = { up: string; down: string; n: number };
export type Named = { name: string } | null;
export type PointsMonth = {
  month: string;
  net: string;
  up: string;
  down: string;
  count: number;
  ups: number;
  downs: number;
  closed: boolean;
  salaryMonth: string | null;
  gyms: ({ ws: string; name: string; left: boolean } & Sums)[];
  reasons: ({ key: PointReason } & Sums)[];
  days: { d: number; net: string; n: number }[];
  pending: {
    ws: string;
    state: 'held' | 'revoked';
    points: string;
    month: string;
    week: string | null;
    at: string;
    client: Named;
  }[];
};
export type PointLine = {
  id: string;
  ws: string;
  kind: string;
  points: string;
  at: string;
  month: string;
  original: string | null;
  of: string | null;
  client: Named;
  week: string | null;
  dispute: { state: string; back: string | null } | null;
  cause: 'missed' | 'refused' | null;
};

type Raw = Record<string, unknown>;
const raw = (x: unknown): Raw | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Raw) : null;
const text = (x: unknown): x is string => typeof x === 'string';
const orNull = (x: unknown): x is string | null => x === null || text(x);
const count = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const points = (x: unknown): x is string => text(x) && /^-?\d+\.\d{2}$/.test(x);
/** Every item read, or null: a list with something missing would be wrong without saying so. */
function all<T>(x: unknown, one: (v: Raw) => T | null): T[] | null {
  if (!Array.isArray(x)) return null;
  const out: T[] = [];
  for (const v of x) {
    const r = raw(v);
    const item = r && one(r);
    if (!item) return null;
    out.push(item);
  }
  return out;
}
const named = (x: unknown): Named | undefined => {
  if (x === null) return null;
  const r = raw(x);
  return r && text(r.name) ? { name: r.name } : undefined;
};
const sums = (v: Raw): Sums | null =>
  points(v.up) && points(v.down) && count(v.n)
    ? { up: v.up, down: v.down, n: v.n }
    : null;

export function pointsMonthsFrom(
  x: unknown,
): { status: 'ok'; months: PointsMonth[] } | null {
  const d = raw(x);
  if (!d || d.status !== 'ok') return null;
  const months = all(d.months, (m): PointsMonth | null => {
    const gyms = all(m.gyms, (g) => {
      const s = sums(g);
      return s && text(g.ws) && text(g.name) && typeof g.left === 'boolean'
        ? { ws: g.ws, name: g.name, left: g.left, ...s }
        : null;
    });
    const reasons = all(m.reasons, (r) => {
      const s = sums(r);
      return s && (POINT_REASONS as readonly unknown[]).includes(r.key)
        ? { key: r.key as PointReason, ...s }
        : null;
    });
    const days = all(m.days, (v) =>
      count(v.d) && points(v.net) && count(v.n)
        ? { d: v.d, net: v.net, n: v.n }
        : null,
    );
    const pending = all(m.pending, (p) => {
      const client = named(p.client);
      return client !== undefined &&
        text(p.ws) &&
        (p.state === 'held' || p.state === 'revoked') &&
        points(p.points) &&
        text(p.month) &&
        orNull(p.week) &&
        text(p.at)
        ? {
            ws: p.ws,
            state: p.state as 'held' | 'revoked',
            points: p.points,
            month: p.month,
            week: p.week,
            at: p.at,
            client,
          }
        : null;
    });
    return gyms &&
      reasons &&
      days &&
      pending &&
      text(m.month) &&
      points(m.net) &&
      points(m.up) &&
      points(m.down) &&
      count(m.count) &&
      count(m.ups) &&
      count(m.downs) &&
      typeof m.closed === 'boolean' &&
      orNull(m.salary_month)
      ? {
          month: m.month,
          net: m.net,
          up: m.up,
          down: m.down,
          count: m.count,
          ups: m.ups,
          downs: m.downs,
          closed: m.closed,
          salaryMonth: m.salary_month,
          gyms,
          reasons,
          days,
          pending,
        }
      : null;
  });
  return months ? { status: 'ok', months } : null;
}

export function pointLinesFrom(
  x: unknown,
): { status: 'ok'; lines: PointLine[]; next: string | null } | null {
  const d = raw(x);
  if (!d || d.status !== 'ok' || !orNull(d.next)) return null;
  const lines = all(d.lines, (l): PointLine | null => {
    const client = named(l.client);
    const dispute = l.dispute === null ? null : raw(l.dispute);
    if (
      client === undefined ||
      (l.dispute !== null &&
        !(dispute && text(dispute.state) && orNull(dispute.back)))
    )
      return null;
    return text(l.id) &&
      text(l.ws) &&
      text(l.kind) &&
      points(l.points) &&
      text(l.at) &&
      text(l.month) &&
      orNull(l.original) &&
      orNull(l.of) &&
      orNull(l.week) &&
      (l.cause === null || l.cause === 'missed' || l.cause === 'refused')
      ? {
          id: l.id,
          ws: l.ws,
          kind: l.kind,
          points: l.points,
          at: l.at,
          month: l.month,
          original: l.original,
          of: l.of,
          client,
          week: l.week,
          dispute: dispute as PointLine['dispute'],
          cause: l.cause,
        }
      : null;
  });
  return lines ? { status: 'ok', lines, next: d.next } : null;
}
