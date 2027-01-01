/** Salaries, from the front: three wide steps are the three things that can be true of a salary. */
import type { SalaryRow } from './model';
import { AT, SLIM, SLOTS, type Put, type Slot } from './world';

export type TierId = 'paid' | 'ready' | 'wait';
export const tierOf = (r: SalaryRow): TierId =>
  r.pay.paid
    ? 'paid'
    : r.net === null || r.part?.open.length || r.pay.clash || r.pay.running
      ? 'wait'
      : 'ready';
export type Tier = {
  id: TierId;
  rows: SalaryRow[];
  /** The front edge everybody stands on. */ y: number;
  /** Height of the face, where names and words are. */ face: number;
  w: number;
  lines: number;
  per: number;
  pitch: number;
  x: number;
  /** Where its face begins and ends. */ x0: number;
  x1: number;
  /** Phone: where its words start, and how tall it is with them. */ head?: number;
  tall?: number;
};
export type TeamPlan = ReturnType<typeof teamPlan>;
/** Room for a name and an amount under a line that is not the front one. */
const UNDER = 70;
/** What a step needs at its end: nothing, the button that pays everybody, or the ways out of waiting. */
export const ACT = { paid: 0, ready: 262, wait: 344 } as const;
/** An amount in words ("355 USD", "No salary") is wider than one in figures. */
const wordy = (r: SalaryRow) => r.net === null || r.staff.cur !== 'EGP';

/**
 * Three steps on one grid: words | people | what can be done. The words and the button have a column of their own, so a name or an
 * amount can never stand on them, however many people there are.
 */
