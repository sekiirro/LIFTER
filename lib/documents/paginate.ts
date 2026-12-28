/**
 * Cuts a book into pages from measured heights. Pure: the browser measures, this decides, tests feed it numbers.
 *
 * Never: a heading left alone at the foot of a page, one row left over on the next, a line cut through, or anything hidden.
 */
export type Lines = {
  /** Where each line starts in the text. */
  at: number[];
  /** Height of one line. */
  high: number;
};
export type Measured = {
  high: number;
  /** Space above that is only there to part it from what comes before. */
  lead?: number;
  /** Only for text that may go on over the page. */
  lines?: Lines;
};
export type PieceSpec = {
  id: string;
  section: string;
  /** Pieces that belong together: a meal, an exercise. */
  group?: string;
  /** A heading: something of its own group must follow it on the same page. */
  head?: boolean;
  /** Always the first thing on a page. */
  start?: boolean;
  /** Reaches the edges of the page, so it starts above the margin. */
  bleed?: boolean;
  /** A page of its own. */
  whole?: boolean;
  /** The group may be cut between its rows even when it would fit on a page by itself. */
  loose?: boolean;
};
export type Cut = { from: number; to: number; first: boolean; last: boolean };
export type Placed = {
  /** Index of the piece. */
  i: number;
  /** The heading of its group, said again at the top of the next page. */
  again?: boolean;
  cut?: Cut;
  /** Below 1 only when one row alone is taller than a page: smaller is better than hidden. */
  fit?: number;
};
export type Page = {
  section: string;
  bleed: boolean;
  whole: boolean;
  placed: Placed[];
  /** What stays empty under the last line. */
  free: number;
};
export type Frame = { high: number; top: number; foot: number };

const LEAST_LINES = 3;
/** A list that goes on over the page takes at least this many rows with it. */
const LEAST_ROWS = 4;

/**
 * Where to turn the page so that a chapter's meals or exercises are spread evenly over as few pages as they need: three
 * and two, not four and a lonely one. Returns the groups that begin a page.
 */
export function evenly(highs: readonly number[], full: number): Set<number> {
  const turns = new Set<number>();
  const n = highs.length;
  if (highs.some((h) => h > full)) return turns;
  let least = 1;
  let y = 0;
  for (const h of highs) {
    if (y + h > full) {
      least++;
      y = 0;
    }
    y += h;
  }
  if (least < 2) return turns;
  /* best[p][i]: the smallest sum of squared empty space with the first i groups on p pages. */
  const best = Array.from({ length: least + 1 }, () =>
    Array<number>(n + 1).fill(Infinity),
  );
  const from = best.map((r) => r.map(() => 0));
  best[0]![0] = 0;
  for (let p = 1; p <= least; p++)
    for (let i = 1; i <= n; i++) {
      let sum = 0;
      for (let k = i - 1; k >= 0; k--) {
        sum += highs[k]!;
        if (sum > full + 0.5) break;
        const cost = best[p - 1]![k]! + (full - sum) ** 2;
        if (cost < best[p]![i]!) {
          best[p]![i] = cost;
          from[p]![i] = k;
        }
      }
    }
  for (let p = least, i = n; p > 1; p--) {
    i = from[p]![i]!;
    turns.add(i);
  }
  return turns;
}

