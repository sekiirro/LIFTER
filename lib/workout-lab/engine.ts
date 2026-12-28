/*
 * The four calculators, on the program itself. One pass, no React, no rounding: rounding belongs to whoever shows it.
 * Rules, sources and limits: ~/.lifter/exercise-lab/research/SCIENCE-SPEC.md. Every number that is a convention or an
 * assumption of ours lives in SETTINGS, nowhere else.
 */
import {
  rirAt,
  working,
  type Day,
  type Id,
  type Item,
  type Program,
  type Range,
} from './types';

export type Facts = {
  id: Id;
  primary: string;
  secondary: string[];
  equip: string;
  perSide?: boolean;
  timed?: boolean;
  /** False for a stretch or a hold: it takes time and is never training volume. */
  counts?: boolean;
};
export type Library = ReadonlyMap<Id, Facts>;
export type Three = [low: number, mid: number, high: number];
export type Dataset = 'schoenfeld' | 'pelland';

export type Settings = {
  /** What one set is worth for a muscle that only helps. LIFTER's rule since 2026-11, and the best supported single value. */
  indirect: number;
  dataset: Dataset;
  /** Sets once a week that keep a muscle where it is. */
  maintenance: 3 | 4;
  /** Hours the model lets one session's stimulus last. */
  hours: number;
  /** Likely minutes of general warm-up before the first exercise. The quick pace skips it, the slow one doubles it. */
  arrival: number;
  /** A plan of fewer than seven days: does it start again right after its last day, or is it a week with open days? */
  repeats: boolean;
};
export const SETTINGS: Settings = {
  indirect: 0.5,
  dataset: 'schoenfeld',
  maintenance: 3,
  hours: 48,
  arrival: 5,
  repeats: false,
};

/* ================= stimulus of one session ================= */
/** Curves of the public calculator, checked against its own output on 2026-12-25 (13 cases, 52 numbers). Index = sets. */
export const CURVES: Record<Dataset, readonly number[]> = {
  schoenfeld: [
    0, 1, 1.39, 1.61, 1.77, 1.9, 2, 2.09, 2.16, 2.23, 2.29, 2.34, 2.39, 2.43,
    2.47, 2.5, 2.53, 2.56, 2.58, 2.6, 2.62,
  ],
  pelland: [
    0, 1, 1.82, 2.5, 3.07, 3.56, 4, 4.4, 4.78, 5.16, 5.52, 5.86, 6.18, 6.48,
    6.76, 7.02, 7.27, 7.5, 7.72, 7.93, 8.13,
  ],
};
export function stimulusOf(sets: number, dataset: Dataset): number {
  const c = CURVES[dataset];
  if (!(sets > 0)) return 0;
  const top = c.length - 1;
  if (sets >= top) return c[top]!;
  const lo = Math.floor(sets);
  return c[lo]! + (c[lo + 1]! - c[lo]!) * (sets - lo);
}
export function lossPerDay(
  s: Pick<Settings, 'dataset' | 'maintenance' | 'hours'>,
): number {
  return (
    Math.round(
      (stimulusOf(s.maintenance, s.dataset) / (7 - s.hours / 24)) * 100,
    ) / 100
  );
}
/** Days of a repeating cycle no session's window reaches. */
export function openDays(
  at: readonly number[],
  window: number,
  cycle: number,
): number {
  if (!at.length) return cycle;
  if (window >= cycle) return 0;
  const sorted = [...new Set(at)].sort((a, b) => a - b);
  let covered = 0;
  sorted.forEach((t, i) => {
    const next = i + 1 < sorted.length ? sorted[i + 1]! : sorted[0]! + cycle;
    covered += Math.min(window, next - t);
  });
  return Math.max(0, cycle - covered);
}

/** The same number of sets, spread evenly over a week: what the coach asks when there is no plan yet. */
export function netOf(
  sets: number,
  times: number,
  s: Pick<Settings, 'dataset' | 'maintenance' | 'hours'>,
): { each: number; gross: number; loss: number; net: number; open: number } {
  const each = stimulusOf(sets, s.dataset),
    gross = each * times;
  const open = openDays(
    Array.from({ length: times }, (_, i) => (i * 7) / times),
    s.hours / 24,
    7,
  );
  const loss = open * lossPerDay(s);
  return { each, gross, loss, net: gross - loss, open };
}

