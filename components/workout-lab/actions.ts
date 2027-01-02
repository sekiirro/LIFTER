/* What the coach can do, once. Rows, menus, the selection bar and the keyboard all call these. */
import { flushSync } from 'react-dom';
import {
  addAlternative,
  addDay,
  blankDay,
  copyDay,
  duplicateItems,
  find,
  groupItems,
  moveDay,
  moveItems,
  newId,
  removeDay,
  removeItems,
  replaceExercise,
  setDayKind,
  setTimed,
  setField,
  setNote,
  setTechnique,
  setTempo,
  stepItems,
  ungroup,
  withSets,
  patchDay,
} from '../../lib/workout-lab/ops';
import type { Prescription } from '../../lib/workout-lab/read';
import {
  hide,
  like,
  PRESETS,
  presetOf,
  swappedAway,
  type Preset,
  type Usual,
} from '../../lib/workout-lab/taste';
import type {
  Day,
  Id,
  Item,
  Program,
  Range,
} from '../../lib/workout-lab/types';
import type { Exercise } from './data/library';
import { byKey, capture } from './motion';
import { exercise, type Lab } from './store';
import { exercises, rangeText, rirText } from './words';
import { rirOf, working, warmups } from '../../lib/workout-lab/types';

/** A new entry: what was typed, then what the library knows, then empty. Sets are never made up. */
export function entryFor(e: Exercise, rx: Prescription = {}): Item {
  const timed = Boolean(rx.seconds) || (Boolean(e.timed) && !rx.reps);
  let item: Item = {
    id: newId(),
    ex: e.id,
    reps: timed ? null : (rx.reps ?? e.reps),
    seconds: timed ? (rx.seconds ?? e.seconds) : null,
    rir: rx.rir ?? e.rir,
    rest: rx.rest ?? e.rest,
    note: '',
    alts: [],
    sets: [],
    ...(rx.tempo ? { tempo: rx.tempo } : {}),
    ...(rx.technique ? { technique: rx.technique } : {}),
    ...(rx.perSide && !e.perSide ? { perSide: true } : {}),
  };
  if (rx.sets) item = withSets(item, rx.sets, 'working');
  if (rx.warm) item = withSets(item, rx.warm, 'warmup');
  if (rx.load)
    item = {
      ...item,
      sets: item.sets.map((s) =>
        s.kind === 'working' ? { ...s, load: rx.load! } : s,
      ),
    };
  return item;
}

export const pick = (lab: Lab, id: Id, how: 'one' | 'toggle' | 'range') => {
  const { picked } = lab.get();
  const day = find(lab.get().program, id)?.day;
  if (how === 'range' && day && picked.size) {
    const at = day.items.findIndex((i) => i.id === id);
    const near = day.items
      .map((i, n) => (picked.has(i.id) ? n : -1))
      .filter((n) => n >= 0);
    if (near.length) {
      const from = near.reduce((a, b) =>
        Math.abs(b - at) < Math.abs(a - at) ? b : a,
      );
      return lab.set({
        picked: new Set([
          ...picked,
          ...day.items
            .slice(Math.min(from, at), Math.max(from, at) + 1)
            .map((i) => i.id),
        ]),
      });
    }
  }
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  lab.set({ picked: next });
};
export const dropPicks = (lab: Lab) => {
  if (lab.get().picked.size) lab.set({ picked: new Set() });
};
export const about = (lab: Lab, id?: Id): ReadonlySet<Id> => {
  const { picked, cursor } = lab.get();
  if (id) return picked.has(id) ? picked : new Set([id]);
  return picked.size ? picked : new Set(cursor ? [cursor.itemId] : []);
};
const said = (lab: Lab, ids: ReadonlySet<Id>) =>
  ids.size === 1
    ? lab.nameOf(lab.item([...ids][0]!)?.item.ex ?? '')
    : exercises(ids.size, lab.get().locale);

