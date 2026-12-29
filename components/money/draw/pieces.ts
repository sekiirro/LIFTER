/**
 * The month as one body of money. It is cut in different ways, and every piece keeps its area at every moment: long and low, or
 * narrow and tall, but never more or less. So nobody has to be told that it is the same money.
 */
import { byPack, sumsOf, type Minor, type Month } from '../model';

export type Cut = 'whole' | 'packs' | 'days';
/** What the body is divided into. While it lies nobody sees that, so there it can be divided anew. */
type By = 'packs' | 'days';
/**
 * whole: lying, with LIFTER's part cut off. one: before that cut. lid: LIFTER's part spread as a thin layer over the whole body, so
 * that every day is cut together with the share that belongs to it. packs: rows along the same cut. days: standing.
 */
type Shape = Cut | 'one' | 'lid';
export type Kind = 'gym' | 'fee' | 'back';
export type Piece = { kind: Kind; key: string; a: Minor };
/** Left edge and width; `y` above the ground, plus whatever area of the same width lies under it. Corners from the top left. */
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
  /** Upper edge above the ground, and how far something hangs below it. */
  up: number;
  down: number;
  /** A row: its height, and how far the gym's part and the rest reach on either side of the cut. */
  tall?: number;
  gym?: number;
  rest?: number;
};
export type Plan = {
  by: By;
  pieces: Piece[];
  boxes: Box[];
  groups: Group[];
  /** Pixels of area for one piastre; the same for everything on the page. */
  area: number;
  /** Below 1 only when the pieces would leave the panel; then everything shrinks alike. */
  zoom: number;
};
export type Place = {
  /** Room for the pieces that are in, from its left edge. */
  left: number;
  width: number;
  /** Height of the month while it lies, and how high above the ground that is. */
  slab: number;
  rise: number;
  /** The most a column may rise, and how far rows may go below the ground. */
  room: number;
  drop: number;
  /** Height of the words over a row; room for words beside the rows; the part of a day's place that stays empty. */
  line: number;
  names: number;
  thin: number;
  rtl: boolean;
};
/** Between the gym's part and LIFTER's; between that and what went back; between two parts of one column. */
const CUT = 10;
const NICK = 6;
const SEAL = 3;

/** Pixels of length for one piastre: the largest month so far fills the panel, and every other month is as long as it was. */
function perMinor(m: Month, at: Place) {
  const most = Math.max(m.scale, sumsOf(m).paid);
  return most ? (at.width - CUT - NICK) / most : 0;
}
/** The middle of the cut between the gym's part and LIFTER's. */
export function seamAt(m: Month, at: Place) {
  const reach = sumsOf(m).gym * perMinor(m, at) + CUT / 2;
  return at.rtl ? at.left + at.width - reach : at.left + reach;
}
const keysOf = (m: Month, by: By) =>
  by === 'packs'
    ? byPack(m).map((p) => p.id)
    : Array.from({ length: m.upTo }, (_, i) => String(i + 1));
const keep = (by: By, key: string) =>
  by === 'packs' ? { pack: key } : { day: Number(key) };

function piecesOf(m: Month, by: By): Piece[] {
  const parts = keysOf(m, by).map((key) => ({
    key,
    s: sumsOf(m, keep(by, key)),
  }));
  return (['gym', 'fee', 'back'] as const).flatMap((kind) =>
    parts.flatMap(({ key, s }) =>
      s[kind] > 0 ? [{ kind, key, a: s[kind] }] : [],
    ),
  );
}

/** Where the lying part of the gym would be cut: the lines somebody sees before they decide. */
export function seams(m: Month, by: By, at: Place) {
  const list = keysOf(m, by).map((key) =>
    Math.max(0, sumsOf(m, keep(by, key)).gym),
  );
  const k =
    (perMinor(m, at) * Math.max(0, sumsOf(m).gym)) /
    (list.reduce((a, b) => a + b, 0) || 1);
  const all = list.reduce((a, b) => a + b, 0) * k;
  let x = 0;
  return list.slice(0, -1).map((a) => {
    x += a * k;
    if (!at.rtl) return at.left + x;
    return by === 'days'
      ? at.left + at.width - all + x
      : at.left + at.width - x;
  });
}

export function planOf(m: Month, shape: Shape, by: By, at: Place): Plan {
  const pieces = piecesOf(m, by);
  const area = perMinor(m, at) * at.slab;
  if (shape === 'packs') return rows(m, pieces, area, at);
  if (shape === 'days') return columns(m, pieces, area, at);
  return lying(m, pieces, area, at, shape, by);
}

