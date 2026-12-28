/** Where drawings stand and how large a gram is. Pure, so the drawing and the words under it always agree. */
export type Place = { x: number; y: number; radius: number };
export type Arranged = { pitch: number; places: Place[] };

/** A gram on an open page. A large amount steps back only when it no longer fits. */
export const PITCH = 15;
const GAP = 40;
const NARROW = 132;
/** The least width at which this many foods, with their words, can stand side by side. */
export const widthFor = (count: number) =>
  count * NARROW + (count - 1) * GAP + 28;

export function arrange(
  grams: readonly number[],
  width: number,
  height: number,
  rtl: boolean,
  options: {
    pitch?: number;
    pad?: number;
    column?: boolean;
    label?: number;
  } = {},
): Arranged {
  const { pitch: most = PITCH, pad = 14, column = false, label = 0 } = options;
  const roots = grams.map((g) => Math.sqrt(Math.max(1, g)));
  if (!roots.length || width <= 0 || height <= 0)
    return { pitch: most, places: [] };
  const along = column ? height : width;
  const across = column ? width : height;
  const one = roots.length === 1;
  const gap = column ? 16 : GAP;
  const least = one ? 0 : column ? label : NARROW;
  const edge = (root: number, pitch: number) =>
    Math.max(least / 2, root * pitch);
  // Two neighbours stand as close as their drawings or their words allow, so a small one gives its room to a large one.
  const step = (i: number, pitch: number) =>
    Math.max(least, (roots[i]! + roots[i + 1]!) * pitch) + gap;
  const length = (pitch: number) =>
    edge(roots[0]!, pitch) +
    roots.slice(1).reduce((sum, _, i) => sum + step(i, pitch), 0) +
    edge(roots.at(-1)!, pitch);
  const fits = (pitch: number) =>
    2 * Math.max(...roots) * pitch + pad * 2 <= across &&
    length(pitch) + pad * 2 <= along;
  let low = 0.4;
  let high = most;
  if (!fits(high))
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
  else low = high;
  const pitch = low;
  const used = length(pitch);
  // Few foods are not pushed to the walls: they stand together around the middle.
  const spare = one
    ? 0
    : Math.min(
        gap * 1.4,
        Math.max(0, (along - pad * 2 - used) / (roots.length + 1)),
      );
  const total = used + spare * (roots.length - 1);
  let at = (along - total) / 2 + edge(roots[0]!, pitch);
  const places = roots.map((root, i) => {
    const centre = at;
    if (i < roots.length - 1) at += step(i, pitch) + spare;
    const x = column ? across / 2 : rtl ? along - centre : centre;
    const y = column ? centre : across / 2;
    return { x, y, radius: root * pitch };
  });
  return { pitch, places };
}