/* ================= muscles over the cycle ================= */
export type Part = { itemId: Id; sets: number; weight: number };
export type Cell = {
  direct: number;
  indirect: number;
  /** direct + indirect x weight */ value: number;
  parts: Part[];
};
export type Gap = {
  from: number;
  to: number;
  /** Start to start, in hours, on a repeating cycle. */ hours: number;
};
export type MuscleWeek = {
  muscle: string;
  cells: Cell[];
  /** All of these are per seven days. */
  direct: number;
  indirect: number;
  value: number;
  /** Days of the cycle on which it is trained at all, and as the main muscle. */
  days: number[];
  directDays: number[];
  timesAWeek: number;
  directTimesAWeek: number;
  gaps: Gap[];
  gross: number;
  loss: number;
  net: number;
  biggest: number;
  /** Sets by how close to failure they are asked to stop. */
  byRir: { near: number; mid: number; far: number; unknown: number };
};
export type Analysis = {
  cycle: number;
  muscles: Map<string, MuscleWeek>;
  trainingDays: number;
  longestRun: number;
  sets: number;
};

const blank = (): Cell => ({ direct: 0, indirect: 0, value: 0, parts: [] });

/** Longest stretch of true, going round the end when the cycle repeats. */
function longestRun(flags: boolean[]): number {
  if (flags.every(Boolean)) return flags.length;
  let best = 0,
    run = 0;
  for (let i = 0; i < flags.length * 2; i++) {
    run = flags[i % flags.length] ? run + 1 : 0;
    if (run > best) best = run;
  }
  return Math.min(best, flags.length);
}

export function analyse(
  program: Program,
  library: Library,
  settings: Settings = SETTINGS,
): Analysis {
  const cycle = !program.days.length
    ? 0
    : settings.repeats
      ? program.days.length
      : Math.max(7, program.days.length);
  const muscles = new Map<string, MuscleWeek>();
  const scale = cycle ? 7 / cycle : 0;
  let sets = 0;
  const cellOf = (muscle: string, day: number, item: Item) => {
    let m = muscles.get(muscle);
    if (!m) {
      m = {
        muscle,
        cells: Array.from({ length: cycle }, blank),
        direct: 0,
        indirect: 0,
        value: 0,
        days: [],
        directDays: [],
        timesAWeek: 0,
        directTimesAWeek: 0,
        gaps: [],
        gross: 0,
        loss: 0,
        net: 0,
        biggest: 0,
        byRir: { near: 0, mid: 0, far: 0, unknown: 0 },
      };
      muscles.set(muscle, m);
    }
    for (let n = 0; n < working(item); n++) {
      const r = rirAt(item, n);
      m.byRir[
        r === null ? 'unknown' : r <= 1 ? 'near' : r <= 3 ? 'mid' : 'far'
      ]++;
    }
    return m.cells[day]!;
  };
  program.days.forEach((day, d) => {
    if (day.kind === 'rest') return;
    for (const item of day.items) {
      const n = working(item);
      const facts = library.get(item.ex);
      if (facts?.counts === false) continue;
      sets += n;
      if (!n || !facts) continue;
      const main = cellOf(facts.primary, d, item);
      main.direct += n;
      main.value += n;
      main.parts.push({ itemId: item.id, sets: n, weight: 1 });
      if (settings.indirect <= 0) continue;
      for (const helper of facts.secondary) {
        if (helper === facts.primary) continue;
        const cell = cellOf(helper, d, item);
        cell.indirect += n;
        cell.value += n * settings.indirect;
        cell.parts.push({
          itemId: item.id,
          sets: n,
          weight: settings.indirect,
        });
      }
    }
  });
  const rate = lossPerDay(settings);
  for (const m of muscles.values()) {
    m.cells.forEach((c, d) => {
      m.direct += c.direct;
      m.indirect += c.indirect;
      m.value += c.value;
      m.biggest = Math.max(m.biggest, c.value);
      if (c.value > 0) {
        m.days.push(d);
        m.gross += stimulusOf(c.value, settings.dataset);
      }
      if (c.direct > 0) m.directDays.push(d);
    });
    m.gaps = m.days.map((from, i) => {
      const to = m.days[(i + 1) % m.days.length]!;
      return { from, to, hours: ((to - from + cycle) % cycle || cycle) * 24 };
    });
    m.loss = openDays(m.days, settings.hours / 24, cycle) * rate * scale;
    m.gross *= scale;
    m.net = m.gross - m.loss;
    m.direct *= scale;
    m.indirect *= scale;
    m.value *= scale;
    m.timesAWeek = m.days.length * scale;
    m.directTimesAWeek = m.directDays.length * scale;
  }
  const on = Array.from({ length: cycle }, (_, k) => {
    const d = program.days[k];
    return d?.kind === 'session' && d.items.some((i) => working(i) > 0);
  });
  return {
    cycle,
    muscles,
    trainingDays: on.filter(Boolean).length,
    longestRun: cycle ? longestRun(on) : 0,
    sets,
  };
}

