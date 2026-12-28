/* Where four apps stand when one of them faces you and the others turn away beside it. A turned one is not squeezed: it
   shows a part of itself, at the size it always has. On a phone the open one stands in the middle and its neighbours look
   in from the edges. Worked out left to right; the page mirrors it for Arabic. Pure numbers, so it can be tested. */
export type Size = { w: number; h: number };
/** `edge` is the side it turns on: its left edge when it stands after the open one, its right edge before it. */
export type Pose = { edge: number; turn: number; w: number };
export type Line = { x: number; poses: Pose[] };
export type Stand = {
  margin: number;
  gap: number;
  /** The others only look in. */ peek: boolean;
  /** The open one in the middle. */ middle?: boolean;
};
export const EYE = 1700;
/** How much more of an app is shown than there is room for: it stands a little turned, so it stays readable. */
const MORE = 1.2;
const LEAST = 16;

/** Where the far edge is seen when a sheet of width `w` turns by `turn` degrees on `edge`, away from the eye. */
export const seenAt = (
  edge: number,
  w: number,
  turn: number,
  eyeX: number,
  side: 1 | -1,
) => {
  const a = (turn * Math.PI) / 180;
  return (
    eyeX +
    (edge + side * w * Math.cos(a) - eyeX) * (EYE / (EYE + w * Math.sin(a)))
  );
};
/** How far it must turn to be seen in the room it has. */
function turnFor(
  edge: number,
  w: number,
  room: number,
  eyeX: number,
  side: 1 | -1,
): number {
  const goal = edge + side * room;
  if (side * (seenAt(edge, w, LEAST, eyeX, side) - goal) <= 0) return LEAST;
  let lo = LEAST;
  let hi = 86;
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2;
    if (side * (seenAt(edge, w, mid, eyeX, side) - goal) > 0) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function lineUp(
  sizes: readonly Size[],
  open: number,
  width: number,
  o: Stand,
): Line {
  const mine = sizes[open]!.w;
  const others = sizes.length - 1;
  const eyeX = width / 2;
  const spare = Math.max(0, width - o.margin * 2 - mine - o.gap * others);
  const near = (i: number) =>
    o.peek
      ? Math.abs(i - open) === 1
        ? 1
        : 0.62
      : sizes[i]!.w < mine * 0.6
        ? 0.92
        : 1;
  const weight = sizes.reduce((s, _, i) => s + (i === open ? 0 : near(i)), 0);
  // A phone that is open keeps some air on its far side: the light stands there.
  const air = !o.peek && !o.middle && mine < width * 0.3 ? spare * 0.12 : 0;
  const room = (i: number) => ((spare - air) * near(i)) / weight;
  // A phone is narrow enough to be shown whole.
  const shown = (i: number) =>
    o.middle || sizes[i]!.w < room(i) * 1.45 ? sizes[i]!.w : room(i) * MORE;
  const before = sizes.reduce(
    (s, _, i) => s + (i < open ? room(i) + o.gap : 0),
    0,
  );
  const x = o.middle
    ? (width - mine) / 2
    : o.margin + before + (open === 0 ? 0 : air * 0.25);
  const poses: Pose[] = sizes.map(({ w }) => ({ edge: 0, turn: 0, w }));
  const stand = (i: number, edge: number, side: 1 | -1) => {
    const w = shown(i);
    const turn = o.middle ? 20 : turnFor(edge, w, room(i), eyeX, side);
    poses[i] = { edge, turn, w };
    return o.middle
      ? edge + side * (w + o.gap)
      : seenAt(edge, w, turn, eyeX, side) + side * o.gap;
  };
  let edge = x + mine + o.gap;
  for (let i = open + 1; i < sizes.length; i += 1) edge = stand(i, edge, 1);
  edge = x - o.gap;
  for (let i = open - 1; i >= 0; i -= 1) edge = stand(i, edge, -1);
  return { x, poses };
}

export type Place = {
  left: number;
  turn: number;
  side: 1 | -1;
  from: number;
  to: number;
  /** How much of it is shown. */ w: number;
};
/** Everything between two of them is a mix of the two, so a hand can stop it anywhere. */
export function between(
  lines: readonly Line[],
  sizes: readonly Size[],
  at: number,
  width: number,
): Place[] {
  const last = lines.length - 1;
  const p = Math.min(last, Math.max(0, at));
  const s = Math.min(last - 1, Math.floor(p));
  const k = p - s;
  const a = lines[s]!;
  const b = lines[s + 1]!;
  const mix = (x: number, y: number) => x + (y - x) * k;
  return sizes.map(({ w: full }, i) => {
    const after = i > s;
    const pa = i === s ? { edge: a.x + full, turn: 0, w: full } : a.poses[i]!;
    const pb = i === s + 1 ? { edge: b.x, turn: 0, w: full } : b.poses[i]!;
    const edge = mix(pa.edge, pb.edge);
    const turn = mix(pa.turn, pb.turn);
    const w = mix(pa.w, pb.w);
    const side = after ? 1 : -1;
    const far = seenAt(edge, w, turn, width / 2, side);
    return {
      left: after ? edge : edge - w,
      turn: side * turn,
      side,
      from: Math.min(edge, far),
      to: Math.max(edge, far),
      w,
    };
  });
}
/** What is cut off on either side of a turned app: it begins at `start` (a part of its width) and ends inside it. */
export const cut = (full: number, w: number, start: number) => {
  const all = Math.max(0, full - w);
  const from = Math.min(start * full, all);
  return { from, to: all - from };
};
