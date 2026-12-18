/*
 * Workspace Owner Exercise Library: search, filters, facet counts and sorting over
 * the complete workspace index (public.workspace_exercise_index). Pure.
 */
import {
  EQUIPMENT_CODES,
  MUSCLE_GROUP_CODES,
  type EquipmentCode,
  type MuscleGroupCode,
} from '../../lib/catalog/schemas';
import type { ExerciseEditorDraft } from '../../lib/catalog/exercise-editor';
import type { OverrideDraft } from '../../lib/catalog/exercise-override';

export const PAGE_SIZE = 40;

export type Reps = number | { min: number; max: number } | null;

export type AlternativeRow = {
  global_exercise_id?: string;
  workspace_exercise_id?: string;
};

export type Exercise = {
  id: string;
  scope: 'global' | 'workspace';
  version: number;
  nameEn: string | null;
  nameAr: string | null;
  primary: string | null;
  secondary: string[];
  equipment: string[];
  reps: Reps;
  rest: number | null;
  rir: number | null;
  alternatives: AlternativeRow[] | null;
  description: string | null;
  notes: string | null;
  ownVideo: string | null;
  overrideVideo: string | null;
  overrideNotes: string | null;
  overrideVersion: number;
  otherVideos: number;
  overridden: string[];
};

export type Source = 'all' | 'global' | 'workspace';
export type VideoFilter = 'all' | 'with' | 'without';
export type Sort = 'name' | 'muscle' | 'equipment';

export type Filters = {
  query: string;
  muscles: MuscleGroupCode[];
  secondaryToo: boolean;
  equipment: EquipmentCode[];
  source: Source;
  video: VideoFilter;
  sort: Sort;
};

export const noFilters: Filters = {
  query: '',
  muscles: [],
  secondaryToo: false,
  equipment: [],
  source: 'all',
  video: 'all',
  sort: 'name',
};

export const activeCount = (f: Filters) =>
  f.muscles.length +
  f.equipment.length +
  (f.source === 'all' ? 0 : 1) +
  (f.video === 'all' ? 0 : 1);

/** The video clients of this workspace see: its own override, else the exercise's. */
export const effectiveVideo = (e: Exercise) => e.overrideVideo ?? e.ownVideo;

export const displayName = (e: Exercise, locale: 'en' | 'ar') =>
  (locale === 'ar' ? e.nameAr || e.nameEn : e.nameEn || e.nameAr) || '';

/** Case, hamza and diacritic insensitive. */
export const fold = (value: string) =>
  value
    .toLocaleLowerCase('en')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

export type Terms = {
  muscle: (code: string) => readonly string[];
  equipment: (code: string) => readonly string[];
};

export type Indexed = Exercise & { haystack: string };

/** One search text per exercise: both names, muscle names and equipment names. */
export function indexExercises(rows: Exercise[], terms: Terms): Indexed[] {
  return rows.map((row) => ({
    ...row,
    haystack: fold(
      [
        row.nameEn,
        row.nameAr,
        ...[row.primary, ...row.secondary].flatMap((code) =>
          code ? terms.muscle(code) : [],
        ),
        ...row.equipment.flatMap(terms.equipment),
      ]
        .filter(Boolean)
        .join(' '),
    ),
  }));
}

type Group = 'muscles' | 'equipment' | 'source' | 'video';

function matches(e: Indexed, f: Filters, words: string[], skip?: Group) {
  if (!words.every((word) => e.haystack.includes(word))) return false;
  if (skip !== 'muscles' && f.muscles.length) {
    const own = [e.primary, ...(f.secondaryToo ? e.secondary : [])];
    if (!f.muscles.some((code) => own.includes(code))) return false;
  }
  if (
    skip !== 'equipment' &&
    f.equipment.length &&
    !f.equipment.some((code) => e.equipment.includes(code))
  )
    return false;
  if (skip !== 'source' && f.source !== 'all' && e.scope !== f.source)
    return false;
  if (
    skip !== 'video' &&
    f.video !== 'all' &&
    !!effectiveVideo(e) !== (f.video === 'with')
  )
    return false;
  return true;
}

const words = (query: string) => fold(query).split(' ').filter(Boolean);

export function filterExercises(
  rows: Indexed[],
  filters: Filters,
  locale: 'en' | 'ar',
  terms: Terms,
): Indexed[] {
  const query = words(filters.query);
  const collator = new Intl.Collator(locale);
  const key = (e: Indexed) =>
    filters.sort === 'muscle'
      ? (e.primary && terms.muscle(e.primary)[0]) || '￿'
      : filters.sort === 'equipment'
        ? (e.equipment[0] && terms.equipment(e.equipment[0])[0]) || '￿'
        : '';
  return rows
    .filter((row) => matches(row, filters, query))
    .sort(
      (a, b) =>
        collator.compare(key(a), key(b)) ||
        collator.compare(displayName(a, locale), displayName(b, locale)),
    );
}