/** What the model keeps for a muscle through the cycle, for drawing: one point per `step` of a day, repeating. */
export function curveOf(
  week: MuscleWeek,
  settings: Settings,
  cycle: number,
  step = 0.125,
): { x: number; y: number }[] {
  const window = settings.hours / 24;
  const rate = lossPerDay(settings);
  const events = week.days.map((d) => ({
    d,
    s: stimulusOf(week.cells[d]!.value, settings.dataset),
  }));
  if (!events.length) return [];
  const points: { x: number; y: number }[] = [];
  for (let x = 0; x <= cycle + 1e-9; x += step) {
    /* The session that was last begun, going round the end of the cycle. */
    let since = Infinity,
      s = 0;
    for (const e of events) {
      const ago = (((x - e.d) % cycle) + cycle) % cycle;
      if (ago < since) {
        since = ago;
        s = e.s;
      }
    }
    /* Reached over the window, then lost day by day. */
    const y =
      since <= window
        ? s *
          Math.min(1, since / (window * 0.35)) *
          (1 - Math.max(0, since - window * 0.35) / (window * 0.65))
        : -(since - window) * rate;
    points.push({ x, y });
  }
  return points;
}

/* ================= time ================= */
/** Seconds as low / likely / high. Conventions and assumptions, not measurements: see the specification. */
export const TIME = {
  rep: [2, 3, 4] as Three,
  noReps: [8, 10, 12] as Three,
  noRest: [60, 90, 150] as Three,
  warmReps: [6, 8, 10] as Three,
  warmRest: [30, 60, 90] as Three,
  side: [5, 10, 20] as Three,
  within: [5, 15, 30] as Three,
  drop: [5, 10, 20] as Three,
  dropReps: [4, 6, 10] as Three,
  mini: [10, 20, 30] as Three,
  miniReps: [3, 4, 5] as Three,
  setup: {
    barbell: [60, 120, 240],
    smith_machine: [45, 90, 180],
    machine: [30, 60, 150],
    cable: [30, 60, 150],
    dumbbell: [30, 45, 120],
    kettlebell: [20, 45, 90],
    bodyweight: [10, 30, 75],
    resistance_band: [10, 30, 90],
    suspension_trainer: [20, 45, 90],
    other: [30, 60, 150],
  } as Record<string, Three>,
};

const at = (r: Range | null, i: 0 | 1 | 2, missing: Three) =>
  r ? [r.min, (r.min + r.max) / 2, r.max][i]! : missing[i];

function setSeconds(
  item: Item,
  reps: Range | null,
  last: boolean,
  facts: Facts | undefined,
  i: 0 | 1 | 2,
): number {
  const rep = item.tempo
    ? Math.max(
        1,
        item.tempo.reduce((a, b) => a + b, 0),
      )
    : TIME.rep[i];
  let t = item.seconds
    ? at(reps ?? item.seconds, i, TIME.noReps)
    : at(reps ?? item.reps, i, TIME.noReps) * rep;
  if (item.technique && last)
    t +=
      item.technique.kind === 'drop'
        ? item.technique.times * (TIME.drop[i] + TIME.dropReps[i] * rep)
        : item.technique.times * (TIME.mini[i] + TIME.miniReps[i] * rep);
  return (item.perSide ?? facts?.perSide) ? t * 2 + TIME.side[i] : t;
}

export type Clock = {
  /** When each exercise begins, in seconds. Exercises done together share it. */
  starts: Map<Id, Three>;
  total: Three;
  parts: { work: number; rest: number; between: number; warm: number };
  /** Numbers the coach has not given, so a usual one was taken. */
  assumed: { id: Id; what: 'reps' | 'rest' | 'sets' }[];
};