/** Along the page: the gym's part, LIFTER's, what went back. */
function lying(
  m: Month,
  pieces: Piece[],
  area: number,
  at: Place,
  shape: 'whole' | 'one' | 'lid',
  by: By,
): Plan {
  const k = area / at.slab;
  const gaps = shape === 'one' ? 0 : 1;
  const boxes: Box[] = new Array(pieces.length);
  const groups: Group[] = [];
  /* Time runs left to right in both languages. Everything else runs with the page. */
  const turned = at.rtl && by === 'packs';
  let from = 0;
  for (const kind of ['gym', 'fee', 'back'] as const) {
    const mine = pieces
      .map((p, i) => ({ p, i }))
      .filter((o) => o.p.kind === kind);
    const sum = mine.reduce((a, o) => a + o.p.a, 0);
    /* A package that gave back more than it took has no piece of its own; the others carry it, so the whole stays exact. */
    const own = sum ? (Math.max(0, sumsOf(m)[kind]) / sum) * k : 0;
    const all = sum * own;
    const start = at.rtl ? at.left + at.width - from - all : at.left + from;
    if (turned) mine.reverse();
    let x = start;
    mine.forEach(({ p, i }, n) => {
      const w = p.a * own;
      /* Only the outer end of the gym's part is round; where something was cut off, the edge is sharp. */
      const outer = kind === 'gym' ? 8 : 0;
      const l = !at.rtl && n === 0 ? outer : 0;
      const r = at.rtl && n === mine.length - 1 ? outer : 0;
      boxes[i] = { x, w, y: at.rise, under: 0, r: [l, r, r, l] };
      x += w;
    });
    if (all) groups.push({ key: kind, x: start, w: all, up: at.slab, down: 0 });
    from += all + (kind === 'gym' ? CUT : NICK) * gaps;
  }
  if (shape === 'lid') {
    const base = new Map(
      pieces.map((p, i) => [p.kind + p.key, { a: p.a, box: boxes[i]! }]),
    );
    pieces.forEach((p, i) => {
      const under = p.kind === 'fee' ? base.get(`gym${p.key}`) : undefined;
      if (under)
        boxes[i] = {
          x: under.box.x,
          w: under.box.w,
          y: at.rise + SEAL,
          under: under.a * area,
          r: [0, 0, 0, 0],
        };
    });
  }
  return { by, pieces, boxes, groups, area, zoom: 1 };
}

/** The body comes apart, and the line LIFTER's part was cut on stays where it was. */
function rows(m: Month, pieces: Piece[], area: number, at: Place): Plan {
  const keys = keysOf(m, 'packs');
  const cutAt = seamAt(m, at);
  const pitch = Math.min(
    at.slab + 10,
    (at.room + at.drop) / Math.max(1, keys.length),
  );
  const tall = pitch - Math.min(at.line + 9, pitch * 0.22 + at.line);
  const a = (kind: Kind, key: string) =>
    pieces.find((p) => p.kind === kind && p.key === key)?.a ?? 0;
  /* Unless one package is nearly the whole month and would run into its own name. */
  const long = Math.max(1, ...keys.map((g) => (a('gym', g) * area) / tall));
  const reach =
    (at.rtl ? at.left + at.width - cutAt : cutAt - at.left) -
    at.names -
    CUT / 2;
  const fit = Math.min(1, reach / long);
  const boxes: Box[] = new Array(pieces.length);
  const groups = keys.map((key, n): Group => {
    const y = (keys.length - 1 - n) * pitch - at.drop;
    let past = CUT / 2;
    for (const kind of ['gym', 'fee', 'back'] as const) {
      const i = pieces.findIndex((p) => p.kind === kind && p.key === key);
      if (i < 0) continue;
      const w = ((pieces[i]!.a * area) / tall) * fit;
      const near = kind === 'gym' ? CUT / 2 : past;
      const right = kind === 'gym' ? at.rtl : !at.rtl;
      const far = kind === 'gym' ? 5 : 0;
      boxes[i] = {
        x: right ? cutAt + near : cutAt - near - w,
        w,
        y: y / fit,
        under: 0,
        r: right ? [0, far, far, 0] : [far, 0, 0, far],
      };
      if (kind !== 'gym') past += w + SEAL;
    }
    const gym = ((a('gym', key) * area) / tall) * fit;
    return {
      key,
      x: at.left,
      w: at.width,
      up: y + tall,
      down: 0,
      tall,
      gym,
      rest: past,
    };
  });
  return { by: 'packs', pieces, boxes, groups, area, zoom: fit };
}

/** One column for each day of the month, with LIFTER's part of that day on it and what went back under the ground. */
function columns(m: Month, pieces: Piece[], area: number, at: Place): Plan {
  const step = at.width / m.length;
  const gap = Math.max(2, step * at.thin);
  const w = step - gap;
  const boxes: Box[] = new Array(pieces.length);
  const groups = keysOf(m, 'days').map((key, n): Group => {
    const x = at.left + n * step + gap / 2;
    const i = (kind: Kind) =>
      pieces.findIndex((p) => p.kind === kind && p.key === key);
    const [gym, fee, back] = [i('gym'), i('fee'), i('back')];
    const h = (j: number) => (j < 0 ? 0 : (pieces[j]!.a * area) / w);
    if (gym >= 0) boxes[gym] = { x, w, y: 0, under: 0, r: [0, 0, 0, 0] };
    /* Measured from the gym's part under it, so the two never come apart while the column changes its width. */
    if (fee >= 0)
      boxes[fee] = {
        x,
        w,
        y: SEAL,
        under: gym < 0 ? 0 : pieces[gym]!.a * area,
        r: [3, 3, 0, 0],
      };
    if (back >= 0)
      boxes[back] = { x, w, y: -SEAL - h(back), under: 0, r: [0, 0, 3, 3] };
    return {
      key,
      x,
      w,
      up: h(gym) + (fee < 0 ? 0 : SEAL + h(fee)),
      down: back < 0 ? 0 : SEAL + h(back),
    };
  });
  const zoom = Math.min(1, at.room / Math.max(1, ...groups.map((g) => g.up)));
  return {
    by: 'days',
    pieces,
    boxes,
    groups: groups.map((g) => ({ ...g, up: g.up * zoom, down: g.down * zoom })),
    area,
    zoom,
  };
}

