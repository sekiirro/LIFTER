/**
 * The month as one body of money. It is cut in three ways, and every piece keeps its area at every moment: long and low, or
 * narrow and tall, but never more or less. So nobody has to be told that it is the same money.
 */
import { byPack, sumsOf, type Minor, type Month } from '../model';

export type Cut = 'whole' | 'packs' | 'days';
export type Kind = 'gym' | 'fee' | 'back';
export type Piece = { kind: Kind; day: number; pack: string; a: Minor };
/**
 * Left edge and width; `y` is how high its pile stands above the ground, `under` the area of the pile's pieces below this one.
 * So a pile that changes its width stays whole. Corners: top left, top right, bottom right, bottom left.
 */
export type Box = {
  x: number;
  w: number;
  y: number;
  under: number;
  r: [number, number, number, number];
};
export type Group = {
  key: string;
  x: number;
  w: number;
  /** Height above the ground, and under it. For a row: its upper edge, and nothing under it. */
  up: number;
  down: number;
  /** A row: how tall it is, and how far the gym's part and the rest reach on either side of the cut. */
  tall?: number;
  gym?: number;
  rest?: number;
};
export type Plan = {
  boxes: Box[];
  groups: Group[];
  /** Pixels of area for one piastre; the same for everything on the page. */
  area: number;
  /** Below 1 only when the pieces would leave the panel; then everything on the page shrinks alike. */
  zoom: number;
};
export type Place = {
  /** Room for the pieces that are in, from its left edge. */
  left: number;
  width: number;
  /** Height of the whole month lying down. */
  slab: number;
  /** The most a column may rise. */
  room: number;
  /** Height of a line of words over each row, when they don't fit into it. */
  line: number;
  /** How far rows may go down below the ground. */
  drop: number;
  /** How high above the ground the month lies. */
  rise: number;
  /** The part of a day's place that stays empty. */
  thin: number;
  /** Room for names and amounts beside the rows, on the side the page starts. */
  names: number;
  rtl: boolean;
};
/** Between the gym's part and LIFTER's, and between that and what went back. */
const CUT = 10;
const NICK = 6;
const SEAL = 3;

/** Pixels of length for one piastre: the largest month so far fills the panel, and every other month is as long as it was. */
function perMinor(m: Month, at: Place) {
  const most = Math.max(m.scale, sumsOf(m).paid);
  return most ? (at.width - CUT - NICK) / most : 0;
}
/** Pieces of day and package whose sums are exactly the month's, also where money went back. */
function spread(m: Month, of: 'gym' | 'fee', packs: string[]) {
  const days = Array.from({ length: m.upTo }, (_, i) =>
    Math.max(0, sumsOf(m, { day: i + 1 })[of]),
  );
  const cols = packs.map((p) => Math.max(0, sumsOf(m, { pack: p })[of]));
  const v = days.map((_, i) =>
    packs.map((p) => {
      const c = m.cells.find((x) => x.day === i + 1 && x.pack === p);
      return c ? (of === 'fee' ? c.fee : c.paid - c.fee) : 0;
    }),
  );
  for (let turn = 0; turn < 24; turn++) {
    v.forEach((row, i) => {
      const s = row.reduce((a, b) => a + b, 0);
      if (s) row.forEach((x, j) => (row[j] = (x / s) * days[i]!));
    });
    cols.forEach((want, j) => {
      const s = v.reduce((a, row) => a + row[j]!, 0);
      if (s) v.forEach((row) => (row[j] = (row[j]! / s) * want));
    });
  }
  return v.flatMap((row, i) =>
    row.flatMap((a, j) =>
      a > 0 ? [{ kind: of, day: i + 1, pack: packs[j]!, a } as Piece] : [],
    ),
  );
}
export function piecesOf(m: Month): Piece[] {
  const packs = byPack(m).map((p) => p.id);
  return [
    ...spread(m, 'gym', packs),
    ...spread(m, 'fee', packs),
    ...m.backs.map((b): Piece => ({
      kind: 'back',
      day: b.day,
      pack: b.pack,
      a: b.minor,
    })),
  ];
}

/**
 * `lying` says into which pieces the lying month is already divided; nobody sees that until it opens. In `lid` LIFTER's part
 * lies as a thin layer over the whole body, so that every day is cut together with the share that belongs to it. `one` is the
 * month before the cut.
 */
