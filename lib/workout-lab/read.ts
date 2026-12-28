/*
 * Reads what a coach writes: "بنش مايل دمبل 3×8-12 راحة 90 @2", "Lat Pulldown 3x10 @2RIR 90s", or a whole pasted
 * program. Finds only the numbers; the words that are left are the exercise and go to the search. Never guesses an
 * exercise. Every piece it understood says where it stood in the text.
 */
import { fold } from './text';
import { cleanRange, cleanRest, cleanRir } from './ops';
import {
  REST_MAX,
  SECONDS_MAX,
  SETS_MAX,
  WARM_MAX,
  type Load,
  type Range,
  type Technique,
  type Tempo,
} from './types';

export type Piece = {
  kind:
    | 'sets'
    | 'warm'
    | 'reps'
    | 'seconds'
    | 'rest'
    | 'rir'
    | 'load'
    | 'tempo'
    | 'technique'
    | 'side';
  from: number;
  to: number;
};
export type Prescription = {
  sets?: number;
  warm?: number;
  reps?: Range;
  seconds?: Range;
  rest?: number;
  rir?: number | number[];
  load?: Load;
  tempo?: Tempo;
  technique?: Technique;
  perSide?: boolean;
};
export type Read = {
  rx: Prescription;
  pieces: Piece[];
  /** What is left: the exercise's name as typed. */ name: string;
  nameAt: [number, number] | null;
  /** Things worth telling the coach. */ notes: ReadNote[];
};
export type ReadNote =
  | 'rest_rounded'
  | 'rest_range'
  | 'rpe_converted'
  | 'rir_rounded'
  | 'too_many_sets';

const N = '(\\d{1,3})';
const RANGE = '(\\d{1,3})(?:\\s*(?:-|to|لحد|الي|لـ?)\\s*(\\d{1,3}))?';
const SETS = '(?:sets?|مجموعات|مجموعه|مجاميع|مجموعتين|جولات|جوله|سيتات|سيت|ست)';
const REPS = '(?:reps?|rep|عده|عدات|عدد|تكرار|تكرارات|مرات|مره)';
const SEC = '(?:seconds?|secs?|sec|s|ثانيه|ثواني|ثانية|ث|")';
const MIN = "(?:minutes?|mins?|min|m|دقايق|دقائق|دقيقه|د|')";
const REST = '(?:rest|راحه|الراحه|ريست|استراحه)';
const END = '(?![a-z0-9\\u0621-\\u064a])';
const START = '(?<![a-z0-9\\u0621-\\u064a])';

type Rule = {
  kind: Piece['kind'];
  re: RegExp;
  take: (
    m: RegExpExecArray,
    out: Prescription,
    notes: Set<ReadNote>,
  ) => boolean | void;
};

const range = (a: string, b?: string, max?: number): Range =>
  cleanRange({ min: Number(a), max: Number(b ?? a) }, max);
const setRest = (seconds: number, out: Prescription, notes: Set<ReadNote>) => {
  if (out.rest !== undefined) return false;
  const clean = cleanRest(seconds);
  if (seconds > REST_MAX) notes.add('rest_rounded');
  out.rest = clean;
};
const setSets = (n: number, out: Prescription, notes: Set<ReadNote>) => {
  if (out.sets !== undefined || n < 1) return false;
  if (n > SETS_MAX) notes.add('too_many_sets');
  out.sets = Math.min(n, SETS_MAX);
};
const TIME = `(?:(\\d{1,2}):(\\d{2})|(\\d{1,3})(?:\\s*-\\s*(\\d{1,3}))?\\s*(?:${SEC}|(${MIN}))${END}|(دقيقتين)|(دقيقه ونص|دقيقه و نص)|(نص دقيقه)|(دقيقه)${END})`;
function seconds(m: RegExpExecArray, at: number, notes: Set<ReadNote>): number {
  if (m[at]) return Number(m[at]) * 60 + Number(m[at + 1]);
  if (m[at + 2]) {
    const lo = Number(m[at + 2]),
      hi = Number(m[at + 3] ?? m[at + 2]);
    if (hi !== lo) notes.add('rest_range');
    return ((lo + hi) / 2) * (m[at + 4] ? 60 : 1);
  }
  return m[at + 5] ? 120 : m[at + 6] ? 90 : m[at + 7] ? 30 : 60;
}

const takeRir = (m: RegExpExecArray, o: Prescription, n: Set<ReadNote>) => {
  const a = Number(m[1]),
    b = m[2];
  if (b || !Number.isInteger(a)) n.add('rir_rounded');
  o.rir = cleanRir(b ? Math.min(a, Number(b)) : Math.floor(a));
};

