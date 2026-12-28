/** One plan, in the order a reader meets it. Shared by the three books, so no design can know more or say less than another. */
import type { ReactNode } from 'react';
import type {
  BookArtwork,
  DocumentBrandInfo,
  DocumentLocale,
  LocalizedText,
  MacroTargets,
  NutritionBookData,
  NutritionDayTypeData,
  WorkoutBookData,
  WorkoutDayData,
  WorkoutExerciseData,
} from '../../../lib/documents/types';
import { wordsFor, type Words } from './words';

export type BookInput = {
  data: NutritionBookData | WorkoutBookData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover: boolean;
  /** Ink on white, for a dark book that goes through a printer. */
  onPaper?: boolean;
  /** The pages of the workspace's own design. */
  artwork?: BookArtwork | null;
};
export type Meal = NutritionDayTypeData['meals'][number];
export type Food = Meal['items'][number];
export type Session = WorkoutDayData;
export type Move = WorkoutExerciseData;

export type Chapter =
  | {
      kind: 'food';
      id: string;
      n: number;
      days: number[];
      /** "Days 1, 2 and 4". */
      when: string;
      name: string;
      day: NutritionDayTypeData;
    }
  | {
      kind: 'work';
      id: string;
      n: number;
      days: number[];
      when: string;
      name: string;
      day: WorkoutDayData;
    };
/** One line of the week: a training day, a day of eating, or a rest day. */
export type WeekLine = {
  day: number;
  name: string;
  /** null for a rest day with nothing to read. */
  place: string | null;
  chapter: Chapter | null;
  note: string | null;
};

export const arabic = (text: string) => /[\u0600-\u06ff]/.test(text);
const RUN =
  /(^|[^A-Za-z0-9/._=&?%-])(\d+(?:[.,]\d+)*(?:\s?[-–:/×xX*]\s?\d+(?:[.,]\d+)*)+)(?![A-Za-z0-9/_=&?%-])/g;
/** After an Arabic word a browser turns "8-12" and "3-1-1-0" round, and the reader gets another number. In here they stay as written. */
export const apart = (text: string) =>
  arabic(text) && !text.includes('\u2066')
    ? text.replace(RUN, '$1\u2066$2\u2069')
    : text;
export const say = (t: LocalizedText | null | undefined, l: DocumentLocale) =>
  apart((t ? t[l] || t.en || t.ar : '').trim());
/** Grams are written one way through the whole book, whichever short form the plan was saved with. */
export const unitOf = (u: LocalizedText, l: DocumentLocale) =>
  u.en === 'g' ? wordsFor(l).g : u.en === 'ml' ? wordsFor(l).ml : say(u, l);
const CAIRO = {
  timeZone: 'Africa/Cairo',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
} as const;
/** A date as people say it, in the reader's language and always in 0-9. Anything that is not a date stays as it is. */
export function dateOf(
  raw: string | null | undefined,
  l: DocumentLocale,
): string | null {
  const t = clean(raw);
  if (!t) return null;
  const at = /^\d{4}-\d{2}-\d{2}$/.test(t)
    ? Date.parse(`${t}T12:00:00Z`)
    : /^\d{4}-|^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(t)
      ? Date.parse(/^\d{4}/.test(t) ? t : `${t} 12:00 UTC`)
      : NaN;
  return Number.isNaN(at)
    ? t
    : new Intl.DateTimeFormat(
        l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
        CAIRO,
      ).format(at);
}
const same = (a: string, b: string) =>
  a.replace(/\s+/g, ' ').trim().toLowerCase() ===
  b.replace(/\s+/g, ' ').trim().toLowerCase();