export function planOf(
  m: Month,
  pieces: Piece[],
  cut: Cut | 'lid' | 'one',
  lying: 'packs' | 'days',
  at: Place,
): Plan {
  const k = perMinor(m, at);
  const area = k * at.slab;
  const packs = byPack(m).map((p) => p.id);
  const by =
    cut === 'whole' || cut === 'one' ? lying : cut === 'lid' ? 'days' : cut;
  const keys =
    by === 'packs'
      ? packs
      : Array.from({ length: cut === 'days' ? m.length : m.upTo }, (_, i) =>
          String(i + 1),
        );
  const keyOf = (p: Piece) => (by === 'packs' ? p.pack : String(p.day));
  /* Time runs left to right in both languages. Everything else runs with the page. */
  const turned = at.rtl && by === 'packs';
  const boxes: Box[] = new Array(pieces.length);
  const groups: Group[] = [];

  if (cut === 'whole' || cut === 'lid' || cut === 'one') {
    const gaps = cut === 'one' ? 0 : 1;
    /* Along the page: the gym's part, LIFTER's, what went back. Physical left edges. */
    const put = (from: number, w: number) =>
      at.rtl ? at.left + at.width - from - w : at.left + from;
    let from = 0;
    for (const kind of ['gym', 'fee', 'back'] as const) {
      const mine = pieces
        .map((p, i) => ({ p, i }))
        .filter((x) => x.p.kind === kind);
      const all = mine.reduce((a, x) => a + x.p.a, 0) * k;
      const start = put(from, all);
      /* Inside the part, pieces lie in the order they will stand in. */
      const order = keys.filter((g) => mine.some((x) => keyOf(x.p) === g));
      if (turned) order.reverse();
      let x = start;
      order.forEach((g, n) => {
        const own = mine.filter((o) => keyOf(o.p) === g);
        const a = own.reduce((t, o) => t + o.p.a, 0);
        const w = a * k;
        let below = 0;
        own.forEach(({ p, i }, j) => {
          const first = n === 0;
          const last = n === order.length - 1;
          const outer = kind === 'gym' ? 10 : 3;
          const [l, r] = at.rtl
            ? [first ? 2 : 0, last ? outer : 0]
            : [first ? outer : 0, last ? 2 : 0];
          boxes[i] = {
            x,
            w,
            y: at.rise,
            under: below * area,
            r: [
              j === own.length - 1 ? l : 0,
              j === own.length - 1 ? r : 0,
              j === 0 ? r : 0,
              j === 0 ? l : 0,
            ],
          };
          below += p.a;
        });
        x += w;
      });
      if (all)
        groups.push({ key: kind, x: start, w: all, up: at.slab, down: 0 });
      from += all + (kind === 'gym' ? CUT : NICK) * gaps;
    }
    if (cut === 'lid') {
      const slice = new Map<string, { x: number; w: number; a: number }>();
      pieces.forEach((p, i) => {
        if (p.kind !== 'gym') return;
        const g = slice.get(keyOf(p)) ?? {
          x: boxes[i]!.x,
          w: boxes[i]!.w,
          a: 0,
        };
        g.a += p.a;
        slice.set(keyOf(p), g);
      });
      const done = new Map<string, number>();
      pieces.forEach((p, i) => {
        const g = slice.get(keyOf(p));
        if (p.kind !== 'fee' || !g) return;
        const below = done.get(keyOf(p)) ?? 0;
        boxes[i] = {
          x: g.x,
          w: g.w,
          y: at.rise + SEAL,
          under: (g.a + below) * area,
          r: [0, 0, 0, 0],
        };
        done.set(keyOf(p), below + p.a);
      });
    }
    return { boxes, groups, area, zoom: 1 };
  }

  if (cut === 'packs') {
    /* Rows along the same cut: the body comes apart, the line LIFTER's part was cut on stays where it was. */
    const cutAt = seamAt(m, at);
    const parts = keys.map((g) => ({
      g,
      own: pieces.map((p, i) => ({ p, i })).filter((o) => o.p.pack === g),
    }));
    const gymOf = (own: { p: Piece }[]) =>
      own.reduce((t, o) => t + (o.p.kind === 'gym' ? o.p.a : 0), 0);
    const pitch = Math.min(at.slab + 10, (at.room + at.drop) / keys.length);
    const air = Math.min(at.line + 9, pitch * 0.22 + at.line);
    const tall = pitch - air;
    /* Everything keeps its area, unless one package is nearly the whole month and would run out of the panel. */
    const long = Math.max(...parts.map((r) => (gymOf(r.own) * area) / tall));
    const reach =
      (at.rtl ? at.left + at.width - cutAt : cutAt - at.left) -
      at.names -
      CUT / 2;
    const fit = Math.min(1, reach / long);
    parts.forEach(({ g, own }, n) => {
      const y = (keys.length - 1 - n) * pitch - at.drop;
      let past = CUT / 2;
      let gym = 0;
      for (const kind of ['gym', 'fee', 'back'] as const) {
        const mine = own.filter((o) => o.p.kind === kind);
        if (!mine.length) continue;
        const sum = mine.reduce((t, o) => t + o.p.a, 0);
        const w = ((sum * area) / tall) * fit;
        const near = kind === 'gym' ? CUT / 2 : past;
        const toStart = kind === 'gym' ? at.rtl : !at.rtl;
        const x = toStart ? cutAt + near : cutAt - near - w;
        let below = 0;
        mine.forEach(({ p, i }, j) => {
          const [f, l] = [j === 0, j === mine.length - 1];
          const [a, b] = toStart ? [1, 4] : [4, 1];
          boxes[i] = {
            x,
            w,
            y: y / fit,
            under: below * area,
            r: [l ? a : 0, l ? b : 0, f ? b : 0, f ? a : 0],
          };
          below += p.a;
        });
        if (kind === 'gym') gym = w;
        else past += w + SEAL;
      }
      groups.push({
        key: g,
        x: at.left,
        w: at.width,
        up: y + tall,
        down: 0,
        tall,
        gym,
        rest: past,
      });
    });
    return { boxes, groups, area, zoom: fit };
  }

  const step = at.width / keys.length;
  const gap = Math.max(2, step * at.thin);
  const w = step - gap;
  keys.forEach((g, n) => {
    const x = at.left + n * step + gap / 2;
    let up = 0;
    let down = 0;
    for (const kind of ['gym', 'fee', 'back'] as const) {
      const own = pieces
        .map((p, i) => ({ p, i }))
        .filter((o) => o.p.kind === kind && keyOf(o.p) === g);
      if (!own.length) continue;
      if (kind === 'fee') up += SEAL;
      if (kind === 'back') down += SEAL;
      /* On top of the gym's part and measured from it, so the two never come apart while the column changes its width. */
      const foot = kind === 'fee' ? SEAL : 0;
      let below = kind === 'fee' ? (up - SEAL) * w : 0;
      own.forEach(({ p, i }, j) => {
        const h = (p.a * area) / w;
        const top = j === own.length - 1;
        const round = kind === 'gym' ? 2 : 4;
        if (kind === 'back') {
          down += h;
          boxes[i] = {
            x,
            w,
            y: -down,
            under: 0,
            r: [0, 0, top ? 4 : 0, top ? 4 : 0],
          };
        } else {
          boxes[i] = {
            x,
            w,
            y: foot,
            under: below,
            r: [top ? round : 0, top ? round : 0, 0, 0],
          };
          below += p.a * area;
          up += h;
        }
      });
    }
    groups.push({ key: g, x, w, up, down });
  });
  const zoom = Math.min(1, at.room / Math.max(1, ...groups.map((g) => g.up)));
  return {
    boxes,
    groups: groups.map((g) => ({ ...g, up: g.up * zoom, down: g.down * zoom })),
    area,
    zoom,
  };
}

