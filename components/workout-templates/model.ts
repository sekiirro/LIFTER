/*
 * Saved workout templates: summaries, program-ribbon values, search, filters and
 * sorting over the complete workspace set. Pure.
 */
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';

export const PAGE_SIZE = 30;

export type TemplateRecord = {
  id: string;
  version: number;
  title: string;
  updatedAt: string;
  document: WorkoutDocumentV1;
};

export type ExerciseInfo = {
  nameEn: string | null;
  nameAr: string | null;
  primary: string | null;
};

export type DayExercise = {
  id: string;
  name: string;
  muscle: string | null;
  sets: number;
};

export type Day = {
  id: string;
  name: string;
  rest: boolean;
  /** Working sets only; warm-up sets are never counted. */
  sets: number;
  exercises: DayExercise[];
};

export type Template = {
  id: string;
  version: number;
  title: string;
  updatedAt: string;
  notes: string;
  days: Day[];
  trainingDays: number;
  restDays: number;
  exerciseCount: number;
  sets: number;
  /** Working sets by primary muscle, largest first. */
  muscles: { code: string; sets: number }[];
  /** Working sets whose exercise has no known primary muscle. */
  unclassified: number;
};

export function summarize(
  record: TemplateRecord,
  exercises: ReadonlyMap<string, ExerciseInfo>,
  locale: 'en' | 'ar',
): Template {
  const byMuscle = new Map<string, number>();
  let unclassified = 0;
  const days = record.document.days.map((day): Day => {
    const list = day.items.map((item): DayExercise => {
      const ref = item.exercise as { identity_id: string };
      const info = exercises.get(ref.identity_id);
      const sets = item.sets.filter((set) => set.type === 'working').length;
      const muscle = info?.primary ?? null;
      if (muscle) byMuscle.set(muscle, (byMuscle.get(muscle) ?? 0) + sets);
      else unclassified += sets;
      const localized =
        locale === 'ar' ? info?.nameAr || info?.nameEn : info?.nameEn;
      return {
        id: item.id,
        name: localized || String(item.name),
        muscle,
        sets,
      };
    });
    return {
      id: day.id,
      name: String(day.title ?? ''),
      rest: day.kind === 'rest',
      sets: list.reduce((sum, exercise) => sum + exercise.sets, 0),
      exercises: list,
    };
  });
  return {
    id: record.id,
    version: record.version,
    title: record.title,
    updatedAt: record.updatedAt,
    notes: String(record.document.notes ?? ''),
    days,
    trainingDays: days.filter((day) => !day.rest).length,
    restDays: days.filter((day) => day.rest).length,
    exerciseCount: days.reduce((sum, day) => sum + day.exercises.length, 0),
    sets: days.reduce((sum, day) => sum + day.sets, 0),
    muscles: [...byMuscle]
      .filter(([, sets]) => sets > 0)
      .map(([code, sets]) => ({ code, sets }))
      .sort((a, b) => b.sets - a.sets || a.code.localeCompare(b.code)),
    unclassified,
  };
}

/** One scale for every ribbon, so bar heights compare across templates. */
export const ribbonScale = (templates: readonly Template[]) =>
  templates.reduce(
    (max, template) => template.days.reduce((m, d) => Math.max(m, d.sets), max),
    1,
  );

export const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ًͯ-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();

export type Match = {
  field: 'name' | 'notes' | 'day' | 'exercise' | 'muscle';
  text: string;
};

export function matchTemplate(
  template: Template,
  query: string,
  muscleNames: (code: string) => string[],
): Match | null {
  const q = fold(query);
  const has = (text: string) => fold(text).includes(q);
  if (has(template.title)) return { field: 'name', text: template.title };
  const day = template.days.find((d) => d.name && has(d.name));
  if (day) return { field: 'day', text: day.name };
  for (const d of template.days) {
    const found = d.exercises.find((e) => has(e.name));
    if (found) return { field: 'exercise', text: found.name };
  }
  for (const { code } of template.muscles) {
    const name = muscleNames(code).find(has);
    if (name) return { field: 'muscle', text: name };
  }
  if (has(template.notes)) return { field: 'notes', text: template.notes };
  return null;
}

export const FREQUENCIES = ['all', '1-2', '3', '4', '5+'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const MODIFIED = ['all', '7', '30', '90'] as const;
export type Modified = (typeof MODIFIED)[number];
export const SORTS = ['modified', 'name', 'days', 'sets'] as const;
export type Sort = (typeof SORTS)[number];

export type Filters = {
  query: string;
  frequency: Frequency;
  modified: Modified;
  sort: Sort;
  ascending: boolean;
};

export const noFilters: Filters = {
  query: '',
  frequency: 'all',
  modified: 'all',
  sort: 'modified',
  ascending: false,
};

export const inFrequency = (days: number, frequency: Frequency) =>
  frequency === 'all'
    ? true
    : frequency === '1-2'
      ? days >= 1 && days <= 2
      : frequency === '5+'
        ? days >= 5
        : days === Number(frequency);

export type Result = { template: Template; match: Match | null };

export function applyFilters(
  templates: readonly Template[],
  filters: Filters,
  muscleNames: (code: string) => string[],
  now: number,
): Result[] {
  const since =
    filters.modified === 'all'
      ? 0
      : now - Number(filters.modified) * 86_400_000;
  const searching = fold(filters.query) !== '';
  const compare: Record<Sort, (a: Template, b: Template) => number> = {
    modified: (a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt),
    name: (a, b) => a.title.localeCompare(b.title),
    days: (a, b) => a.trainingDays - b.trainingDays,
    sets: (a, b) => a.sets - b.sets,
  };
  const direction = filters.ascending ? 1 : -1;
  return templates
    .filter(
      (t) =>
        inFrequency(t.trainingDays, filters.frequency) &&
        Date.parse(t.updatedAt) >= since,
    )
    .map((template) => ({
      template,
      match: searching
        ? matchTemplate(template, filters.query, muscleNames)
        : null,
    }))
    .filter((result) => !searching || result.match)
    .sort(
      (a, b) =>
        direction * compare[filters.sort](a.template, b.template) ||
        a.template.title.localeCompare(b.template.title) ||
        a.template.id.localeCompare(b.template.id),
    );
}