export function teamPlan({
  W,
  H: H0,
  rows,
  top,
  open,
  aside,
  climb,
  pale,
}: {
  W: number;
  H: number;
  rows: SalaryRow[];
  /** Where the first heads may be. */ top: number;
  /** Somebody has come forward: the others leave the place to them. */ open:
    string | null;
  /** The caption needs the start side, so everybody moves over. */ aside?: boolean;
  /** Everybody stands on a small step of their own, this high. */ climb?: Map<
    string,
    number
  > | null;
  /** Whose step is not the one being changed. */ pale?: Set<string> | null;
}) {
  const phone = false,
    slim = W < SLIM,
    /* Narrow: the words of a step stand under the names, not beside them. */ FACE =
      slim ? 104 : 58,
    start = aside && !slim ? 540 : 0,
    words = slim || aside ? 0 : W < 1000 ? 176 : 208;
  const by: Record<TierId, SalaryRow[]> = { paid: [], ready: [], wait: [] };
  for (const r of rows) by[tierOf(r)].push(r);
  by.wait.sort((a, b) => Number(a.net === null) - Number(b.net === null));
  const ids: TierId[] = ['paid', 'ready', 'wait'],
    here = ids.filter((i) => by[i].length),
    causes = new Set(
      by.wait.flatMap((r) =>
        r.net === null ? ['none'] : (r.part?.open ?? []),
      ),
    ).size,
    /* Every way out of waiting has its own line, inside the page. */ ways =
      Math.max(0, 12 + causes * 34 - (slim ? 44 : FACE)),
    over = climb ? 66 : 8,
    GAP = 26;
  const first = start + words,
    room = (id: TierId) =>
      W -
      first -
      (slim || aside || open
        ? 0
        : id === 'ready' && by.ready.length < 2
          ? 0
          : ACT[id]) -
      (slim ? 0 : 8),
    least = (id: TierId) => (by[id].some(wordy) ? 84 : 58);
  /* One distance between people on every step, unless a step has too many of them for it. */
  const even = Math.max(
    76,
    Math.min(104, ...here.map((i) => room(i) / by[i].length)),
  );
  /* More than fit on one line stand on lines of the same length, and get the room that gives them. */
  const across = Object.fromEntries(
    ids.map((i) => {
      const n = Math.max(1, by[i].length),
        most = Math.max(
          1,
          Math.floor(
            (room(i) + 1) / Math.min(even, Math.max(least(i), room(i) / n)),
          ),
        ),
        lines = Math.ceil(n / most),
        per = Math.ceil(n / lines);
      return [
        i,
        {
          per,
          lines,
          pitch:
            lines > 1
              ? Math.min(104, room(i) / per)
              : Math.min(even, room(i) / n),
        },
      ];
    }),
  ) as Record<TierId, { per: number; pitch: number; lines: number }>;
  const cap: Record<TierId, number> = {
      paid: here.length === 1 ? 96 : 70,
      ready: 84,
      wait: 74,
    },
    small = 52,
    wide = (i: TierId) => Math.min(cap[i], across[i].pitch * 0.94);
  const sum = (w: (i: TierId) => number) =>
    here.reduce(
      (q, i) =>
        q +
        across[i].lines * w(i) * 1.2312 +
        (across[i].lines - 1) * UNDER +
        over +
        FACE +
        GAP,
      -GAP,
    ) + ways;
  /* As large as the height allows. A large team is not made smaller than can be read: the page becomes longer instead. */
  const k = Math.max(
      0,
      Math.min(
        1,
        (H0 - top - sum((i) => Math.min(small, wide(i)))) /
          Math.max(1, sum(wide) - sum((i) => Math.min(small, wide(i)))),
      ),
    ),
    size = (i: TierId) => {
      const a = Math.min(small, wide(i));
      return a + (wide(i) - a) * k;
    },
    H = open ? H0 : Math.max(H0, Math.ceil(top + sum(size) + 4));
  const people = new Map<string, Put>(),
    steps = new Map<
      number,
      Partial<Slot> & { x0: number; x1: number; y: number }
    >(),
    tiers: Tier[] = [],
    many = Math.max(...ids.map((i) => by[i].length)) > 16;
  let at = top,
    shelf: number = AT.own;
  ids.forEach((id, n) => {
    const list = by[id],
      { per, pitch, lines } = across[id],
      w = size(id),
      high = list.length ? lines * w * 1.2312 + (lines - 1) * UNDER + over : 0,
      y = at + high;
    list.forEach((r, i) => {
      const line = Math.floor(i / per),
        col = i % per;
      people.set(r.staff.id, {
        x: first + (col + 0.5) * pitch,
        y:
          y -
          4 -
          (climb?.get(r.staff.id) ?? 0) -
          (lines - 1 - line) * (w * 1.2312 + UNDER),
        w,
        ...(open && r.staff.id !== open ? { o: 0 } : {}),
      });
    });
    /* A step nobody stands on is not there. Waiting is drawn, not filled. Blue is the one that can be paid now. */
    const shown = list.length && !open ? 1 : 0;
    steps.set(AT.tier + n, {
      x0: start,
      x1: W,
      y,
      melt: FACE,
      a: id === 'wait' ? 0 : shown,
      l: 0,
      /* On a step seen from the front: how blue its edge is. */ r:
        id === 'ready' ? 100 : 0,
      tone: 0,
      d: 0,
      wide: 1,
    });
    if (shown && lines > 1)
      for (let l = 0; l < lines - 1; l++)
        if (shelf < SLOTS)
          steps.set(shelf++, {
            x0: first,
            x1: first + pitch * per,
            y: y - (lines - 1 - l) * (w * 1.2312 + UNDER),
            melt: 46,
            a: id === 'wait' ? 0.2 : 0.4,
            l: 0,
            r: 0,
            tone: 0,
            d: 0,
            wide: 1,
          });
    tiers.push({
      id,
      rows: list,
      y,
      face: FACE,
      w,
      lines,
      per,
      pitch,
      x: first,
      x0: start,
      x1: W,
    });
    if (list.length) at = y + FACE + GAP;
  });
  /* Their own small steps: what November's points are worth, as high as it is much. */
  if (climb && !open && rows.length <= 18)
    rows.forEach((r, i) => {
      const p = people.get(r.staff.id)!,
        h = climb.get(r.staff.id) ?? 0;
      steps.set(i, {
        x0: p.x - p.w * 0.5,
        x1: p.x + p.w * 0.5,
        y: p.y + 4,
        melt: Math.max(0.6, h),
        a: h > 1 ? (pale?.has(r.staff.id) ? 0.28 : 1) : 0,
        l: 0,
        r: 0,
        tone: 0,
        d: 0,
        wide: 0.8,
      });
    });
  return {
    W,
    H,
    phone,
    slim,
    floor: H,
    tiers,
    people,
    steps,
    many,
    room: W,
    start,
    side: words,
  };
}

