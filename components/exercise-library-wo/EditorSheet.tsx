'use client';

// Add, edit (workspace exercise) and customize (global exercise) in one wide sheet.
// Writes go through the existing catalog server actions only.
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { Check, RotateCcw, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  removeExerciseAction,
  resetExerciseOverrideFieldAction,
  saveExerciseAction,
  saveExerciseOverrideAction,
} from '../../app/(app)/exercise-library/actions';
import {
  validateExerciseEditorDraft,
  type ExerciseEditorDraft,
} from '../../lib/catalog/exercise-editor';
import {
  buildOverrideRequest,
  validateOverrideDraft,
  type OverrideDraft,
  type OverrideField,
} from '../../lib/catalog/exercise-override';
import {
  EQUIPMENT_CODES,
  EXERCISE_REST_STEP_SECONDS,
  MAX_EXERCISE_REPS,
  MAX_EXERCISE_REST_SECONDS,
  MAX_EXERCISE_RIR,
  MUSCLE_GROUP_CODES,
  type MuscleGroupCode,
} from '../../lib/catalog/schemas';
import { Anatomy } from '../anatomy/Anatomy';
import { SegmentedControl } from '../ds/SegmentedControl';
import { Select } from '../ui/Select';
import type { Copy, Key } from './copy';
import { repsText, restText } from './copy';
import { displayName, editorDraft, overrideDraft, type Indexed } from './model';
import { AlternativesPicker, Stepper, VideoDisclosure } from './parts';
import { isAllowedCatalogVideoUrl } from '../../lib/catalog/video-variation';
import styles from './board.module.css';

export type EditorMode = 'create' | 'edit' | 'customize';

const ERRORS: Record<string, Key> = {
  required: 'errRequired',
  positive_integer: 'errNumber',
  integer_range: 'errNumber',
  range_order: 'errRange',
  invalid_choice: 'errRequired',
  too_many_alternatives: 'errAlternatives',
  duplicate_alternative: 'errAlternatives',
  self_alternative: 'errAlternatives',
  text_too_long: 'errTooLong',
  description_too_long: 'errTooLong',
  notes_too_long: 'errTooLong',
  invalid_video_url: 'errVideo',
};

/** Which draft keys each override field owns. */
const OVERRIDE_KEYS: Record<OverrideField, (keyof OverrideDraft)[]> = {
  name: ['names'],
  description: ['description'],
  notes: ['notes'],
  video: ['videoUrl'],
  alternatives: ['alternativeExerciseIds'],
  default_reps: ['repsMode', 'repsValue', 'repsMin', 'repsMax'],
  default_rest_time: ['restSeconds'],
  default_rir: ['rir'],
};

function dirtyFields(draft: ExerciseEditorDraft, base: OverrideDraft) {
  return new Set(
    (Object.keys(OVERRIDE_KEYS) as OverrideField[]).filter((field) =>
      OVERRIDE_KEYS[field].some(
        (key) =>
          JSON.stringify(draft[key as keyof ExerciseEditorDraft]) !==
          JSON.stringify(base[key]),
      ),
    ),
  );
}

type Props = {
  mode: EditorMode;
  exercise: Indexed | null;
  rows: Indexed[];
  workspaceId: string;
  workspaceName: string;
  locale: 'en' | 'ar';
  names: {
    muscle: (code: string) => string;
    equipment: (code: string) => string;
  };
  t: Copy;
  onClose: () => void;
  /** Called after a successful write; `id` is the saved exercise when known. */
  onSaved: (id: string | null) => void;
};

