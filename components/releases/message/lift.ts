/* The part of a picture that changed, and where it stands once it has risen out of it. All numbers are parts of the
   picture (0 to 1), so they hold at every size. */
export type Lift = { x: number; y: number; w: number; h: number };
export type Risen = Lift & { s: number; above: boolean };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A box somebody drew, brought inside the picture and to a size that can be read. */
export const asLift = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Lift | null => {
  const x = clamp(Math.min(x0, x1), 0, 1);
  const y = clamp(Math.min(y0, y1), 0, 1);
  const w = clamp(Math.max(x0, x1), 0, 1) - x;
  const h = clamp(Math.max(y0, y1), 0, 1) - y;
  return w < 0.05 || h < 0.025 ? null : { x, y, w, h };
};
/** `ratio` is the picture's width by its height. */
export function rise(l: Lift, ratio: number): Risen {
  const tall = ratio < 0.95;
  // A narrow picture lets it reach out on both sides; a wide one keeps it nearly inside.
  const over = tall ? 0.2 : 0.035;
  const gap = tall ? 0.022 : 0.04;
  // It goes where there is more room. Above it may reach a little over the edge, below it never does: words stand there.
  const up = l.y - gap + 0.1;
  const down = 1 - l.y - l.h - gap;
  const above = up >= down;
  const most = Math.min(3, (1 + 2 * over) / l.w, (tall ? 0.34 : 0.56) / l.h);
  // As large as the room allows; a large part may lie over its own place rather than stay too small to read.
  const s = Math.max(
    1.06,
    Math.min(most, Math.max(1.3, Math.max(up, down) / l.h)),
  );
  const w = l.w * s;
  const h = l.h * s;
  const x = clamp(l.x + l.w / 2 - w / 2, -over, 1 + over - w);
  const y = above
    ? Math.max(l.y - gap - h, -0.1)
    : Math.min(l.y + l.h + gap, 1 - h);
  return { x, y, w, h, s, above };
}
/** The light between the two: four corners, from the place in the picture to what stands out of it. */
export const beam = (l: Lift, r: Risen): [number, number][] => {
  const from = r.above ? l.y : l.y + l.h;
  const to = r.above ? r.y + r.h : r.y;
  return [
    [l.x, from],
    [l.x + l.w, from],
    [r.x + r.w, to],
    [r.x, to],
  ];
};