export function remove(lab: Lab, ids: ReadonlySet<Id>) {
  if (!ids.size) return;
  const text = said(lab, ids);
  capture();
  lab.edit((p) => removeItems(p, ids), {
    label: 'remove',
    say: lab.t(`اتشال: ${text}`, `Removed ${text}`),
    cursor: null,
  });
}
export function duplicate(lab: Lab, ids: ReadonlySet<Id>) {
  if (!ids.size) return;
  capture();
  const made = duplicateItems(lab.get().program, ids);
  lab.edit(() => made.program, { label: 'duplicate' });
  if (ids.size > 1) lab.set({ picked: new Set(made.ids) });
}
export function moveTo(
  lab: Lab,
  ids: ReadonlySet<Id>,
  day: Day,
  at?: number,
  quiet = false,
) {
  if (day.kind === 'rest') {
    lab.say(
      lab.t(
        'ده يوم راحة. خليه يوم تمرين الأول',
        'That is a rest day. Make it a training day first',
      ),
    );
    return false;
  }
  capture();
  return lab.edit((p) => moveItems(p, ids, day.id, at), {
    label: 'move',
    ...(quiet
      ? {}
      : {
          say: lab.t(
            `${said(lab, ids)} راح ${dayName(lab, day)}`,
            `${said(lab, ids)} moved to ${dayName(lab, day)}`,
          ),
        }),
  });
}
export const step = (lab: Lab, ids: ReadonlySet<Id>, by: -1 | 1) => {
  capture();
  lab.edit((p) => stepItems(p, ids, by), {
    label: 'order',
    key: `step:${[...ids].join()}`,
  });
};
export function together(lab: Lab, ids: ReadonlySet<Id>) {
  const first = lab.item([...ids][0] ?? '');
  if (!first) return;
  let all = ids;
  if (ids.size === 1) {
    const next =
      first.day.items[first.index + 1] ?? first.day.items[first.index - 1];
    if (!next) return;
    all = new Set([first.item.id, next.id]);
  }
  const grouped = first.day.items.filter((i) => all.has(i.id));
  capture();
  const on =
    grouped.length > 1 &&
    grouped.every((i) => i.group && i.group === grouped[0]!.group);
  lab.edit((p) => (on ? ungroup(p, all) : groupItems(p, all)), {
    label: 'superset',
  });
}
/** Only a stretch or a hold is counted in seconds by nature. Anything else keeps the numbers, and their unit, it had. */
export function swapIn(p: Program, ids: ReadonlySet<Id>, e: Exercise): Program {
  let out = p;
  for (const id of ids) {
    const was = find(out, id)?.item;
    if (was)
      out = replaceExercise(
        out,
        new Set([id]),
        e.id,
        !e.counts
          ? { seconds: e.seconds }
          : was.seconds && !exercise(was.ex).counts
            ? { reps: e.reps }
            : undefined,
      );
  }
  return out;
}
/** A number as it was typed, with the unit when one was said. */
export function giveReps(
  p: Program,
  ids: ReadonlySet<Id>,
  value: Range | null,
  unit?: 'reps' | 'seconds',
): Program {
  if (!unit || !value) return setField(p, ids, 'reps', value);
  /* A cell with no number yet has no unit to change, so it gets the number first. */
  return setField(
    setTimed(setField(p, ids, 'reps', value), ids, unit === 'seconds'),
    ids,
    'reps',
    value,
  );
}
export function replaceWith(lab: Lab, id: Id, ex: Id) {
  const e = exercise(ex),
    was = lab.item(id)?.item.ex;
  /* Counted, never acted on: after a few times the lab asks. */
  if (was && was !== ex)
    lab.mine({ taste: swappedAway(lab.get().mine.taste, was) });
  capture();
  lab.edit((p) => swapIn(p, about(lab, id), e), {
    label: 'replace',
    say: lab.t(
      `بقى ${e.ar}، والأرقام زي ما هي`,
      `Now ${e.en}. The numbers stayed`,
    ),
  });
  lab.set({ replacing: null });
}
export const alternative = (lab: Lab, id: Id, ex: Id) =>
  lab.edit((p) => addAlternative(p, id, ex), { label: 'alternative' });
export const note = (lab: Lab, id: Id, text: string) =>
  lab.edit((p) => setNote(p, id, text.trim()), { label: 'note' });

/* ---- the coach's own numbers ---- */
export const presets = (lab: Lab): Preset[] =>
  lab.get().mine.presets ?? PRESETS[lab.get().locale];