/** On a phone the three steps stand under each other, each with its words first and its action last. Whoever is paid stands close together: they need nothing any more. */
export function phoneTeam({
  W,
  rows,
  open,
  aside,
  causes,
  cap,
}: {
  /** How tall the words above them are. */ cap: number;
  /** How many things people wait for. */ causes: number;
  W: number;
  rows: SalaryRow[];
  open: string | null;
  aside: boolean;
}): TeamPlan {
  const by: Record<TierId, SalaryRow[]> = { paid: [], ready: [], wait: [] };
  for (const r of rows) by[tierOf(r)].push(r);
  by.wait.sort((a, b) => Number(a.net === null) - Number(b.net === null));
  const people = new Map<string, Put>(),
    steps = new Map<
      number,
      Partial<Slot> & { x0: number; x1: number; y: number }
    >(),
    tiers: Tier[] = [];
  if (open) {
    const H = 392;
    rows.forEach((r, i) =>
      people.set(r.staff.id, {
        x: ((i + 0.5) / rows.length) * W,
        y: H + 90,
        w: 60,
        o: 0,
      }),
    );
    (['paid', 'ready', 'wait'] as const).forEach((id) =>
      tiers.push({
        id,
        rows: by[id],
        y: H,
        face: 0,
        w: 60,
        lines: 1,
        per: 1,
        pitch: 0,
        x: 0,
        x0: 0,
        x1: W,
      }),
    );
    return {
      W,
      H,
      phone: true,
      slim: true,
      floor: H,
      tiers,
      people,
      steps,
      many: false,
      room: W,
      start: 0,
      side: 0,
    };
  }
  let at = cap + 26,
    spare: number = AT.own;
  void aside;
  (['paid', 'ready', 'wait'] as const).forEach((id, k) => {
    const list = by[id],
      n = list.length;
    if (!n) {
      tiers.push({
        id,
        rows: list,
        y: at,
        face: 0,
        w: 0,
        lines: 0,
        per: 1,
        pitch: 0,
        x: 0,
        x0: 0,
        x1: W,
        head: at,
        tall: 0,
      });
      return;
    }
    const small = id === 'paid' && n > 10,
      per = small
        ? n
        : id === 'paid'
          ? Math.min(5, n)
          : n < 6
            ? n
            : n === 6 || n === 9
              ? 3
              : 4,
      w = small
        ? Math.min(58, W / 6)
        : id === 'paid'
          ? Math.min(60, W / 6)
          : Math.min(per === 3 ? 86 : 76, (W / per) * 0.94),
      pitch = small
        ? Math.min(w * 0.74, (W - w) / Math.max(1, n - 1))
        : id === 'paid'
          ? W / 5
          : W / per,
      lines = Math.ceil(n / per),
      tag = small ? 0 : 42,
      head = at,
      first = at + 48 + w * 1.2312,
      line = w * 1.2312 + tag + 14;
    list.forEach((r, i) => {
      const row = Math.floor(i / per),
        col = i % per,
        inRow = Math.min(per, n - row * per);
      people.set(r.staff.id, {
        x: small
          ? w / 2 + col * pitch
          : (col + 0.5) * pitch + ((per - inRow) * pitch) / 2,
        y: first + row * line - 5,
        w,
      });
    });
    for (let l = 0; l < lines; l++)
      if (!l || spare < SLOTS)
        steps.set(l ? spare++ : AT.tier + k, {
          x0: -20,
          x1: W + 20,
          y: first + l * line,
          melt: small ? 24 : 50,
          a: id === 'wait' ? 0.5 : 1,
          l: 0,
          r: id === 'ready' ? 100 : 0,
          tone: 0,
          d: 0,
          wide: 1,
        });
    const foot =
        id === 'ready' && n > 1 ? 62 : id === 'wait' ? causes * 54 + 4 : 0,
      tall = 48 + w * 1.2312 + (lines - 1) * line + tag + foot;
    tiers.push({
      id,
      rows: list,
      y: first + (lines - 1) * line,
      face: 40,
      w,
      lines,
      per,
      pitch,
      x: 0,
      x0: 0,
      x1: W,
      head,
      tall,
    });
    at = head + tall + (small ? 30 : 34);
  });
  return {
    W,
    H: at,
    phone: true,
    slim: true,
    floor: at,
    tiers,
    people,
    steps,
    many: false,
    room: W,
    start: 0,
    side: 0,
  };
}