export function chaptersOf(
  data: BookInput['data'],
  l: DocumentLocale,
): Chapter[] {
  const w = wordsFor(l);
  if (data.kind === 'nutrition')
    return data.dayTypes.map((day, i) => {
      const list =
        data.structure === 'single_day' ? '' : w.dayList(day.dayNumbers);
      const name = say(day.name, l) || list || w.nutrition;
      return {
        kind: 'food',
        id: `day-${day.id}`,
        n: i + 1,
        days: day.dayNumbers,
        /* A day named by its number is called by it once. */
        when: same(name, list) ? '' : list,
        name,
        day,
      };
    });
  return data.days
    .filter((d) => d.kind === 'session')
    .map((day, i) => {
      const when = w.day(day.dayNumber);
      const name = say(day.title, l) || when;
      /* A session without a name is called by its day, once. */
      const bare = same(name, when) || /^(day|اليوم|يوم)\s*\d+$/i.test(name);
      return {
        kind: 'work',
        id: `day-${day.dayNumber}`,
        n: i + 1,
        days: [day.dayNumber],
        when: bare ? '' : when,
        name: bare ? when : name,
        day,
      };
    });
}

export function weekOf(
  data: BookInput['data'],
  chapters: Chapter[],
  l: DocumentLocale,
): WeekLine[] {
  const w = wordsFor(l);
  if (data.kind === 'nutrition') {
    if (data.structure === 'single_day') return [];
    return [...data.weekSchedule]
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((s) => {
        const chapter =
          chapters.find((c) => c.days.includes(s.dayNumber)) ?? null;
        return {
          day: s.dayNumber,
          name: chapter?.name ?? say(s.label, l),
          place: chapter?.id ?? null,
          chapter,
          note: null,
        };
      });
  }
  return data.days.map((d) => {
    const chapter = chapters.find((c) => c.days.includes(d.dayNumber)) ?? null;
    return {
      day: d.dayNumber,
      name: chapter?.name ?? w.rest,
      place: chapter?.id ?? null,
      chapter,
      note: chapter ? null : wrote(d.notes),
    };
  });
}

/* --------------------------------------------------------------- parts */

/** Figures keep their own direction inside any sentence. */
export const Num = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="bx-num">
    {children}
  </bdi>
);
/** An amount and its unit never part, unless together they would push the food's name out of its place. */
export const Qty = ({ value, unit }: { value: string; unit: string }) => (
  <span
    className="bx-qty"
    data-long={value.length + unit.length > 10 || undefined}
  >
    <Num>{value}</Num> <span className="bx-unit">{unit}</span>
  </span>
);
/** Names written in one script keep it inside the other. */
export const Name = ({
  children,
  className,
}: {
  children: string;
  className?: string;
}) => <bdi className={className}>{apart(children)}</bdi>;
/** "each arm" is said in the reader's language. Anything else a coach wrote stays as it was written. */
export const sideOf = (said: string, w: Words) => {
  const m =
    /^(?:each|per|لكل)\s+(arm|leg|side|ذراع|دراع|رجل|جانب|ناحية)$/i.exec(
      said.trim(),
    );
  return m
    ? w.sides[
        /arm|راع/i.test(m[1]!) ? 'arm' : /leg|رجل/i.test(m[1]!) ? 'leg' : 'side'
      ]
    : said.trim();
};
const setsOf = (m: Move) => m.workingSetsCount || m.sets.length;
/** How many sets, in words. A coach may have written the exercise alone: then nothing is said, never "0 sets". */
export const setsSaid = (m: Move, w: Words) =>
  setsOf(m) ? w.sets(setsOf(m)) : null;
/** "3 x 8-12" is read as one expression, left to right, in both languages. "each arm" after it is words, not a figure. */
export const Dose = ({
  m,
  times,
  w,
}: {
  m: Move;
  times: ReactNode;
  w: Words;
}) => {
  const [, reps, side] =
    /^([\d.]+(?:\s*[–-]\s*[\d.]+)?)\s*(.*)$/.exec(m.repsLabel.trim()) ?? [];
  const sets = setsOf(m);
  return (
    <span className="bx-dose">
      <bdi dir="ltr">
        {sets ? (
          <>
            {sets}
            {times}
          </>
        ) : null}
        <Num>{reps ?? m.repsLabel}</Num>
      </bdi>
      {sets ? null : (
        <>
          {' '}
          <bdi className="bx-side">{w.reps(reps ?? m.repsLabel)}</bdi>
        </>
      )}
      {side ? (
        <>
          {' '}
          <bdi className="bx-side">{sideOf(side, w)}</bdi>
        </>
      ) : null}
    </span>
  );
};
export const repsKnown = (m: Move) => m.repsLabel && m.repsLabel !== '—';