/** A stretch keeps its seconds; everything else takes the numbers as they are. */
export function withPreset(
  p: Program,
  ids: ReadonlySet<Id>,
  n: Pick<
    Preset,
    'sets' | 'reps' | 'seconds' | 'rir' | 'rest' | 'tempo' | 'technique'
  > & { warm?: number },
): Program {
  const lifts = new Set(
    [...ids].filter((id) => exercise(find(p, id)?.item.ex ?? '').counts),
  );
  let out = p;
  if (n.sets) out = setField(out, ids, 'sets', n.sets);
  if (n.warm) out = setField(out, ids, 'warm', n.warm);
  if (n.seconds) out = giveReps(out, ids, n.seconds, 'seconds');
  else if (n.reps && lifts.size) out = giveReps(out, lifts, n.reps, 'reps');
  if (n.rir !== null) out = setField(out, ids, 'rir', n.rir);
  if (n.rest !== null) out = setField(out, ids, 'rest', n.rest);
  if (n.tempo) out = setTempo(out, ids, n.tempo);
  if (n.technique) out = setTechnique(out, ids, n.technique);
  return out;
}
export function givePreset(lab: Lab, ids: ReadonlySet<Id>, n: Preset) {
  lab.edit((p) => withPreset(p, ids, n), {
    label: 'preset',
    ...(ids.size > 1
      ? {
          say: lab.t(
            `${n.name} لـ ${exercises(ids.size, 'ar')}`,
            `${n.name} for ${exercises(ids.size, 'en')}`,
          ),
        }
      : {}),
  });
}
export const usualRx = (
  u: Pick<
    Preset,
    'sets' | 'reps' | 'seconds' | 'rir' | 'rest' | 'tempo' | 'technique'
  > & { warm?: number },
): Prescription => ({
  ...(u.sets ? { sets: u.sets } : {}),
  ...(u.warm ? { warm: u.warm } : {}),
  ...(u.seconds ? { seconds: u.seconds } : u.reps ? { reps: u.reps } : {}),
  ...(u.rir !== null ? { rir: u.rir } : {}),
  ...(u.rest !== null ? { rest: u.rest } : {}),
  ...(u.tempo ? { tempo: u.tempo } : {}),
  ...(u.technique ? { technique: u.technique } : {}),
});
export const giveUsual = (lab: Lab, id: Id, u: Usual) =>
  lab.edit((p) => withPreset(p, new Set([id]), u), { label: 'usual' });
/** Seen often enough to be called a habit. */
export const HABIT = 3;
export const habitOf = (lab: Lab, ex: Id): Usual | null => {
  const u = lab.usual(ex);
  return u && u.times >= HABIT ? u : null;
};
export function keepPreset(lab: Lab, item: Item) {
  const n = presetOf(item, newId(), '');
  lab.mine({ presets: [...presets(lab), n] });
  lab.set({ window: 'sets' });
}
/* ---- what the coach thinks of an exercise ---- */
export const say = (lab: Lab, ex: Id, what: 'like' | 'hide', on: boolean) =>
  lab.mine({
    taste: (what === 'like' ? like : hide)(lab.get().mine.taste, ex, on),
  });
export function notFor(lab: Lab, ex: Id, on: boolean) {
  const { mine, client } = lab.get(),
    have = (mine.notFor[client.id] ?? []).filter((x) => x !== ex);
  lab.mine({
    notFor: { ...mine.notFor, [client.id]: on ? [...have, ex] : have },
  });
}

/* ---- days ---- */
export const dayName = (lab: Lab, day: Day): string => {
  const n = lab.get().program.days.findIndex((d) => d.id === day.id) + 1;
  return (
    day.title ||
    (day.kind === 'rest'
      ? lab.t('راحة', 'Rest')
      : lab.t(`يوم ${n}`, `Day ${n}`))
  );
};
export function openDay(lab: Lab, id: Id, key = false) {
  const seek = { id, at: Date.now() };
  if (lab.get().dayId === id) return void lab.set({ seek });
  if (key) byKey();
  else capture();
  lab.set({
    dayId: id,
    seek,
    picked: new Set(),
    cursor: null,
    opened: null,
    replacing: null,
    noting: null,
    preview: null,
    last: null,
  });
}
export function newDay(lab: Lab, kind: Day['kind'], after?: Id) {
  const day = blankDay(kind);
  const days = lab.get().program.days;
  const add = () =>
    lab.edit(
      (p) =>
        addDay(
          p,
          day,
          after ? days.findIndex((d) => d.id === after) + 1 : p.days.length,
        ),
      { label: 'day', ...(kind === 'session' ? { dayId: day.id } : {}) },
    );
  capture();
  if (kind === 'rest') return void add();
  /* At once: the next letters are an exercise's name, not shortcuts, and a phone opens its keyboard only for a focus given
     inside the tap itself. */
  flushSync(() => {
    add();
    lab.set({ ask: { text: '', at: Date.now() } });
  });
}
export function doubleDay(lab: Lab, day: Day) {
  const copy = copyDay(day);
  capture();
  lab.edit(
    (p) => addDay(p, copy, p.days.findIndex((d) => d.id === day.id) + 1),
    {
      label: 'copy-day',
      dayId: copy.id,
      say: lab.t(`نسخة من ${dayName(lab, day)}`, `Copied ${dayName(lab, day)}`),
    },
  );
}
export function dropDay(lab: Lab, day: Day) {
  const name = dayName(lab, day);
  capture();
  lab.edit((p) => removeDay(p, day.id), {
    label: 'remove-day',
    say: lab.t(`اتشال ${name}`, `Removed ${name}`),
  });
}
export const shiftDay = (lab: Lab, id: Id, to: number) => {
  capture();
  lab.edit((p) => moveDay(p, id, to), { label: 'day-order', key: `day:${id}` });
};
export function turnDay(lab: Lab, day: Day) {
  const n = day.items.length;
  capture();
  lab.edit(
    (p) => setDayKind(p, day.id, day.kind === 'rest' ? 'session' : 'rest'),
    {
      label: 'day-kind',
      dayId: day.id,
      ...(n
        ? {
            say: lab.t(
              `بقى يوم راحة، و${exercises(n, 'ar')} اتشالت`,
              `Now a rest day. ${exercises(n, 'en')} removed`,
            ),
          }
        : {}),
    },
  );
}
export const nameDay = (lab: Lab, id: Id, title: string) =>
  lab.edit((p) => patchDay(p, id, { title: title.trim() }), {
    label: 'day-name',
  });