/** Each count answers "how many if I pick this", given every other active filter. */
export function facetCounts(rows: Indexed[], filters: Filters) {
  const query = words(filters.query);
  const muscles = Object.fromEntries(
    MUSCLE_GROUP_CODES.map((code) => [code, 0]),
  ) as Record<MuscleGroupCode, number>;
  const equipment = Object.fromEntries(
    EQUIPMENT_CODES.map((code) => [code, 0]),
  ) as Record<EquipmentCode, number>;
  for (const row of rows) {
    if (matches(row, filters, query, 'muscles')) {
      const own = new Set([
        row.primary,
        ...(filters.secondaryToo ? row.secondary : []),
      ]);
      for (const code of own)
        if (code && code in muscles) muscles[code as MuscleGroupCode] += 1;
    }
    if (matches(row, filters, query, 'equipment'))
      for (const code of row.equipment)
        if (code in equipment) equipment[code as EquipmentCode] += 1;
  }
  return { muscles, equipment };
}

/** 'g:uuid' | 'w:uuid', the shape the catalog drafts carry. */
export const alternativeValues = (e: Exercise) =>
  (e.alternatives ?? []).flatMap((ref) =>
    ref.workspace_exercise_id
      ? [`w:${ref.workspace_exercise_id}`]
      : ref.global_exercise_id
        ? [`g:${ref.global_exercise_id}`]
        : [],
  );

export const optionValue = (e: Exercise) =>
  `${e.scope === 'workspace' ? 'w' : 'g'}:${e.id}`;

function repsDraft(reps: Reps) {
  const range = !!reps && typeof reps === 'object';
  return {
    repsMode: range ? ('range' as const) : ('fixed' as const),
    repsValue: typeof reps === 'number' ? String(reps) : '',
    repsMin: range ? String(reps.min) : '',
    repsMax: range ? String(reps.max) : '',
  };
}

const text = (value: number | null) => (value === null ? '' : String(value));

export function editorDraft(e: Exercise | null): ExerciseEditorDraft {
  return {
    names: { ar: e?.nameAr ?? '', en: e?.nameEn ?? '' },
    description: e?.description ?? '',
    notes: e?.notes ?? '',
    videoUrl: e?.ownVideo ?? '',
    primaryMuscle: e?.primary ?? '',
    secondaryMuscles: [...(e?.secondary ?? [])],
    equipment: e?.equipment[0] ?? '',
    ...(e
      ? repsDraft(e.reps)
      : {
          repsMode: 'range' as const,
          repsValue: '',
          repsMin: '8',
          repsMax: '12',
        }),
    restSeconds: e ? text(e.rest) : '90',
    rir: e ? text(e.rir) : '2',
    alternativeExerciseIds: e ? alternativeValues(e) : [],
  };
}

export function overrideDraft(e: Exercise): OverrideDraft {
  return {
    names: { ar: e.nameAr ?? '', en: e.nameEn ?? '' },
    description: e.description ?? '',
    notes: e.notes ?? '',
    videoUrl: e.overrideVideo ?? e.ownVideo ?? '',
    alternativeExerciseIds: alternativeValues(e),
    ...repsDraft(e.reps),
    restSeconds: text(e.rest),
    rir: text(e.rir),
  };
}

export type VideoLink =
  | { provider: 'youtube' | 'drive'; embed: string }
  | { provider: null; embed: null };

/**
 * Recognises a playable file inside an already-allowed link. This checks the
 * link's shape only; whether the video exists or is shared is not verified.
 */
export function videoLink(url: string): VideoLink {
  const none = { provider: null, embed: null };
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return none;
  }
  if (parsed.protocol !== 'https:') return none;
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.split('/').filter(Boolean);
  if (host === 'drive.google.com') {
    const id =
      path[0] === 'file' && path[1] === 'd'
        ? path[2]
        : parsed.searchParams.get('id');
    return id && /^[\w-]{10,}$/.test(id)
      ? {
          provider: 'drive',
          embed: `https://drive.google.com/file/d/${id}/preview`,
        }
      : none;
  }
  const id =
    host === 'youtu.be'
      ? path[0]
      : host === 'youtube.com' || host === 'www.youtube.com'
        ? path[0] === 'watch'
          ? parsed.searchParams.get('v')
          : ['shorts', 'embed', 'live'].includes(path[0] ?? '')
            ? path[1]
            : null
        : null;
  return id && /^[\w-]{11}$/.test(id)
    ? {
        provider: 'youtube',
        embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
      }
    : none;
}