const amount = (l: Move['sets'][number]['load'], w: Words) =>
  l.mode === 'bodyweight'
    ? w.body
    : `${l.mode === 'assisted' ? '−' : ''}${l.value} ${w[l.unit]}`;
export type Loads = { warm: string[]; work: string[]; plain: boolean };
/** What the coach wrote for every set. `plain` when nothing but bodyweight was given, which is what an empty field looks like. */
export function loadsOf(m: Move, w: Words): Loads {
  const of = (type: 'warmup' | 'working') =>
    m.sets.filter((s) => s.type === type).map((s) => amount(s.load, w));
  return {
    warm: of('warmup'),
    work: of('working'),
    plain: m.sets.every((s) => s.load.mode === 'bodyweight'),
  };
}
/** What stands before the weights of a warm-up. One weight for several sets says how many: the weight alone would hide it. */
export const warmSaid = ({ warm }: Loads, w: Words) =>
  warm.length > 1 && one(warm) ? w.warmSets(warm.length) : w.warm;
export const one = (all: string[]) => new Set(all).size === 1;
const WEIGHT = /^(−?[\d.,]+) (.+)$/;
/** One weight, its figure apart from its unit, so a minus stays before it in both languages. */
export const Weight = ({ children }: { children: string }) => {
  const m = WEIGHT.exec(children);
  return m ? <Qty value={m[1]!} unit={m[2]!} /> : <bdi>{children}</bdi>;
};
/** Several weights as they are said: "24, 24, 26 kg". The same one every time is said once. */
export const Weights = ({ all, comma }: { all: string[]; comma: string }) => {
  if (one(all)) return <Weight>{all[0]!}</Weight>;
  const parts = all.map((x) => WEIGHT.exec(x));
  const unit = parts[0]?.[2];
  if (!unit || parts.some((p) => p?.[2] !== unit))
    return all.map((x, i) => (
      <span key={i}>
        {i ? comma : null}
        <Weight>{x}</Weight>
      </span>
    ));
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i ? comma : null}
          {i === parts.length - 1 ? (
            <Qty value={p![1]!} unit={unit} />
          ) : (
            <Num>{p![1]}</Num>
          )}
        </span>
      ))}
    </>
  );
};
/** Latin letters beside Arabic ones stand too tall at the same size. The design says how much smaller. */
export const Mixed = ({ children }: { children: string }) => (
  <bdi>
    {arabic(children)
      ? children.split(/([A-Za-z][A-Za-z’'&.-]*)/).map((x, i) =>
          i % 2 ? (
            <span key={i} className="bx-latin">
              {x}
            </span>
          ) : (
            x
          ),
        )
      : children}
  </bdi>
);

/** What the coach had written where the client chose a replacement. */
export const originalOf = (f: Food, l: DocumentLocale) =>
  f.original
    ? `${say(f.original.name, l)}\u00a0${f.original.quantityValue}\u00a0${unitOf(f.original.unit, l)}`
    : clean(f.originalNote);
export const hasMacros = (m: MacroTargets) =>
  m.kcal > 0 || m.protein > 0 || m.carbs > 0 || m.fat > 0;
export const int = (n: number) => Math.round(n).toLocaleString('en-US');
/** When a meal is eaten: what the coach wrote, and whether it is for training days alone. */
export const whenOf = (m: Meal, l: DocumentLocale) =>
  [say(m.timing, l), m.trainingOnly ? wordsFor(l).trainingOnly : '']
    .filter(Boolean)
    .join(l === 'ar' ? '، ' : ', ');
/** The coach's note for a meal. One that only says "training days only" again is said by the meal itself. */
export const mealNote = (m: Meal) => {
  const note = wrote(m.note);
  return m.trainingOnly &&
    note &&
    /^(?:(?:في|ل)?\s*[أا]يام التمرين (?:بس|فقط)|(?:on )?training days only|only on training days)[.\s]*$/i.test(
      note.replace(/^لأ/, 'أ'),
    )
    ? null
    : note;
};
/** The day without the meals of a training day, in one line under the day's own figure. */
export const RestDay = ({ c, w }: { c: Chapter; w: Words }) =>
  c.kind === 'food' && c.day.restPlanned && hasMacros(c.day.restPlanned) ? (
    <p className="bx-rest">
      {w.onRest} <Num>{int(c.day.restPlanned.kcal)}</Num> {w.kcal}
    </p>
  ) : null;
/** How much room a name needs where it is set large. A plan's own name may be 120 letters, on a cover that shares its page. */
const sizeOf = (name: string, cover?: boolean) =>
  cover && name.length > 80
    ? 'full'
    : name.length > 44
      ? 'long'
      : name.length > 24
        ? 'mid'
        : undefined;
/** A name set large: of the plan on its cover, or of a day. It may be written in the other language than the book. */
export const Big = ({
  children,
  l,
  cover,
  mixed,
}: {
  children: string;
  l: DocumentLocale;
  cover?: boolean;
  /** Latin letters among Arabic ones a little smaller. */
  mixed?: boolean;
}) => (
  <h1
    data-size={sizeOf(children, cover)}
    data-script={l === 'en' && arabic(children) ? 'ar' : undefined}
  >
    {mixed ? <Mixed>{children}</Mixed> : <Name>{children}</Name>}
  </h1>
);
export const clean = (s: string | null | undefined) => {
  const t = s?.trim();
  return t ? t : null;
};
/** What a coach wrote, with their own line breaks. Empty lines between them are closed: a page is cut between lines, never in a gap. */
export const wrote = (s: string | null | undefined) => {
  const t = clean(s)?.replace(/[ \t]*(?:\r?\n[ \t]*)+/g, '\n');
  return t ? apart(t) : null;
};
const top = (label: string) =>
  Math.max(
    1,
    ...(label.match(/\d+/g) ?? ['8']).map(Number).filter((n) => n <= 100),
  );

/** A session or a day of eating as beats: how tall, and how long until the next one. */
export type Beat = { high: number; gap: number; warm?: boolean };
export function beatsOf(c: Chapter): { id: string; beats: Beat[] }[] {
  if (c.kind === 'work')
    return c.day.exercises.map((m) => ({
      id: m.id,
      beats: m.sets.map((s) => ({
        high: repsKnown(m) ? top(m.repsLabel) : 8,
        gap: Math.max(0, m.restSec ?? 60) / 60,
        warm: s.type === 'warmup',
      })),
    }));
  if (!beating(c)) return [];
  return c.day.meals.map((m) => ({
    id: m.id,
    beats: m.items.map((f) => ({ high: Math.max(0, f.macros.kcal), gap: 1 })),
  }));
}

/** False for a day of eating whose energy nobody entered: there is nothing to draw. */
export const beating = (c: Chapter) =>
  c.kind === 'work' ||
  c.day.meals.some((m) => m.items.some((f) => f.macros.kcal > 0));

/** Everything a book is asked for before a page is drawn. */
export function readBook(input: BookInput) {
  const w = wordsFor(input.locale);
  const chapters = chaptersOf(input.data, input.locale);
  const week = weekOf(input.data, chapters, input.locale);
  const { data, locale } = input;
  const notes = (
    data.kind === 'nutrition' ? data.coachNotes : data.programNotes
  )
    .map((n) => ({
      title: say(n.title, locale),
      body: wrote(say(n.body, locale)) ?? '',
    }))
    .filter((n) => n.body);
  /* The real export titles its only note "Coach notes", which the page already says. */
  const single = notes.length === 1;
  const kindName = data.kind === 'nutrition' ? w.nutrition : w.workout;
  const title = say(data.title, locale) || kindName;
  return {
    ...input,
    w,
    chapters,
    week,
    notes: notes.map((n) => (single ? { ...n, title: '' } : n)),
    kindName,
    title,
    client: clean(data.clientName),
    coach: clean(data.coachName),
    issued: dateOf(data.issuedDate, locale),
    version: clean(data.revisionLabel)?.replace(/^0+(?=\d)/, '') ?? null,
    counted:
      data.kind === 'nutrition' &&
      data.dayTypes.some((d) =>
        d.meals.some((m) => m.items.some((f) => hasMacros(f.macros))),
      ),
  };
}
export type Reading = ReturnType<typeof readBook>;