/* Order matters: the most telling shapes first. A character is read once. */
const RULES: Rule[] = [
  {
    kind: 'tempo',
    re: new RegExp(
      `(?:tempo|تمبو|تيمبو)\\s*:?\\s*(\\d)\\s*[-/]?\\s*(\\d)\\s*[-/]?\\s*(\\d)\\s*[-/]?\\s*(\\d)?${END}`,
      'g',
    ),
    take: (m, o) => {
      o.tempo = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0)];
    },
  },
  {
    kind: 'warm',
    re: new RegExp(
      `\\+?\\s*${N}\\s*${SETS}?\\s*(?:warm[ -]?ups?|wu|تسخين|احماء)(?:\\s*${SETS})?${END}|(?:warm[ -]?ups?|تسخين|احماء)\\s*:?\\s*${N}${END}`,
      'g',
    ),
    take: (m, o) => {
      o.warm = Math.min(Number(m[1] ?? m[2]), WARM_MAX);
    },
  },
  {
    kind: 'rest',
    re: new RegExp(
      `${START}${REST}\\s*:?\\s*(?:${TIME}|(\\d{2,3})${END})`,
      'g',
    ),
    take: (m, o, n) => setRest(m[10] ? Number(m[10]) : seconds(m, 1, n), o, n),
  },
  {
    kind: 'rest',
    re: new RegExp(`${TIME}\\s*${REST}${END}`, 'g'),
    take: (m, o, n) => setRest(seconds(m, 1, n), o, n),
  },
  /* One for each set: RIR 2-1-0, 2,1,0 rir, @2/1/0. Two of them only when they go down or a comma says so, because 1-2 is a range. */
  {
    kind: 'rir',
    re: new RegExp(
      `(?:${START}rir\\s*:?|@)\\s*([0-5](?:\\s*[-,/]\\s*[0-5])+)(?:\\s*rir)?${END}|${START}([0-5](?:\\s*[-,/]\\s*[0-5])+)\\s*rir${END}`,
      'g',
    ),
    take: (m, o) => {
      const text = m[1] ?? m[2]!;
      const list = text.split(/[-,/]/).map(Number);
      if (list.length === 2 && !/[,/]/.test(text) && list[0]! < list[1]!)
        return false;
      o.rir = list;
    },
  },
  {
    kind: 'rir',
    re: new RegExp(
      `${START}rir\\s*:?\\s*(\\d(?:\\.5)?)(?:\\s*-\\s*(\\d))?${END}`,
      'g',
    ),
    take: takeRir,
  },
  {
    kind: 'rir',
    re: new RegExp(
      `(?<![0-9.:x*-])@?\\s*(?<![0-9])(\\d(?:\\.5)?)(?:\\s*-\\s*(\\d))?\\s*rir${END}`,
      'g',
    ),
    take: (m, o, n) => (o.rir === undefined ? takeRir(m, o, n) : false),
  },
  {
    kind: 'rir',
    re: new RegExp(
      `(?:${START}rpe\\s*:?|@\\s*rpe)\\s*(\\d{1,2}(?:\\.5)?)${END}|(\\d{1,2}(?:\\.5)?)\\s*rpe${END}`,
      'g',
    ),
    take: (m, o, n) => {
      const v = Number(m[1] ?? m[2]);
      if (v < 5 || v > 10) return false;
      n.add('rpe_converted');
      o.rir = cleanRir(Math.floor(10 - v));
    },
  },
  {
    kind: 'load',
    re: new RegExp(
      `${START}@?\\s*(\\d{1,3}(?:\\.\\d{1,2})?)\\s*(kg|kgs|lb|lbs|كجم|كيلو|كج|باوند|رطل)${END}`,
      'g',
    ),
    take: (m, o) => {
      if (Number(m[1]) <= 0) return false;
      o.load = {
        mode: 'added_weight',
        value: String(Number(m[1])),
        unit: /lb|باوند|رطل/.test(m[2]!) ? 'lb' : 'kg',
      };
    },
  },
  {
    kind: 'technique',
    re: new RegExp(
      `${START}(?:drop\\s*-?sets?|drop|دروب\\s*سيت|دروب)(?:\\s*x?\\s*(\\d))?${END}`,
      'g',
    ),
    take: (m, o) => {
      o.technique = { kind: 'drop', times: Math.max(1, Number(m[1] ?? 1)) };
    },
  },
  {
    kind: 'technique',
    re: new RegExp(
      `(?:rest[ -]?pause|ريست\\s*بوز|myo\\s*-?reps?)(?:\\s*x?\\s*(\\d))?${END}`,
      'g',
    ),
    take: (m, o) => {
      o.technique = {
        kind: 'rest_pause',
        times: Math.max(1, Number(m[1] ?? 2)),
      };
    },
  },
  /* 3x8-12, 3 x 30s, 3*10, 3 sets of 10, 3 مجاميع 8-12, 3 مجموعات × 10 عدات */
  {
    kind: 'sets',
    re: new RegExp(
      `${START}${N}\\s*(?:${SETS}\\s*(?:x|\\*|of|في|من|على|,)?|x|\\*|في)\\s*(?:x|\\*)?\\s*${RANGE}\\s*(?:(${SEC})${END}|${REPS}${END}|${END})(?!\\s*:)`,
      'g',
    ),
    take: (m, o, n) => {
      if (setSets(Number(m[1]), o, n) === false) return false;
      if (m[4]) o.seconds = range(m[2]!, m[3], SECONDS_MAX);
      else o.reps = range(m[2]!, m[3]);
    },
  },
  {
    kind: 'sets',
    re: new RegExp(
      `${START}(مجموعتين|سيتين)\\s*(?:x|\\*|في)?\\s*(?:${RANGE}\\s*${REPS}?${END})?`,
      'g',
    ),
    take: (m, o, n) => {
      setSets(2, o, n);
      if (m[2]) o.reps = range(m[2], m[3]);
    },
  },
  {
    kind: 'sets',
    re: new RegExp(`${START}${N}\\s*${SETS}${END}`, 'g'),
    take: (m, o, n) => setSets(Number(m[1]), o, n),
  },
  {
    kind: 'reps',
    re: new RegExp(`${START}(?:x\\s*)?${RANGE}\\s*${REPS}${END}`, 'g'),
    take: (m, o) => {
      if (o.reps || o.seconds) return false;
      o.reps = range(m[1]!, m[2]);
    },
  },
  {
    kind: 'rest',
    re: new RegExp(`${START}${TIME}`, 'g'),
    take: (m, o, n) => setRest(seconds(m, 1, n), o, n),
  },
  {
    kind: 'rir',
    re: new RegExp(
      `${START}(?:to failure|failure|للفشل|لحد الفشل|فشل عضلي)${END}`,
      'g',
    ),
    take: (_m, o) => {
      o.rir ??= 0;
    },
  },
  {
    kind: 'rir',
    re: /@\s*([0-5])(?![0-9.])/g,
    take: (m, o) => {
      if (o.rir !== undefined) return false;
      o.rir = Number(m[1]);
    },
  },
  {
    kind: 'side',
    re: new RegExp(
      `(?:${START}(?:each side|per side|each arm|each leg|per arm|per leg|e/s|unilateral|لكل جنب|لكل ناحيه|كل جنب|كل رجل|كل ايد|لكل رجل|لكل دراع)|/\\s*(?:side|arm|leg|جنب|رجل|ايد|دراع))${END}`,
      'g',
    ),
    take: (_m, o) => {
      o.perSide = true;
    },
  },
  {
    kind: 'reps',
    re: new RegExp(`${START}(\\d{1,2})\\s*-\\s*(\\d{1,2})${END}`, 'g'),
    take: (m, o) => {
      if (o.reps || o.seconds) return false;
      o.reps = range(m[1]!, m[2]);
    },
  },
];