/** The middle of the cut between the gym's part and LIFTER's. */
export function seamAt(m: Month, at: Place) {
  const reach = sumsOf(m).gym * perMinor(m, at) + CUT / 2;
  return at.rtl ? at.left + at.width - reach : at.left + reach;
}
/** Where the lying part of the gym would be cut: the lines somebody sees before they decide. */
export function seams(m: Month, by: 'packs' | 'days', at: Place) {
  const s = sumsOf(m);
  const k = perMinor(m, at);
  const list =
    by === 'packs'
      ? byPack(m).map((p) => p.sums.gym)
      : Array.from({ length: m.upTo }, (_, i) => sumsOf(m, { day: i + 1 }).gym);
  let x = 0;
  const all = s.gym * k;
  return list.slice(0, -1).map((a) => {
    x += Math.max(0, a) * k;
    return at.rtl
      ? by === 'days'
        ? at.left + at.width - all + x
        : at.left + at.width - x
      : at.left + x;
  });
}

type Move = { p: number; v: number };
type Body = {
  x: Move;
  w: Move;
  y: Move;
  under: Move;
  r: [number, number, number, number];
  to: Box;
  next: Box | null;
  wait: number;
};
const still = (p: number): Move => ({ p, v: 0 });
/** One step of a spring that never overshoots; exact, so a slow frame can't make it jump. */
function settle(m: Move, to: number, pull: number, dt: number) {
  const d = m.p - to;
  const c = (m.v + pull * d) * dt;
  const e = Math.exp(-pull * dt);
  m.v = (m.v - pull * c) * e;
  m.p = to + (d + c) * e;
}

