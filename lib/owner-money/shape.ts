/** The database's answers as the Money pages know them. Amounts travel as text; one that isn't an exact whole number fails its whole part. */
import type {
  Month,
  Open,
  OpenKind,
  OpenPage,
  Others,
  Owed,
  Pay,
  Plan,
  Upgrade,
  NoUpgrade,
} from '../../components/money/model';
import type { PayPage } from '../../components/money/book';

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
class Broken extends Error {}
const text = (x: unknown): string => {
  if (typeof x !== 'string' || !x) throw new Broken();
  return x;
};
const maybe = (x: unknown) => (typeof x === 'string' && x ? x : undefined);
const int = (x: unknown): number => {
  if (!Number.isSafeInteger(x)) throw new Broken();
  return x as number;
};
const minor = (x: unknown): number => {
  if (typeof x !== 'string' || !/^-?\d+$/.test(x)) throw new Broken();
  return int(Number(x));
};
const list = (x: unknown): unknown[] => {
  if (!Array.isArray(x)) throw new Broken();
  return x;
};
const rows = (x: unknown): Raw[] => {
  const all = list(x);
  if (!all.every(isRaw)) throw new Broken();
  return all as Raw[];
};
const other = (x: unknown) => {
  const cur = text(x);
  return cur === 'EGP' ? {} : { cur };
};
/** "Level 2" and "60 days" stay together: a package name breaks between its parts, never inside one. */
export const unbroken = (name: string) =>
  name.replace(/ (?=[\d·])|(?<=\d) /g, '\u00a0');
const pack = (x: unknown) => unbroken(text(x));
const safely =
  <A extends unknown[], T>(make: (x: Raw, ...a: A) => T) =>
  (x: unknown, ...a: A): T | null => {
    if (!isRaw(x) || x.status !== 'ok') return null;
    try {
      return make(x, ...a);
    } catch (e) {
      if (e instanceof Broken) return null;
      throw e;
    }
  };

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

/** What the page can be drawn on without knowing the other months. */
export const monthFrom = safely((x): { today: string; month: Month } => {
  const cells = list(x.cells).map((c) => {
    const [day, id, paid, fee] = list(c);
    return {
      day: int(day),
      pack: text(id),
      paid: minor(paid),
      fee: minor(fee),
    };
  });
  const backs = list(x.backs).map((b) => {
    const [day, id, back, fee] = list(b);
    return {
      day: int(day),
      pack: text(id),
      minor: minor(back),
      fee: minor(fee),
    };
  });
  const before = x.before;
  const paid = cells.reduce((a, c) => a + c.paid, 0);
  return {
    today: text(x.today),
    month: {
      month: text(x.month),
      upTo: int(x.up_to),
      length: int(x.length),
      packs: rows(x.packs).map((p) => ({ id: text(p.id), name: pack(p.name) })),
      cells,
      backs,
      unrated: rows(x.unrated).map((u) => ({
        currency: text(u.currency),
        minor: minor(u.amount_minor),
        count: int(u.count),
      })),
      scale: Math.max(0, paid, isRaw(before) ? minor(before.paid) : 0),
      before: isRaw(before)
        ? {
            month: text(before.month),
            total: minor(before.total),
            packs: Object.fromEntries(
              Object.entries(isRaw(before.packs) ? before.packs : {}).map(
                ([k, v]) => [k, minor(v)],
              ),
            ),
            days: list(before.days).map(minor),
          }
        : null,
    },
  };
});
/** Newest first: the month, what was collected after refunds, what clients paid. */
export const monthsFrom = safely((x) =>
  list(x.months).map((m) => {
    const [month, net, paid] = list(m);
    return { month: text(month), net: minor(net), paid: minor(paid) };
  }),
);