const FILLER = new Set(['of', 'x', 'و', 'مع', 'في', 'then', '-', 'with', '@']);

export function readLine(input: string): Read {
  const { text, at } = fold(input);
  const used = new Uint8Array(text.length);
  const rx: Prescription = {};
  const pieces: Piece[] = [];
  const notes = new Set<ReadNote>();
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
      if (!m[0]) {
        rule.re.lastIndex++;
        continue;
      }
      let from = m.index,
        to = m.index + m[0].length;
      while (from < to && /\s/.test(text[from]!)) from++;
      while (to > from && /\s/.test(text[to - 1]!)) to--;
      if (used.subarray(from, to).some(Boolean)) continue;
      if (rule.take(m, rx, notes) === false) continue;
      used.fill(1, from, to);
      pieces.push({ kind: rule.kind, from: at[from]!, to: at[to - 1]! + 1 });
    }
  }
  /* The name is the longest run of words nobody claimed. */
  const runs: { from: number; to: number }[] = [];
  for (let i = 0; i < text.length; i++) {
    if (used[i]) continue;
    const from = i;
    while (i < text.length && !used[i]) i++;
    runs.push({ from, to: i });
  }
  let best: { from: number; to: number } | null = null;
  for (const run of runs) {
    let { from, to } = run;
    while (from < to && !/[a-z0-9\u0621-\u064a(]/.test(text[from]!)) from++;
    while (to > from && !/[a-z0-9\u0621-\u064a)]/.test(text[to - 1]!)) to--;
    const said = text.slice(from, to);
    if (!/[a-z\u0621-\u064a]{2}/.test(said) || FILLER.has(said)) continue;
    if (!best || to - from > best.to - best.from) best = { from, to };
  }
  const nameAt: [number, number] | null = best
    ? [at[best.from]!, at[best.to - 1]! + 1]
    : null;
  return {
    rx,
    pieces: pieces.sort((a, b) => a.from - b.from),
    name: nameAt ? input.slice(...nameAt) : '',
    nameAt,
    notes: [...notes],
  };
}
export const hasNumbers = (rx: Prescription) => Object.keys(rx).length > 0;