export function EditorSheet(props: Props) {
  const { mode, exercise, rows, workspaceId, workspaceName, locale, names, t } =
    props;
  const custom = mode === 'customize';
  const start = useMemo<ExerciseEditorDraft>(() => {
    const base = editorDraft(exercise);
    if (!custom || !exercise) return base;
    return { ...base, videoUrl: overrideDraft(exercise).videoUrl };
    // The draft is taken once per opening; a refresh must not overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [draft, setDraft] = useState(start);
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<
    'idle' | 'saving' | 'saved' | 'failed' | 'conflict'
  >('idle');
  const [confirm, setConfirm] = useState<'discard' | 'remove' | null>(null);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(start);
  const change = (patch: Partial<ExerciseEditorDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setState((s) => (s === 'saved' || s === 'saving' ? s : 'idle'));
  };

  const base = exercise && custom ? overrideDraft(exercise) : null;
  const changed = base ? dirtyFields(draft, base) : null;

  const errors = useMemo(() => {
    const out: Partial<Record<string, string>> = {};
    if (base && changed) {
      const found = validateOverrideDraft(
        { ...draft, names: draft.names },
        changed,
        exercise!.id,
      );
      for (const [field, code] of Object.entries(found)) {
        const key = (
          {
            name: 'nameEn',
            video: 'videoUrl',
            default_reps: 'reps',
            default_rest_time: 'rest',
            default_rir: 'rir',
          } as Record<string, string>
        )[field];
        out[key ?? field] = t(ERRORS[code] ?? 'errRequired');
      }
    } else {
      const found = validateExerciseEditorDraft(draft, exercise?.id);
      for (const [field, code] of Object.entries(found)) {
        const key = field.startsWith('reps')
          ? 'reps'
          : field === 'restSeconds'
            ? 'rest'
            : field;
        out[key] = t(ERRORS[code] ?? 'errRequired');
      }
    }
    return out;
  }, [draft, base, changed, exercise, t]);

  const shown = (field: string) => (tried ? errors[field] : undefined);
  const errorLine = (field: string) =>
    shown(field) ? (
      <span id={`err-${field}`} className={styles.error} role="alert">
        {shown(field)}
      </span>
    ) : null;

  function keyFor(payload: unknown) {
    const fingerprint = JSON.stringify(payload);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: crypto.randomUUID() };
    return operation.current.key;
  }

  async function run(
    action: () => Promise<{ status: string; data?: unknown }>,
    id: string | null,
  ) {
    setState('saving');
    let result: { status: string; data?: unknown };
    try {
      result = await action();
    } catch {
      result = { status: 'unavailable' };
    }
    if (result.status !== 'ok') {
      setState(result.status === 'conflict' ? 'conflict' : 'failed');
      return;
    }
    operation.current = null;
    setState('saved');
    // The workspace write answers with exercise_id, the global one with id.
    const data = result.data as
      { id?: unknown; exercise_id?: unknown } | undefined;
    const created = data?.exercise_id ?? data?.id;
    window.setTimeout(
      () => props.onSaved(id ?? (typeof created === 'string' ? created : null)),
      700,
    );
  }

  function save() {
    if (state === 'saving' || state === 'saved') return;
    setTried(true);
    if (Object.keys(errors).length) {
      window.requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    if (custom && exercise && changed) {
      const request = buildOverrideRequest(draft, changed);
      if (!request) return props.onClose();
      void run(
        () =>
          saveExerciseOverrideAction({
            workspaceId,
            exerciseId: exercise.id,
            expectedVersion: exercise.overrideVersion,
            operationKey: keyFor([request, exercise.overrideVersion]),
            request,
          }),
        exercise.id,
      );
      return;
    }
    void run(
      () =>
        saveExerciseAction({
          draft,
          scope: 'workspace',
          workspaceId,
          operationKey: keyFor([draft, exercise?.version]),
          ...(exercise && {
            id: exercise.id,
            expectedVersion: exercise.version,
            equipmentCodes: exercise.equipment,
          }),
        }),
      exercise?.id ?? null,
    );
  }

  const reset = (field: OverrideField) =>
    exercise &&
    run(
      () =>
        resetExerciseOverrideFieldAction({
          workspaceId,
          exerciseId: exercise.id,
          expectedVersion: exercise.overrideVersion,
          operationKey: keyFor(['reset', field, exercise.overrideVersion]),
          field,
        }),
      exercise.id,
    );

  const remove = () =>
    exercise &&
    run(
      () =>
        removeExerciseAction({
          scope: 'workspace',
          workspaceId,
          exerciseId: exercise.id,
          expectedRevision: exercise.version,
          operationKey: keyFor(['remove', exercise.id, exercise.version]),
        }),
      null,
    );

  const resetFor = (field: OverrideField) =>
    custom && exercise?.overridden.includes(field) ? (
      <button
        type="button"
        className={styles.reset}
        disabled={state === 'saving'}
        onClick={() => void reset(field)}
      >
        <RotateCcw size={12} aria-hidden />
        {t('useGlobal')}
      </button>
    ) : null;

  function field(
    id: string,
    label: string,
    control: ReactNode,
    override?: OverrideField,
  ) {
    return (
      <div className={styles.field}>
        <span className={styles.fieldHead}>
          <label htmlFor={`ed-${id}`} className={styles.fieldLabel}>
            {label}
          </label>
          {override ? resetFor(override) : null}
        </span>
        {control}
        {errorLine(id)}
      </div>
    );
  }

  const input = (
    id: 'nameEn' | 'nameAr' | 'videoUrl',
    value: string,
    onChange: (value: string) => void,
    extra: Record<string, string> = {},
  ) => (
    <input
      id={`ed-${id}`}
      className={styles.input}
      value={value}
      aria-invalid={!!shown(id) || undefined}
      aria-describedby={shown(id) ? `err-${id}` : undefined}
      onChange={(event) => onChange(event.target.value)}
      {...extra}
    />
  );

  const area = (id: 'description' | 'notes', rowsCount: number): ReactNode => (
    <textarea
      id={`ed-${id}`}
      className={styles.input}
      rows={rowsCount}
      dir="auto"
      value={draft[id]}
      aria-invalid={!!shown(id) || undefined}
      onChange={(event) => change({ [id]: event.target.value })}
    />
  );

  function toggleMuscle(code: MuscleGroupCode) {
    if (custom) return;
    if (draft.primaryMuscle === code) return change({ primaryMuscle: '' });
    if (!draft.primaryMuscle)
      return change({
        primaryMuscle: code,
        secondaryMuscles: draft.secondaryMuscles.filter((c) => c !== code),
      });
    change({
      secondaryMuscles: draft.secondaryMuscles.includes(code)
        ? draft.secondaryMuscles.filter((c) => c !== code)
        : [...draft.secondaryMuscles, code],
    });
  }

  const stepper = (
    key: 'repsValue' | 'repsMin' | 'repsMax' | 'restSeconds' | 'rir',
    label: string,
    max: number,
    options: { min: number; step?: number; unit?: string; error: string },
  ) => (
    <Stepper
      label={label}
      value={draft[key]}
      onChange={(value) => change({ [key]: value })}
      min={options.min}
      max={max}
      step={options.step}
      unit={options.unit}
      decreaseLabel={t('decrease', { name: label })}
      increaseLabel={t('increase', { name: label })}
      invalid={!!shown(options.error)}
    />
  );

  const title =
    mode === 'create'
      ? t('addTitle')
      : custom
        ? t('customizeTitle', { workspace: workspaceName })
        : t('editTitle');

  const reps = repsText(
    draft.repsMode === 'fixed'
      ? draft.repsValue
        ? Number(draft.repsValue)
        : null
      : draft.repsMin && draft.repsMax
        ? { min: Number(draft.repsMin), max: Number(draft.repsMax) }
        : null,
  );
  const previewName =
    (locale === 'ar' ? draft.names.ar : draft.names.en).trim() ||
    draft.names.en.trim() ||
    (exercise ? displayName(exercise, locale) : t('previewName'));

  const close = () => {
    if (state === 'saving') return;
    if (dirty && state !== 'saved' && confirm !== 'discard')
      setConfirm('discard');
    else props.onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.scrim} />
        <Dialog.Content
          className={styles.sheet}
          aria-describedby={undefined}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        >
          <header className={styles.sheetHead}>
            <div>
              <Dialog.Title className={styles.title}>{title}</Dialog.Title>
              <p className={styles.hint}>
                {custom
                  ? t('customizeHint')
                  : t('workspaceOnly', { workspace: workspaceName })}
              </p>
            </div>
            <button
              type="button"
              className={styles.iconButton}
              aria-label={t('close')}
              onClick={close}
            >
              <X size={16} aria-hidden />
            </button>
          </header>

          <div className={styles.sheetScroll}>
            <form
              ref={form}
              noValidate
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <fieldset>
                <legend>{t('sectionName')}</legend>
                <div className={styles.pair}>
                  {field(
                    'nameEn',
                    t('nameEn'),
                    input(
                      'nameEn',
                      draft.names.en,
                      (en) => change({ names: { ...draft.names, en } }),
                      { dir: 'ltr', autoComplete: 'off' },
                    ),
                    'name',
                  )}
                  {field(
                    'nameAr',
                    t('nameAr'),
                    input(
                      'nameAr',
                      draft.names.ar,
                      (ar) => change({ names: { ...draft.names, ar } }),
                      { dir: 'rtl', lang: 'ar', autoComplete: 'off' },
                    ),
                  )}
                </div>
              </fieldset>

              <fieldset disabled={custom}>
                <legend>{t('sectionMuscles')}</legend>
                {custom && <p className={styles.hint}>{t('musclesLocked')}</p>}
                <div className={styles.pair}>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel} aria-hidden="true">
                      {t('primary')}
                    </span>
                    <Select
                      label={t('primary')}
                      placeholder={t('choose')}
                      closeLabel={t('close')}
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      disabled={custom}
                      searchable
                      searchPlaceholder={t('searchShort')}
                      invalid={!!shown('primaryMuscle')}
                      value={draft.primaryMuscle}
                      onChange={(code) =>
                        change({
                          primaryMuscle: code,
                          secondaryMuscles: draft.secondaryMuscles.filter(
                            (c) => c !== code,
                          ),
                        })
                      }
                      data={MUSCLE_GROUP_CODES.map((code) => ({
                        value: code,
                        label: names.muscle(code),
                      }))}
                    />
                    {errorLine('primaryMuscle')}
                  </div>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel} aria-hidden="true">
                      {t('equipment')}
                    </span>
                    <Select
                      label={t('equipment')}
                      placeholder={t('choose')}
                      closeLabel={t('close')}
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      disabled={custom}
                      invalid={!!shown('equipment')}
                      value={draft.equipment}
                      onChange={(equipment) => change({ equipment })}
                      data={EQUIPMENT_CODES.map((code) => ({
                        value: code,
                        label: names.equipment(code),
                      }))}
                    />
                    {errorLine('equipment')}
                  </div>
                </div>
                <div
                  className={styles.chips}
                  role="group"
                  aria-label={t('secondary')}
                >
                  <span className={styles.fieldLabel}>{t('secondary')}</span>
                  {MUSCLE_GROUP_CODES.filter(
                    (code) => code !== draft.primaryMuscle,
                  ).map((code) => {
                    const on = draft.secondaryMuscles.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        className={styles.chip}
                        aria-pressed={on}
                        onClick={() =>
                          change({
                            secondaryMuscles: on
                              ? draft.secondaryMuscles.filter((c) => c !== code)
                              : [...draft.secondaryMuscles, code],
                          })
                        }
                      >
                        {names.muscle(code)}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend>{t('prescription')}</legend>
                <div className={styles.repsHead}>
                  <SegmentedControl
                    size="sm"
                    aria-label={t('repsMode')}
                    value={draft.repsMode}
                    onValueChange={(repsMode) => change({ repsMode })}
                    segments={[
                      { value: 'fixed', label: t('fixed') },
                      { value: 'range', label: t('range') },
                    ]}
                  />
                  {resetFor('default_reps')}
                </div>
                <div className={styles.steppers}>
                  {draft.repsMode === 'fixed' ? (
                    stepper('repsValue', t('reps'), MAX_EXERCISE_REPS, {
                      min: 1,
                      error: 'reps',
                    })
                  ) : (
                    <>
                      {stepper('repsMin', t('repsMin'), MAX_EXERCISE_REPS, {
                        min: 1,
                        error: 'reps',
                      })}
                      {stepper('repsMax', t('repsMax'), MAX_EXERCISE_REPS, {
                        min: 1,
                        error: 'reps',
                      })}
                    </>
                  )}
                  <div className={styles.field}>
                    {stepper(
                      'restSeconds',
                      t('rest'),
                      MAX_EXERCISE_REST_SECONDS,
                      {
                        min: 0,
                        step: EXERCISE_REST_STEP_SECONDS,
                        unit: t('secondsUnit'),
                        error: 'rest',
                      },
                    )}
                    {resetFor('default_rest_time')}
                  </div>
                  <div className={styles.field}>
                    {stepper('rir', t('rir'), MAX_EXERCISE_RIR, {
                      min: 0,
                      error: 'rir',
                    })}
                    {resetFor('default_rir')}
                  </div>
                </div>
                {errorLine('reps')}
                {errorLine('rest')}
                {errorLine('rir')}
              </fieldset>

              <fieldset>
                <legend>{t('sectionDetails')}</legend>
                {field(
                  'description',
                  t('description'),
                  area('description', 3),
                  'description',
                )}
                {field('notes', t('notes'), area('notes', 3), 'notes')}
                {field(
                  'videoUrl',
                  t('videoUrl'),
                  input(
                    'videoUrl',
                    draft.videoUrl,
                    (videoUrl) => change({ videoUrl }),
                    {
                      dir: 'ltr',
                      type: 'url',
                      inputMode: 'url',
                      placeholder: 'https://youtu.be/…',
                      autoComplete: 'off',
                    },
                  ),
                  'video',
                )}
                {isAllowedCatalogVideoUrl(draft.videoUrl) ? (
                  <VideoDisclosure
                    key={draft.videoUrl}
                    url={draft.videoUrl.trim()}
                    title={previewName}
                    caption={t('videoCheck')}
                    t={t}
                  />
                ) : (
                  <p className={styles.hint}>{t('videoHint')}</p>
                )}
              </fieldset>

              <fieldset>
                <legend>{t('alternatives')}</legend>
                <span className={styles.fieldHead}>
                  <p className={styles.hint}>{t('altHint')}</p>
                  {resetFor('alternatives')}
                </span>
                <AlternativesPicker
                  rows={rows}
                  value={draft.alternativeExerciseIds}
                  onChange={(alternativeExerciseIds) =>
                    change({ alternativeExerciseIds })
                  }
                  currentId={exercise?.id ?? null}
                  locale={locale}
                  t={t}
                />
                {errorLine('alternatives')}
              </fieldset>
              <button type="submit" hidden />
            </form>

            <aside className={styles.preview} aria-label={t('preview')}>
              <Anatomy
                className={styles.previewAnatomy}
                label={t('muscleMap', { name: previewName })}
                viewLabels={{ front: t('front'), back: t('back') }}
                nameOf={names.muscle}
                primary={draft.primaryMuscle ? [draft.primaryMuscle] : []}
                secondary={draft.secondaryMuscles}
                onToggle={custom ? undefined : toggleMuscle}
              />
              {!custom && <p className={styles.hint}>{t('mapHint')}</p>}
              <div className={styles.previewRow}>
                <strong>
                  <bdi>{previewName}</bdi>
                </strong>
                <span>
                  {draft.primaryMuscle
                    ? names.muscle(draft.primaryMuscle)
                    : t('primary')}
                  {draft.equipment
                    ? ` · ${names.equipment(draft.equipment)}`
                    : ''}
                </span>
                <span>
                  {[
                    reps && `${reps} ${t('reps')}`,
                    draft.rir && `${t('rir')} ${draft.rir}`,
                    draft.restSeconds && restText(Number(draft.restSeconds), t),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            </aside>
          </div>

          <footer className={styles.sheetFoot}>
            <AnimatePresence mode="popLayout" initial={false}>
              {confirm ? (
                <motion.div
                  key="confirm"
                  className={styles.confirm}
                  role="alertdialog"
                  aria-label={
                    confirm === 'discard' ? t('discardTitle') : t('removeTitle')
                  }
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  <span>
                    {confirm === 'discard'
                      ? t('discardTitle')
                      : t('removeTitle')}
                  </span>
                  <button
                    type="button"
                    autoFocus
                    className={styles.secondaryButton}
                    onClick={() => setConfirm(null)}
                  >
                    {t('keep')}
                  </button>
                  <button
                    type="button"
                    className={styles.dangerButton}
                    onClick={() => {
                      if (confirm === 'discard') props.onClose();
                      else {
                        setConfirm(null);
                        void remove();
                      }
                    }}
                  >
                    {confirm === 'discard' ? t('discard') : t('removeConfirm')}
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="actions"
                  className={styles.footActions}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  {mode === 'edit' && (
                    <button
                      type="button"
                      className={styles.removeButton}
                      onClick={() => setConfirm('remove')}
                    >
                      <Trash2 size={15} aria-hidden />
                      {t('removeExercise')}
                    </button>
                  )}
                  <span className={styles.status} role="status">
                    {state === 'saved' && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={styles.saved}
                      >
                        <Check size={15} aria-hidden />
                        {t('saved')}
                      </motion.span>
                    )}
                    {state === 'failed' && (
                      <span className={styles.error}>{t('saveFailed')}</span>
                    )}
                    {state === 'conflict' && (
                      <span className={styles.error}>{t('conflict')}</span>
                    )}
                    {tried && Object.keys(errors).length > 0 && (
                      <span className={styles.error}>{t('fixErrors')}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={close}
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={
                      state === 'saving' ||
                      state === 'saved' ||
                      (mode !== 'create' && !dirty)
                    }
                    aria-busy={state === 'saving' || undefined}
                    onClick={save}
                  >
                    {state === 'saving'
                      ? t('saving')
                      : mode === 'create'
                        ? t('create')
                        : t('save')}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