type Move = { p: number; v: number };
type Body = {
  piece: Piece;
  x: Move;
  w: Move;
  y: Move;
  under: Move;
  r: Box['r'];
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
const f = (v: number) => Math.round(v * 100) / 100;

/** Holds where every piece is now. It can be sent somewhere else at any moment and starts from where it is. */
export class Bodies {
  by: By = 'packs';
  private list: Body[] = [];
  private area = 0;
  private zoom = still(1);
  private zoomTo = 1;
  /** Another month was this much longer or shorter; measured from the side the page starts on. */
  private stretch = still(1);
  private edge = 0;

  /** At once, without a movement. */
  set(plan: Plan) {
    this.by = plan.by;
    this.area = plan.area;
    this.zoom = still(plan.zoom);
    this.zoomTo = plan.zoom;
    this.list = plan.boxes.map((b, i) => ({
      piece: plan.pieces[i]!,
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
  /** Only to a plan that is divided the same way. */
  send(plan: Plan, wait: (p: Piece, to: Box) => number) {
    this.area = plan.area;
    this.zoomTo = plan.zoom;
    this.list.forEach((b, i) => {
      b.next = plan.boxes[i]!;
      b.wait = wait(b.piece, b.next);
    });
  }
  grow(from: number, edge: number) {
    this.stretch = still(from);
    this.edge = edge;
  }
  /** True while something still moves. */
  step(dt: number, pull: number) {
    settle(this.zoom, this.zoomTo, pull, dt);
    settle(this.stretch, 1, pull, dt);
    let busy = Math.abs(this.stretch.p - 1) > 0.0005;
    if (!busy) this.stretch = still(1);
    for (const b of this.list) {
      if (b.next) {
        b.wait -= dt;
        /* Until it is its turn it goes on to where it was going. Standing still in the middle of a movement is seen as a hitch. */
        if (b.wait > 0) busy = true;
        else {
          b.to = b.next;
          b.r = b.next.r;
          b.next = null;
        }
      }
      settle(b.x, b.to.x, pull, dt);
      settle(b.w, b.to.w, pull, dt);
      settle(b.y, b.to.y, pull * 1.15, dt);
      settle(b.under, b.to.under, pull, dt);
      if (this.away(b) > 0.05) busy = true;
      else {
        b.x = still(b.to.x);
        b.w = still(b.to.w);
        b.y = still(b.to.y);
        b.under = still(b.to.under);
      }
    }
    return busy;
  }
  private away = (b: Body) =>
    Math.max(
      Math.abs(b.x.p - b.to.x),
      Math.abs(b.w.p - b.to.w),
      Math.abs(b.y.p - b.to.y),
    );
  /** Nothing is further than this from where it goes. */
  near(by: number) {
    return this.list.every((b) => !b.next && this.away(b) < by);
  }
  /** One outline for each kind, standing on `ground`; the pieces of `apart` on their own, so they can be lit alone. */
  draw(ground: number, apart: string | null) {
    const out = {
      gym: '',
      fee: '',
      back: '',
      'gym-on': '',
      'fee-on': '',
      'back-on': '',
    };
    const z = this.zoom.p;
    const s = this.stretch.p;
    for (const b of this.list) {
      const own = Math.max(0.01, b.w.p);
      const h = ((b.piece.a * this.area) / own) * z;
      const w = own * s;
      const x = this.edge + (b.x.p - this.edge) * s;
      const y = ground - (b.y.p + b.under.p / own) * z - h;
      const most = Math.min(w, h) / 2;
      const [a, q, c, e] = b.r.map((v) => Math.min(v, most)) as Box['r'];
      out[
        b.piece.key === apart ? (`${b.piece.kind}-on` as const) : b.piece.kind
      ] +=
        `M${f(x + a)} ${f(y)}H${f(x + w - q)}` +
        (q ? `q${f(q)} 0 ${f(q)} ${f(q)}` : '') +
        `V${f(y + h - c)}` +
        (c ? `q0 ${f(c)} ${f(-c)} ${f(c)}` : '') +
        `H${f(x + e)}` +
        (e ? `q${f(-e)} 0 ${f(-e)} ${f(-e)}` : '') +
        `V${f(y + a)}` +
        (a ? `q0 ${f(-a)} ${f(a)} ${f(-a)}` : '') +
        'z';
    }
    return out;
  }
}