const sums = (x: unknown): { minor: number; others: Others } => {
  const all = Object.entries(isRaw(x) ? x : {}).map(
    ([cur, v]) => [cur, minor(v)] as const,
  );
  return {
    minor: all.find(([cur]) => cur === 'EGP')?.[1] ?? 0,
    others: all
      .filter(([cur]) => cur !== 'EGP')
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([cur, m]) => ({ cur, minor: m })),
  };
};
const part = (x: unknown): readonly [number, number] => {
  const [n, of] = list(x);
  return [int(n), int(of)];
};
const owedFrom = (r: Raw, today: string): Owed => ({
  id: text(r.id),
  client: text(r.client),
  username: maybe(r.username),
  minor: minor(r.minor),
  ...other(r.currency),
  packName: pack(r.pack_name),
  part: part(r.part),
  due: maybe(r.due) ?? null,
  late: maybe(r.due) ? daysBetween(text(r.due), today) : 0,
});
export const openFrom = safely((x): Open => {
  const today = text(x.today);
  const kinds = isRaw(x.kinds) ? x.kinds : {};
  const all = rows(x.rows);
  const one = (k: OpenKind) => {
    const v = kinds[k];
    return {
      count: isRaw(v) ? int(v.count) : 0,
      today: isRaw(v) ? int(v.today) : 0,
      ...sums(isRaw(v) ? v.sums : null),
      list: all.filter((r) => r.kind === k).map((r) => owedFrom(r, today)),
    };
  };
  return {
    late: one('late'),
    coming: {
      ...one('coming'),
      days: list(x.week).map((d) => {
        const [day, m] = list(d);
        return [text(day), minor(m)] as [string, number];
      }),
    },
    undated: one('undated'),
  };
});
export const openPageFrom = safely((x, today: string): OpenPage => ({
  rows: rows(x.rows).map((r) => owedFrom(r, today)),
  count: int(x.count),
  ...sums(x.sums),
}));
export const linesFrom = safely((x): PayPage => ({
  count: int(x.paid_count),
  minor: minor(x.paid_minor),
  others: sums(x.paid_waiting).others,
  lines: int(x.count),
  rows: rows(x.rows).map((r): Pay => ({
    id: text(r.id),
    who: text(r.who),
    ...(r.kind === 'back' || r.kind === 'undo' ? { kind: r.kind } : {}),
    day: int(r.day),
    pack: maybe(r.pack) ?? '',
    packName: r.pack_name ? pack(r.pack_name) : '',
    minor: minor(r.minor),
    fee: minor(r.fee),
    ...other(r.currency),
    ...(r.unrated === true ? { unrated: true } : {}),
    client: text(r.client),
    username: maybe(r.username),
    ...(r.part ? { part: part(r.part) } : {}),
    ...(r.up === true ? { up: true } : {}),
    ...(maybe(r.received) ? { received: text(r.received) } : {}),
  })),
}));
export const planFrom = safely((x, id: string): Plan => {
  const steps = rows(x.steps);
  const ups = rows(x.ups);
  const cur = [...steps, ...ups][0]?.currency;
  return {
    id,
    sub: text(x.sub),
    clientId: text(x.client_id),
    client: text(x.client),
    username: maybe(x.username),
    packName: x.pack ? pack(x.pack) : '',
    ...(x.term ? { termName: pack(x.term) } : {}),
    ...(maybe(x.had) ? { had: minor(x.had) } : {}),
    ...(cur ? other(cur) : {}),
    from: text(x.began),
    until: maybe(x.until) ?? null,
    steps: steps.map((s) => ({
      id: text(s.id),
      seq: int(s.seq),
      n: int(s.n),
      of: int(s.of),
      minor: minor(s.minor),
      fee: minor(s.fee),
      due: maybe(s.due) ?? null,
      ...(maybe(s.on)
        ? { paid: { on: text(s.on), received: text(s.received) } }
        : {}),
      ...(s.back ? { back: minor(s.back) } : {}),
      payable: s.payable === true,
      revision: int(s.revision),
      tail: maybe(s.tail) ?? null,
    })),
    ups: ups.map((u) => ({
      id: text(u.id),
      packName: pack(u.name),
      minor: minor(u.minor),
      fee: minor(u.fee),
      on: text(u.on),
      ...(u.back ? { back: minor(u.back) } : {}),
    })),
  };
});
const WHY: Record<string, NoUpgrade> = {
  owes: 'owes',
  expired: 'expired',
  frozen: 'frozen',
  none: 'none',
  awaiting_activation: 'waiting',
  future: 'waiting',
};
export const upgradeFrom = safely((x): Upgrade => {
  const rev = int(x.rev);
  if (x.why)
    return {
      rev,
      why: WHY[String(x.why)] ?? 'closed',
      owes: x.owes ? minor(x.owes) : 0,
      offers: [],
    };
  return {
    rev,
    why: null,
    owes: 0,
    offers: rows(x.offers).map((o) => ({
      id: text(o.id),
      name: pack(o.name),
      days: int(o.days),
      price: minor(o.price),
      add: minor(o.add),
      until: maybe(o.until) ?? null,
    })),
  };
});