export function paginate(
  pieces: readonly PieceSpec[],
  size: readonly Measured[],
  /** Height of the repeated heading of a group. */
  again: (group: string) => number,
  frame: Frame,
): Page[] {
  const limit = frame.high - frame.foot;
  const full = limit - frame.top;
  const pages: Page[] = [];
  let page: Page | null = null;
  let y = 0;
  const open = (p: PieceSpec) => {
    page = {
      section: p.section,
      bleed: Boolean(p.bleed),
      whole: Boolean(p.whole),
      placed: [],
      free: 0,
    };
    pages.push(page);
    y = p.bleed || p.whole ? 0 : frame.top;
  };
  const put = (placed: Placed, high: number) => {
    const lead =
      placed.again || page!.placed.length ? 0 : (size[placed.i]!.lead ?? 0);
    page!.placed.push(placed);
    y += high - lead;
    page!.free = Math.max(0, limit - y);
  };

  const end = (a: number) => {
    let z = a + 1;
    const g = pieces[a]!.group;
    if (g) while (z < pieces.length && pieces[z]!.group === g) z++;
    return z;
  };
  /* Pages turned on purpose, so a chapter does not end on one lonely thing. */
  const turned = new Set<number>();
  for (let a = 0; a < pieces.length; a = end(a)) {
    const p = pieces[a]!;
    if (!p.start || p.whole || (!p.group && !p.bleed)) continue;
    const at: number[] = [];
    const highs: number[] = [];
    for (let b = a; b < pieces.length; b = end(b)) {
      const q = pieces[b]!;
      if (
        b !== a &&
        (q.start || q.whole || q.section !== p.section || !q.group || q.loose)
      )
        break;
      at.push(b);
      /* An opening starts above the margin, so that much of it costs nothing. */
      highs.push(
        size
          .slice(b, end(b))
          .reduce((n, m) => n + m.high, b === a && p.bleed ? -frame.top : 0),
      );
    }
    /* Every page starts with a heading that needs no space above it. */
    const lead = Math.min(...at.map((b) => size[b]!.lead ?? 0));
    evenly(highs, full + lead).forEach((k) => turned.add(at[k]!));
  }

  for (let a = 0; a < pieces.length;) {
    const first = pieces[a]!;
    const z = end(a);
    if (first.whole) {
      open(first);
      put({ i: a }, frame.high);
      page = null;
      a = z;
      continue;
    }
    if (!page || first.start || turned.has(a)) open(first);
    const total =
      size.slice(a, z).reduce((n, m) => n + m.high, 0) -
      (page!.placed.length ? 0 : (size[a]!.lead ?? 0));
    const room = limit - y;
    if (total <= room + 0.5) {
      for (let i = a; i < z; i++) put({ i }, size[i]!.high);
      a = z;
      continue;
    }
    /* Whole on the next page, unless that would leave a hole and the group can be cut well. */
    if (
      total - (size[a]!.lead ?? 0) <= full &&
      page!.placed.length > 0 &&
      !(first.loose && room > full * 0.42 && z - a >= 5)
    ) {
      open({ ...first, bleed: false });
      for (let i = a; i < z; i++) put({ i }, size[i]!.high);
      a = z;
      continue;
    }
    const over = (p: PieceSpec) => {
      open({ ...p, bleed: false });
      if (first.group && p !== first) {
        const high = again(first.group);
        if (high) put({ i: a, again: true }, high);
      }
    };
    /* Where a list would leave one or two rows for the next page, it is turned earlier. */
    let early = -1;
    if (first.loose && z - a > LEAST_ROWS + 1) {
      let at = y;
      let cut = a;
      for (let i = a; i < z; i++) {
        if (at + size[i]!.high > limit + 0.5 && i > a) {
          cut = i;
          at = frame.top + (first.group ? again(first.group) : 0);
        }
        at += size[i]!.high;
      }
      /* Never at the price of a heading left alone. */
      if (cut > a && z - cut < LEAST_ROWS && !pieces[z - LEAST_ROWS - 1]?.head)
        early = z - LEAST_ROWS;
    }
    for (let i = a; i < z; i++) {
      const p = pieces[i]!;
      if (i === early && page!.placed.length) over(p);
      const m = size[i]!;
      const next = i + 1 < z ? size[i + 1]! : null;
      const least = (x: Measured) =>
        x.lines && x.lines.at.length > LEAST_LINES * 2
          ? x.high - (x.lines.at.length - LEAST_LINES) * x.lines.high
          : x.high;
      /* A heading is followed by what it is about, not only by a remark: note and first row come with it, where a page holds them. */
      const after = next?.lines && i + 2 < z ? size[i + 2]! : null;
      const together = after ? m.high + next!.high + least(after) : 0;
      const need =
        p.head && next
          ? together && together <= full
            ? together
            : m.high + least(next)
          : m.high;
      const only = z - i === 2 && !p.head && i - a >= 3;
      const both = only ? m.high + size[i + 1]!.high : 0;
      /* A heading waits for what follows it, and the last two rows cross together. */
      if (
        ((p.head && y + need > limit) ||
          (only && y + both > limit && y + m.high <= limit)) &&
        page!.placed.length > 0
      )
        over(p);
      if (y + m.high <= limit + 0.5) {
        put({ i }, m.high);
        continue;
      }
      if (m.lines && m.lines.at.length > LEAST_LINES) {
        const { at, high } = m.lines;
        const rest = m.high - at.length * high;
        let line = 0;
        while (line < at.length) {
          const left = at.length - line;
          let n = Math.min(
            left,
            Math.floor((limit - y - (line ? 0 : rest)) / high),
          );
          if (n < left && left - n < LEAST_LINES) n = left - LEAST_LINES;
          if (n < Math.min(left, LEAST_LINES)) {
            /* A fresh page always takes some, so this ends. */
            if (y > frame.top + 1 && page!.placed.some((x) => !x.again)) {
              over(p);
              continue;
            }
            n = Math.max(1, Math.min(left, LEAST_LINES));
          }
          put(
            {
              i,
              cut: {
                from: at[line]!,
                to: line + n < at.length ? at[line + n]! : Infinity,
                first: line === 0,
                last: line + n >= at.length,
              },
            },
            n * high + (line ? 0 : rest),
          );
          line += n;
          if (line < at.length) over(p);
        }
        continue;
      }
      if (page!.placed.some((x) => !x.again)) over(p);
      const free = limit - y;
      put(
        m.high > free ? { i, fit: free / m.high } : { i },
        Math.min(m.high, free),
      );
    }
    a = z;
  }
  return pages;
}