/* ---- a whole pasted program ---- */
export type PastedLine = {
  text: string;
  read: Read;
  /** Shares the next line's group letter: A1, A2. */ group?: string;
};
export type PastedDay = { title: string; rest: boolean; lines: PastedLine[] };

const BULLET =
  /^\s*(?:[-*•▪◦·‣➤>✅☑️]+|\(?\d{1,2}[.)-]|\d{1,2}\s*[-–.]\s+)\s*/u;
const GROUP = /^\s*([A-Za-z])([1-9])\s*[).:\-]?\s+/;
const DAY_WORD =
  /^(?:day|week|اليوم|يوم|الاسبوع|session|workout|تمرينه|السبت|الاحد|الاتنين|الاثنين|التلات|الثلاثاء|الاربع|الاربعاء|الخميس|الجمعه|saturday|sunday|monday|tuesday|wednesday|thursday|friday|sat|sun|mon|tue|wed|thu|fri)(?![a-z\u0621-\u064a])/;
const DAY_NAME =
  /^(?:push|pull|legs?|upper|lower|full\s*body|arms?|دفع|سحب|رجل|علوي|سفلي|فول بودي|chest and|back and|chest & |back & )(?![a-z\u0621-\u064a])/;
const REST_DAY = /(?:^|[\s:-])(?:rest(?: day)?|off|راحه|يوم راحه|اجازه)\s*$/;
/** WhatsApp puts "[12/05, 9:41 PM] Coach: " before a message. */
const CHAT =
  /^\s*\[?\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]m|ص|م)?\]?\s*(?:-\s*)?[^:]{1,40}:\s*/i;

/** Does this line open a day? A line with sets or reps never does. */
function dayTitle(line: string, read: Read): string | null {
  const folded = fold(line).text.trim();
  if (read.rx.sets !== undefined || read.rx.reps || read.rx.rest !== undefined)
    return null;
  const titled =
    /[:：]\s*$/.test(line) ||
    DAY_WORD.test(folded) ||
    (DAY_NAME.test(folded) && folded.split(/\s+/).length <= 5);
  return titled
    ? line
        .replace(/[*_~]/g, '')
        .replace(/\s*[:：]\s*$/, '')
        .trim()
    : null;
}

export function readProgram(input: string): PastedDay[] {
  const days: PastedDay[] = [];
  let day: PastedDay | null = null;
  const open = (title: string, rest = false) => {
    day = { title, rest, lines: [] };
    days.push(day);
    return day;
  };
  for (const raw of input.replace(/\r/g, '').split('\n')) {
    const clean = raw
      .replace(CHAT, '')
      .replace(/[*_~]{1,2}(?=\S)|(?<=\S)[*_~]{1,2}(?=\s|$)/g, '')
      .trim();
    if (!clean) continue;
    const grouped = GROUP.exec(clean);
    const line = grouped
      ? clean.slice(grouped[0].length)
      : clean.replace(BULLET, '');
    if (!line) continue;
    const read = readLine(line);
    const title = grouped ? null : dayTitle(line, read);
    if (title !== null) {
      open(title, REST_DAY.test(fold(title).text));
      continue;
    }
    if (!read.name) {
      /* "Rest 90 seconds" on its own line speaks for the lines above that said nothing. */
      const above: PastedLine[] = (day as PastedDay | null)?.lines ?? [];
      const { rest, rir } = read.rx;
      for (const l of above) {
        if (rest !== undefined) l.read.rx.rest ??= rest;
        if (rir !== undefined) l.read.rx.rir ??= rir;
      }
      const last = above.at(-1);
      if (last && read.rx.sets !== undefined && last.read.rx.sets === undefined)
        Object.assign(last.read.rx, read.rx);
      continue;
    }
    const into: PastedDay = day ?? open('');
    into.lines.push({
      text: line,
      read,
      ...(grouped ? { group: grouped[1]!.toUpperCase() } : {}),
    });
  }
  return days;
}
export const looksLikeProgram = (input: string) =>
  input
    .trim()
    .split(/\n/)
    .filter((l) => l.trim()).length > 1;