/* ---- a day as text: the same words the writing line reads ---- */
export const lineText = (lab: Lab, item: Item): string =>
  `${lab.nameOf(item.ex)} ${numbersLine(lab, item)}`.trim();
export function numbersLine(lab: Lab, item: Item): string {
  const ar = lab.get().locale === 'ar';
  const n = working(item),
    w = warmups(item);
  const range = item.seconds ?? item.reps,
    said = rangeText(range).replace('–', '-');
  const loads = new Set(
    item.sets
      .filter((s) => s.kind === 'working')
      .map((s) =>
        s.load.mode === 'added_weight' ? `${s.load.value}${s.load.unit}` : '',
      ),
  );
  /* A Latin x, and a mark before a lone range: an Arabic chat would turn 3×12 and 8-12 round. */
  return [
    n && range
      ? `${n}x${said}${item.seconds ? (ar ? ' ثانية' : 's') : ''}`
      : n
        ? ar
          ? `${n} مجموعات`
          : `${n} sets`
        : range
          ? `\u200e${said} ${item.seconds ? (ar ? 'ثانية' : 'sec') : ar ? 'عدة' : 'reps'}`
          : '',
    item.rest !== null
      ? `${ar ? 'راحة' : 'rest'} ${item.rest > 60 && item.rest % 60 === 0 ? `${item.rest / 60}:00` : item.rest < 10 ? `${item.rest}${ar ? ' ث' : 's'}` : item.rest}`
      : '',
    item.rir !== null ? `RIR ${rirText(rirOf(item), ',')}` : '',
    w ? `+${w} ${ar ? 'تسخين' : 'warm-up'}` : '',
    loads.size === 1 ? [...loads][0] : '',
    item.perSide ? (ar ? 'لكل جنب' : 'each side') : '',
    item.tempo ? `tempo ${item.tempo.join('-')}` : '',
    item.technique
      ? item.technique.kind === 'drop'
        ? `drop set x${item.technique.times}`
        : `rest pause x${item.technique.times}`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
export function dayText(lab: Lab, day: Day) {
  const letters = new Map<Id, string>(),
    nth = new Map<Id, number>();
  const lead = (i: Item) => {
    if (!i.group) return '-';
    if (!letters.has(i.group))
      letters.set(i.group, String.fromCharCode(65 + (letters.size % 26)));
    nth.set(i.group, (nth.get(i.group) ?? 0) + 1);
    return `${letters.get(i.group)}${nth.get(i.group)}.`;
  };
  return [
    `${dayName(lab, day)}:`,
    ...day.items.map((i) => `${lead(i)} ${lineText(lab, i)}`),
  ].join('\n');
}
/** What was typed is not something this place can hold. The number that was there stands, and it is said. */
export const misread = (lab: Lab, typed: string) =>
  lab.say(
    lab.t(
      `مفهمتش «${typed.trim().slice(0, 20)}»، فالرقم زي ما كان`,
      `“${typed.trim().slice(0, 20)}” was not understood. The number stays as it was`,
    ),
  );
export async function copyDayText(lab: Lab, day: Day) {
  const notes = day.items.some((i) => i.note);
  try {
    await navigator.clipboard.writeText(dayText(lab, day));
    lab.say(
      notes
        ? lab.t(
            'اتنسخ من غير الملاحظات. الصقه في واتساب أو في أي يوم هنا',
            'Copied, without the notes. Paste it in WhatsApp or into any day here',
          )
        : lab.t(
            'اتنسخ. الصقه في واتساب أو في أي يوم هنا',
            'Copied. Paste it in WhatsApp or into any day here',
          ),
    );
  } catch {
    lab.say(lab.t('المتصفح منع النسخ', 'The browser blocked copying'));
  }
}