/** Holds where every piece is now. It can be sent somewhere else at any moment and starts from where it is. */
export class Bodies {
  list: Body[] = [];
  zoom = still(1);
  zoomTo = 1;
  /** Along the page, from the side it starts on: another month was this much longer or shorter. */
  stretch = still(1);
  edge = 0;
  area = 0;
  constructor(private pieces: Piece[]) {}
  /** At once, without a movement. */
  set(plan: Plan) {
    this.area = plan.area;
    this.zoom = still(plan.zoom);
    this.zoomTo = plan.zoom;
    this.list = plan.boxes.map((b) => ({
      x: still(b.x),
      w: still(b.w),
      y: still(b.y),
      under: still(b.under),
      r: b.r,
      to: b,
      next: null,
      wait: 0,
    }));
  }
  send(plan: Plan, wait: (p: Piece, i: number) => number) {
    this.area = plan.area;
    this.zoomTo = plan.zoom;
    this.list.forEach((b, i) => {
      b.next = plan.boxes[i]!;
      b.wait = wait(this.pieces[i]!, i);
    });
  }
  /** True while something still moves. */
  step(dt: number, pull: number) {
    let busy = false;
    settle(this.zoom, this.zoomTo, pull, dt);
    settle(this.stretch, 1, pull, dt);
    if (Math.abs(this.stretch.p - 1) > 0.0005) busy = true;
    else this.stretch = still(1);
    for (const b of this.list) {
      if (b.next) {
        b.wait -= dt;
        if (b.wait > 0) {
          busy = true;
          continue;
        }
        b.to = b.next;
        b.r = b.next.r;
        b.next = null;
      }
      settle(b.x, b.to.x, pull, dt);
      settle(b.w, b.to.w, pull, dt);
      settle(b.y, b.to.y, pull * 1.15, dt);
      settle(b.under, b.to.under, pull, dt);
      if (
        Math.abs(b.x.p - b.to.x) > 0.05 ||
        Math.abs(b.w.p - b.to.w) > 0.05 ||
        Math.abs(b.y.p - b.to.y) > 0.05
      )
        busy = true;
      else {
        b.x = still(b.to.x);
        b.w = still(b.to.w);
        b.y = still(b.to.y);
        b.under = still(b.to.under);
      }
    }
    return busy;
  }
  /** Nothing is further than this from where it goes. */
  near(by: number) {
    return this.list.every(
      (b) =>
        !b.next &&
        Math.abs(b.x.p - b.to.x) < by &&
        Math.abs(b.w.p - b.to.w) < by &&
        Math.abs(b.y.p - b.to.y) < by,
    );
  }
  /** The outline of the pieces that `keep` lets through, standing on `ground`. */
  draw(ground: number, keep: (p: Piece) => boolean) {
    let d = '';
    const z = this.zoom.p;
    const f = (v: number) => Math.round(v * 100) / 100;
    this.list.forEach((b, i) => {
      const p = this.pieces[i]!;
      if (!keep(p)) return;
      const own = Math.max(0.01, b.w.p);
      const h = ((p.a * this.area) / own) * z;
      const w = own * this.stretch.p;
      const x = this.edge + (b.x.p - this.edge) * this.stretch.p;
      const y = ground - (b.y.p + b.under.p / own) * z - h;
      const most = Math.min(w, h) / 2;
      const [a, q, c, e] = b.r.map((v) => Math.min(v, most)) as Box['r'];
      d +=
        `M${f(x + a)} ${f(y)}H${f(x + w - q)}` +
        (q ? `q${f(q)} 0 ${f(q)} ${f(q)}` : '') +
        `V${f(y + h - c)}` +
        (c ? `q0 ${f(c)} ${f(-c)} ${f(c)}` : '') +
        `H${f(x + e)}` +
        (e ? `q${f(-e)} 0 ${f(-e)} ${f(-e)}` : '') +
        `V${f(y + a)}` +
        (a ? `q0 ${f(-a)} ${f(a)} ${f(-a)}` : '') +
        'z';
    });
    return d;
  }
}