/** Neighbours with the same group are one block: rest comes after the round, never inside it as well. */
export function blocksOf(items: readonly Item[]): Item[][] {
  const out: Item[][] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (item.group && last && last[0]!.group === item.group) last.push(item);
    else out.push([item]);
  }
  return out;
}

export function clockOf(
  day: Day,
  library: Library,
  settings: Settings = SETTINGS,
): Clock {
  const starts = new Map<Id, Three>();
  const total: Three = [0, 0, 0];
  const parts = { work: 0, rest: 0, between: 0, warm: 0 };
  const assumed: Clock['assumed'] = [];
  const blocks = blocksOf(day.items);
  for (const i of [0, 1, 2] as const) {
    let t = day.items.some((x) => x.sets.length)
      ? settings.arrival * 60 * i
      : 0;
    let before = 0;
    const add = (seconds: number, to: keyof typeof parts) => {
      t += seconds;
      if (i === 1) parts[to] += seconds;
    };
    for (const block of blocks) {
      /* Walking and setting up happen while resting from the last exercise: the longer of the two counts, once. */
      const live = block.filter((x) => x.sets.length);
      if (live.length) {
        const setup = live.reduce(
          (n, x) =>
            n +
            (TIME.setup[library.get(x.ex)?.equip ?? 'other'] ??
              TIME.setup.other!)[i],
          0,
        );
        add(Math.max(before, setup), 'between');
      }
      for (const x of block) {
        const s = starts.get(x.id) ?? ([0, 0, 0] as Three);
        s[i] = t;
        starts.set(x.id, s);
      }
      if (!live.length) continue;
      const rows = live.map((x) => ({
        x,
        facts: library.get(x.ex),
        warm: x.sets.filter((s) => s.kind === 'warmup'),
        work: x.sets.filter((s) => s.kind === 'working'),
      }));
      for (const r of rows)
        for (let n = 0; n < r.warm.length; n++) {
          const rep = r.x.tempo
            ? Math.max(
                1,
                r.x.tempo.reduce((a, b) => a + b, 0),
              )
            : TIME.rep[i];
          const one = r.x.seconds ? r.x.seconds.min : TIME.warmReps[i] * rep;
          add(
            ((r.x.perSide ?? r.facts?.perSide) ? one * 2 + TIME.side[i] : one) +
              TIME.warmRest[i],
            'warm',
          );
        }
      const rounds = Math.max(...rows.map((r) => r.work.length));
      const rest = live.at(-1)!.rest ?? TIME.noRest[i];
      for (let n = 0; n < rounds; n++) {
        const now = rows.filter((r) => r.work[n]);
        for (const r of now)
          add(
            setSeconds(
              r.x,
              r.work[n]!.reps ?? null,
              n === r.work.length - 1,
              r.facts,
              i,
            ),
            'work',
          );
        add((now.length - 1) * TIME.within[i], 'between');
        if (n < rounds - 1) add(rest, 'rest');
      }
      before = rounds ? rest : 0;
    }
    total[i] = t;
  }
  for (const x of day.items) {
    if (!working(x)) assumed.push({ id: x.id, what: 'sets' });
    if (!x.reps && !x.seconds) assumed.push({ id: x.id, what: 'reps' });
    if (x.rest === null) assumed.push({ id: x.id, what: 'rest' });
  }
  return { starts, total, parts, assumed };
}

/** Where the client's own time ends among the exercises: at the quickest, likely and slowest pace. Null = it fits. */
export function limitIn(
  clock: Clock,
  minutes: number,
): { fits: 'yes' | 'likely' | 'unlikely' | 'no'; at: (number | null)[] } {
  const limit = minutes * 60;
  const [low, mid, high] = clock.total;
  return {
    fits:
      high <= limit
        ? 'yes'
        : mid <= limit
          ? 'likely'
          : low <= limit
            ? 'unlikely'
            : 'no',
    at: [low, mid, high].map((t, i) => {
      if (t <= limit) return null;
      const s = [...clock.starts.values()].map((x) => x[i as 0 | 1 | 2]);
      let row = s.findLastIndex((x) => x <= limit);
      if (row < 0) row = 0;
      const from = s[row]!,
        to = s.slice(row + 1).find((x) => x > from) ?? t;
      return (
        row + Math.min(1, Math.max(0, (limit - from) / Math.max(1, to - from)))
      );
    }),
  };
}
