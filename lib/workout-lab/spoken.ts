/*
 * What the stored plan (schema v1) has no field for is said in the exercise's note, one short line each, in words the
 * client can read. The lab reads its own lines back, so a tempo is a tempo again when the plan is opened. A line that
 * would contradict a real field stays what it is: a note.
 */
import {
  rirOf,
  warmups,
  type Item,
  type Range,
  type Technique,
  type Tempo,
} from './types';

const LRM = '\u200e';
const one = (r: Range) =>
  r.min === r.max ? String(r.min) : `${r.min}-${r.max}`;
/** After an Arabic word a range would be shown from its other end, so its digits are told to stay as they are. */
const digits = (text: string, ar: boolean) =>
  ar && text.includes('-') ? `${LRM}${text}` : text;

export type Known = {
  /** The names this exercise is done with, without rest between them. */
  mates: readonly string[];
  /** Each side on its own, whoever said so. */
  sides: boolean;
  /** Rest the stored plan cannot hold (it keeps quarter minutes). */
  rest: number | null;
};
export function linesOf(
  item: Item,
  { mates, sides, rest }: Known,
  ar: boolean,
): string[] {
  const rir = rirOf(item),
    w = warmups(item);
  const warm = item.sets.slice(0, w),
    work = item.sets.slice(w);
  const list = (of: Item['sets']) =>
    digits(
      of
        .map((s) => {
          const r = s.reps ?? item.seconds ?? item.reps;
          return r ? one(r) : '?';
        })
        .join(', '),
      ar,
    );
  return [
    mates.length
      ? `${ar ? 'من غير راحة مع' : 'Superset with'} ${mates.join(' + ')}`
      : '',
    sides
      ? ar
        ? 'كل جنب لوحده'
        : 'Each side on its own'
      : item.perSide === false
        ? ar
          ? 'الجنبين مع بعض'
          : 'Both sides together'
        : '',
    item.tempo
      ? `${ar ? 'تمبو' : 'Tempo'} ${digits(item.tempo.join('-'), ar)}`
      : '',
    item.technique
      ? `${ar ? 'آخر مجموعة' : 'Last set'}: ${item.technique.kind === 'drop' ? (ar ? 'دروب سيت' : 'drop set') : ar ? 'ريست بوز' : 'rest-pause'} x${item.technique.times}`
      : '',
    item.seconds
      ? `${digits(one(item.seconds), ar)} ${ar ? 'ثانية' : 'seconds'}`
      : '',
    Array.isArray(rir) ? `RIR ${rir.join(', ')}` : '',
    warm.some((s) => s.reps)
      ? `${ar ? 'أرقام الإحماء' : 'Warm-up sets'}: ${list(warm)}`
      : '',
    work.some((s) => s.reps)
      ? `${ar ? 'عدّات كل مجموعة' : 'Reps by set'}: ${list(work)}`
      : '',
    rest !== null
      ? `${ar ? 'راحة' : 'Rest'} ${rest} ${ar ? 'ثانية' : 'seconds'}`
      : '',
  ].filter(Boolean);
}

export type Heard = {
  note: string;
  mates?: string;
  sides?: boolean;
  tempo?: Tempo;
  technique?: Technique;
  seconds?: Range;
  rir?: number[];
  rest?: number;
  warm?: (Range | null)[];
  work?: (Range | null)[];
};
const range = (text: string): Range | null => {
  const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(text.trim());
  return m ? { min: Number(m[1]), max: Number(m[2] ?? m[1]) } : null;
};
const ranges = (text: string): (Range | null)[] | null => {
  const list = text.split(',').map((x) => x.trim());
  return list.length && list.every((x) => x === '?' || range(x))
    ? list.map((x) => (x === '?' ? null : range(x)))
    : null;
};

/** What the item's own fields already say: a line about the same thing is then only a note. */
export type Has = {
  reps: boolean;
  rir: boolean;
  rest: boolean;
  warm: number;
  work: number;
};
const READ: ((line: string, out: Heard, has: Has) => boolean)[] = [
  (l, o) => {
    const m = /^(?:Superset with|من غير راحة مع) (.+)$/.exec(l);
    if (!m || o.mates !== undefined) return false;
    o.mates = m[1]!;
    return true;
  },
  (l, o) => {
    const on = /^(?:Each side on its own|كل جنب لوحده)$/.test(l),
      off = /^(?:Both sides together|الجنبين مع بعض)$/.test(l);
    if ((!on && !off) || o.sides !== undefined) return false;
    o.sides = on;
    return true;
  },
  (l, o) => {
    const m = /^(?:Tempo|تمبو) (\d{1,2})-(\d{1,2})-(\d{1,2})-(\d{1,2})$/.exec(
      l,
    );
    if (!m || o.tempo) return false;
    o.tempo = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    return true;
  },
  (l, o) => {
    const m =
      /^(?:Last set|آخر مجموعة): (drop set|دروب سيت|rest-pause|ريست بوز) x(\d{1,2})$/.exec(
        l,
      );
    if (!m || o.technique) return false;
    o.technique = {
      kind: /^d|^د/.test(m[1]!) ? 'drop' : 'rest_pause',
      times: Number(m[2]),
    };
    return true;
  },
  (l, o, has) => {
    const m = /^(\d{1,3}(?:-\d{1,3})?) (?:seconds|ثانية)$/.exec(l),
      r = m && range(m[1]!);
    if (!r || has.reps || o.seconds) return false;
    o.seconds = r;
    return true;
  },
  (l, o, has) => {
    const m = /^RIR ([0-9](?:, [0-9])+)$/.exec(l);
    if (!m || has.rir || o.rir) return false;
    o.rir = m[1]!.split(', ').map(Number);
    return true;
  },
  (l, o, has) => {
    const m = /^(?:Warm-up sets|أرقام الإحماء): (.+)$/.exec(l),
      r = m && ranges(m[1]!);
    if (!r || o.warm || r.length !== has.warm) return false;
    o.warm = r;
    return true;
  },
  (l, o, has) => {
    const m = /^(?:Reps by set|عدّات كل مجموعة): (.+)$/.exec(l),
      r = m && ranges(m[1]!);
    if (!r || o.work || r.length !== has.work) return false;
    o.work = r;
    return true;
  },
  (l, o, has) => {
    const m = /^(?:Rest|راحة) (\d{1,3}) (?:seconds|ثانية)$/.exec(l);
    if (!m || has.rest || o.rest !== undefined) return false;
    o.rest = Number(m[1]);
    return true;
  },
];
/** Reads the lab's own lines off the end of a note. What a coach wrote above them is left word for word. */
export function hear(note: string, has: Has): Heard {
  const out: Heard = { note };
  const lines = note.split('\n');
  while (lines.length) {
    const line = lines.at(-1)!.replaceAll(LRM, '').trim();
    if (!line || !READ.some((read) => read(line, out, has))) break;
    lines.pop();
  }
  return { ...out, note: lines.join('\n') };
}
/** The language the plan already speaks in its own lines, so an English screen does not translate an Arabic plan. */
export const speaksArabic = (notes: readonly string[]): boolean | null => {
  const said = notes
    .flatMap((n) => n.split('\n'))
    .map((l) => l.replaceAll(LRM, '').trim())
    .filter(
      (l) =>
        READ.some((read) =>
          read(
            l,
            { note: '' },
            { reps: false, rir: false, rest: false, warm: -1, work: -1 },
          ),
        ) && !/^RIR /.test(l),
    );
  return said.length ? /[\u0600-\u06ff]/.test(said[0]!) : null;
};
