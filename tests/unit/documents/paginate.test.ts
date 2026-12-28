import { describe, expect, it } from 'vitest';
import {
  evenly,
  paginate,
  type Measured,
  type Page,
  type PieceSpec,
} from '../../../lib/documents/paginate';

const frame = { high: 700, top: 60, foot: 40 };
const ROOM = 600;
const run = (pieces: PieceSpec[], size: Measured[], again = 20) =>
  paginate(pieces, size, () => again, frame);
/** Nothing lost, nothing twice, nothing out of order, nothing past the foot of the page. */
function sound(
  pieces: PieceSpec[],
  size: Measured[],
  pages: Page[],
  again = 20,
) {
  const seen: number[] = [];
  for (const page of pages) {
    let y = page.bleed || page.whole ? 0 : frame.top;
    page.placed.forEach((p, at) => {
      const m = size[p.i]!;
      if (p.again) y += again;
      else if (p.cut) {
        seen.push(p.i);
        const lines = m.lines!.at.filter(
          (x) => x >= p.cut!.from && x < p.cut!.to,
        ).length;
        y +=
          lines * m.lines!.high +
          (p.cut.first ? m.high - m.lines!.at.length * m.lines!.high : 0);
      } else {
        seen.push(p.i);
        y += (p.fit ?? 1) * m.high - (at ? 0 : (m.lead ?? 0));
      }
    });
    if (!page.whole) expect(y).toBeLessThanOrEqual(frame.high - frame.foot + 1);
    expect(page.placed.length).toBeGreaterThan(0);
  }
  expect([...new Set(seen)]).toEqual(pieces.map((_, i) => i));
}
/** The same numbers every time. */
function dice(seed: number) {
  let a = seed;
  return () => (a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}

describe('paginate', () => {
  it('keeps every piece, in order and on the page, for five hundred made-up books', () => {
    for (let s = 1; s <= 500; s++) {
      const r = dice(s);
      const pieces: PieceSpec[] = [];
      const size: Measured[] = [];
      const add = (p: Omit<PieceSpec, 'id' | 'section'>, m: Measured) => {
        pieces.push({ id: String(pieces.length), section: 's', ...p });
        size.push(m);
      };
      add({ whole: true }, { high: 700 });
      const groups = 1 + Math.floor(r() * 9);
      for (let g = 0; g < groups; g++) {
        const group = `g${g}`;
        const loose = r() < 0.2;
        if (r() < 0.2)
          add({ start: true, bleed: true }, { high: 100 + r() * 500 });
        add(
          { group, head: true, loose, start: r() < 0.3 },
          { high: 30 + r() * 80, lead: r() < 0.5 ? 24 : 0 },
        );
        const rows = Math.floor(r() * 14);
        for (let k = 0; k < rows; k++)
          add({ group, loose }, { high: 12 + r() * 90 });
        if (r() < 0.3) {
          const n = 1 + Math.floor(r() * 60);
          add(
            { group, loose },
            {
              high: n * 22 + 8,
              lines: {
                at: Array.from({ length: n }, (_, i) => i * 40),
                high: 22,
              },
            },
          );
        }
      }
      sound(pieces, size, run(pieces, size));
    }
  });
  it('never leaves a heading alone at the foot of a page', () => {
    const pieces = ['a', 'b'].flatMap((g): PieceSpec[] => [
      { id: g, section: 's', group: g, head: true, loose: true },
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({
        id: `${g}${n}`,
        section: 's',
        group: g,
        loose: true,
      })),
    ]);
    const size = pieces.map((p) => ({ high: p.head ? 40 : 70 }));
    for (const page of run(pieces, size))
      expect(pieces[page.placed.at(-1)!.i]!.head).toBeFalsy();
  });
  it('takes a meal to the next page rather than leave its name and note without a food', () => {
    const meal: PieceSpec[] = [
      { id: 'before', section: 's' },
      { id: 'name', section: 's', group: 'g', head: true },
      { id: 'note', section: 's', group: 'g' },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `food${i}`,
        section: 's',
        group: 'g',
      })),
    ];
    const lines = {
      at: Array.from({ length: 10 }, (_, i) => i * 40),
      high: 20,
    };
    const pages = run(meal, [
      { high: 300 },
      { high: 40 },
      { high: 210, lines },
      ...Array.from({ length: 5 }, () => ({ high: 90 })),
    ]);
    const first = pages.findIndex((p) => p.placed.some((x) => x.i === 1));
    expect(pages[first]!.placed.map((x) => x.i)).toEqual([1, 2, 3, 4, 5]);
    expect(pages[first]!.placed.every((x) => !x.cut)).toBe(true);
  });
  it('takes at least four rows of a list over the page', () => {
    const pieces: PieceSpec[] = Array.from({ length: 13 }, (_, i) => ({
      id: `${i}`,
      section: 's',
      group: 'g',
      loose: true,
      head: i === 0,
    }));
    const pages = run(
      pieces,
      pieces.map(() => ({ high: 50 })),
    );
    expect(pages).toHaveLength(2);
    expect(pages[1]!.placed.filter((p) => !p.again)).toHaveLength(4);
  });
  it('would rather leave two rows over than a heading alone', () => {
    const pieces: PieceSpec[] = Array.from({ length: 6 }, (_, i) => ({
      id: `${i}`,
      section: 's',
      group: 'g',
      loose: true,
      head: i < 2,
    }));
    const pages = run(
      pieces,
      [40, 40, 140, 140, 140, 140].map((high) => ({ high })),
    );
    expect(pages[0]!.placed.at(-1)!.i).toBeGreaterThan(1);
  });
  it('shrinks a row only when it is taller than a whole page', () => {
    const pages = run([{ id: 'x', section: 's' }], [{ high: ROOM * 2 }]);
    expect(pages[0]!.placed[0]!.fit).toBeCloseTo(0.5, 2);
  });
  it('spreads groups evenly instead of leaving the last one alone', () => {
    expect([...evenly([200, 200, 200, 200], ROOM)]).toEqual([2]);
    expect([...evenly([100, 100], ROOM)]).toEqual([]);
    expect([...evenly([900, 100], ROOM)]).toEqual([]);
  });
});
