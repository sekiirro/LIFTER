'use client';

/*
 * Add exercise (P17W, W9 from scratch). One calm page of flat sections (names, classification, details, plan defaults,
 * alternatives) and one sticky action bar. Same server action and validation as before: client `validateExerciseEditorDraft`
 * first, then `saveExerciseAction` (global = PO only; workspace = private to the chosen workspace), a retry of an identical
 * draft reuses its operation key (idempotent), failure keeps the form with an error and claims nothing saved (FR-001..004).
 */
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { saveExerciseAction } from '../../app/(app)/exercise-library/actions';
import {
  validateExerciseEditorDraft,
  type ExerciseAlternativeOption,
  type ExerciseEditorDraft,
  type ExerciseEditorErrors,
  type ExerciseScope,
} from '../../lib/catalog/exercise-editor';
import { EQUIPMENT_CODES, MUSCLE_GROUP_CODES } from '../../lib/catalog/schemas';
import type { Locale } from '../../lib/design/preferences';
import { dirFor } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { libraryHref } from '../../lib/exercise-library/model';
import { buttonVariants } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { TextField } from '../ds/TextField';
import { Alert } from '../ui/Alert';
import { LoadingButton } from '../ui/LoadingButton';
import { Select } from '../ui/Select';
import { AlternativesPicker } from './AlternativesPicker';
import { ExerciseLibraryFrame } from './ExerciseLibraryFrame';
import {
  errorMessage,
  FormSection,
  RepsInputs,
  TextArea,
} from './ExerciseFields';

export const BLANK_EXERCISE: ExerciseEditorDraft = {
  names: { ar: '', en: '' },
  description: '',
  notes: '',
  videoUrl: '',
  primaryMuscle: '',
  secondaryMuscles: [],
  equipment: '',
  repsMode: 'fixed',
  repsValue: '',
  repsMin: '',
  repsMax: '',
  restSeconds: '',
  rir: '',
  alternativeExerciseIds: [],
};

export function ExerciseFormView({
  locale,
  role,
  scope,
  workspaceId,
  workspaces,
  alternatives,
  alternativesNextCursor,
  initialAlternativesFailed = false,
}: {
  locale: Locale;
  role: 'po' | 'workspace_owner' | 'trainer';
  scope: ExerciseScope;
  workspaceId: string | null;
  /** Authoring workspaces (PO may switch; others see their own name only). */
  workspaces: readonly { id: string; name: string }[];
  alternatives: readonly ExerciseAlternativeOption[];
  alternativesNextCursor: string | null;
  initialAlternativesFailed?: boolean;
}) {
  const m = getMessages(locale);
  const dir = dirFor(locale);
  const router = useRouter();
  const base = useId();
  const id = (suffix: string) => `${base}-${suffix}`;
  const [draft, setDraft] = useState<ExerciseEditorDraft>(BLANK_EXERCISE);
  const [errors, setErrors] = useState<ExerciseEditorErrors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [submitCount, setSubmitCount] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const submitButtonRef = useRef<HTMLButtonElement>(null);
  const library = libraryHref({ workspaceId });
  const wsName = workspaces.find((item) => item.id === workspaceId)?.name;

  useEffect(() => {
    if (submitCount > 0) summary.current?.focus();
  }, [submitCount]);

  function change<K extends keyof ExerciseEditorDraft>(
    key: K,
    value: ExerciseEditorDraft[K],
    ...clears: (keyof ExerciseEditorErrors)[]
  ) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    if (clears.length)
      setErrors((previous) => {
        const copy = { ...previous };
        for (const field of clears) delete copy[field];
        return copy;
      });
  }

  const label = (kind: 'muscle' | 'equipment', code: string) =>
    m[`catalog.taxonomy.${kind}.${code}` as keyof typeof m] ?? code;
  const err = (field: keyof ExerciseEditorErrors) =>
    errorMessage(errors[field], m);

  const summaryEntries = (
    [
      ['nameEn', id('name-en'), m['catalog.editorNameEn']],
      ['nameAr', id('name-ar'), m['catalog.editorNameAr']],
      ['primaryMuscle', id('muscle'), m['catalog.editorPrimaryMuscle']],
      ['equipment', id('equipment'), m['catalog.editorEquipment']],
      ['description', id('description'), m['catalog.editorDescription']],
      ['notes', id('notes'), m['catalog.editorNotes']],
      ['videoUrl', id('video'), m['catalog.editorVideo']],
      ['repsValue', id('reps'), m['catalog.editorReps']],
      ['repsMin', id('reps-min'), m['catalog.editorRepsMin']],
      ['repsMax', id('reps-max'), m['catalog.editorRepsMax']],
      ['restSeconds', id('rest'), m['catalog.editorRest']],
      ['rir', id('rir'), m['catalog.editorRir']],
      ['alternatives', id('alt'), m['catalog.editorAlternatives']],
    ] as const
  ).filter(([field]) => errors[field]);

  /** Validates then saves. Throws when the page ends in an error state (C41 error face). */
  async function submit() {
    if (saving) return;
    setSubmitCount((count) => count + 1);
    setFailed(false);
    const next = validateExerciseEditorDraft(draft);
    setErrors(next);
    if (Object.keys(next).length) throw new Error('invalid');
    const fingerprint = JSON.stringify([draft, scope, workspaceId]);
    if (operation.current?.fingerprint !== fingerprint)
      operation.current = { fingerprint, key: crypto.randomUUID() };
    setSaving(true);
    let result;
    try {
      result = await saveExerciseAction({
        draft,
        scope,
        workspaceId,
        operationKey: operation.current.key,
      });
    } catch {
      setFailed(true);
      setSaving(false);
      throw new Error('save_failed');
    }
    if (result.status === 'ok') {
      operation.current = null;
      window.setTimeout(() => router.push(library), 900);
      return;
    }
    setFailed(true);
    setSaving(false);
    throw new Error('save_failed');
  }

  const back = (
    <Link
      href={library}
      className={`${buttonVariants({ variant: 'plain', size: 'md' })} -ms-2.5 w-fit`}
    >
      <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
      {m['s93.ex.back']}
    </Link>
  );

  return (
    <ExerciseLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={null}
      title={m['catalog.addExercise']}
      subtitle={
        scope === 'workspace' ? (
          <>
            {m['s93.ex.addSubtitleWorkspace']}
            {wsName ? (
              <>
                {' '}
                <bdi className="font-medium text-label">{wsName}</bdi>
              </>
            ) : null}
          </>
        ) : (
          m['s93.ex.addSubtitleGlobal']
        )
      }
      back={back}
    >
      <form
        noValidate
        aria-busy={saving || undefined}
        data-testid="exercise-form"
        onSubmit={(event) => {
          event.preventDefault();
          submitButtonRef.current?.click();
        }}
        className="grid max-w-2xl min-w-0 gap-8"
      >
        {role === 'po' ? (
          <FormSection
            title={m['catalog.editorScope']}
            hint={m['s93.ex.scopeHint']}
          >
            <SegmentedControl<ExerciseScope>
              aria-label={m['catalog.editorScope']}
              value={scope}
              onValueChange={(next) =>
                router.push(
                  next === 'global'
                    ? '/exercise-library/new'
                    : `/exercise-library/new?scope=workspace${workspaces[0] ? `&workspace=${workspaces[0].id}` : ''}`,
                )
              }
              segments={[
                { value: 'global', label: m['catalog.editorGlobalScope'] },
                {
                  value: 'workspace',
                  label: m['catalog.editorWorkspaceScope'],
                },
              ]}
            />
            {scope === 'workspace' && workspaces.length ? (
              <div className="max-w-md">
                <Select
                  label={m['catalog.editorWorkspace']}
                  closeLabel={m['auth.close']}
                  dir={dir}
                  value={workspaceId ?? ''}
                  onChange={(value) =>
                    router.push(
                      `/exercise-library/new?scope=workspace&workspace=${encodeURIComponent(value)}`,
                    )
                  }
                  data={workspaces.map((ws) => ({
                    value: ws.id,
                    label: ws.name,
                    labelNode: <bdi>{ws.name}</bdi>,
                  }))}
                />
              </div>
            ) : null}
          </FormSection>
        ) : null}

        {failed ? (
          <Alert tone="error" title={m['catalog.editorStatusError']}>
            <p className="m-0 pt-1 text-subheadline">
              {m['catalog.editorStatusErrorDescription']}
            </p>
          </Alert>
        ) : null}
        {summaryEntries.length ? (
          <div
            ref={summary}
            tabIndex={-1}
            role="alert"
            aria-labelledby={id('summary')}
            className="rounded-xl bg-red-tinted p-4 outline-none focus-visible:outline-2 focus-visible:outline-ring"
          >
            <p
              id={id('summary')}
              className="m-0 text-subheadline font-semibold text-red-text"
            >
              {m['s93.ex.errorSummary']}
            </p>
            <ul className="m-0 mt-2 grid list-none gap-1 p-0">
              {summaryEntries.map(([field, target, text]) => (
                <li key={field}>
                  <button
                    type="button"
                    className="min-h-8 text-start text-subheadline text-red-text underline pointer-coarse:min-h-11"
                    onClick={() => document.getElementById(target)?.focus()}
                  >
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <FormSection
          title={m['s93.ex.sectionNames']}
          hint={m['s93.ex.sectionNamesHint']}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={id('name-en')}
              label={m['catalog.editorNameEn']}
              value={draft.names.en}
              disabled={saving}
              dir="ltr"
              lang="en"
              maxLength={200}
              error={err('nameEn')}
              onChange={(e) =>
                change(
                  'names',
                  { ...draft.names, en: e.currentTarget.value },
                  'nameEn',
                )
              }
            />
            <TextField
              id={id('name-ar')}
              label={m['catalog.editorNameAr']}
              value={draft.names.ar}
              disabled={saving}
              dir="rtl"
              lang="ar"
              maxLength={200}
              error={err('nameAr')}
              onChange={(e) =>
                change(
                  'names',
                  { ...draft.names, ar: e.currentTarget.value },
                  'nameAr',
                )
              }
            />
          </div>
        </FormSection>

        <FormSection
          title={m['s93.ex.sectionClassification']}
          hint={m['s93.ex.sectionClassificationHint']}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid min-w-0 gap-1.5">
              <label
                htmlFor={id('muscle')}
                className="text-subheadline font-medium text-label"
              >
                {m['catalog.editorPrimaryMuscle']}
              </label>
              <Select
                id={id('muscle')}
                label={m['catalog.editorPrimaryMuscle']}
                placeholder={m['s93.ex.choose']}
                closeLabel={m['auth.close']}
                dir={dir}
                disabled={saving}
                value={draft.primaryMuscle}
                invalid={Boolean(errors.primaryMuscle)}
                describedBy={
                  errors.primaryMuscle ? id('muscle-err') : undefined
                }
                onChange={(value) =>
                  change('primaryMuscle', value, 'primaryMuscle')
                }
                data={MUSCLE_GROUP_CODES.map((code) => ({
                  value: code,
                  label: label('muscle', code),
                }))}
              />
              {errors.primaryMuscle ? (
                <p
                  id={id('muscle-err')}
                  role="alert"
                  className="m-0 text-footnote text-red-text"
                >
                  {err('primaryMuscle')}
                </p>
              ) : null}
            </div>
            <div className="grid min-w-0 gap-1.5">
              <label
                htmlFor={id('equipment')}
                className="text-subheadline font-medium text-label"
              >
                {m['catalog.editorEquipment']}
              </label>
              <Select
                id={id('equipment')}
                label={m['catalog.editorEquipment']}
                placeholder={m['s93.ex.choose']}
                closeLabel={m['auth.close']}
                dir={dir}
                disabled={saving}
                value={draft.equipment}
                invalid={Boolean(errors.equipment)}
                describedBy={errors.equipment ? id('equipment-err') : undefined}
                onChange={(value) => change('equipment', value, 'equipment')}
                data={EQUIPMENT_CODES.map((code) => ({
                  value: code,
                  label: label('equipment', code),
                }))}
              />
              {errors.equipment ? (
                <p
                  id={id('equipment-err')}
                  role="alert"
                  className="m-0 text-footnote text-red-text"
                >
                  {err('equipment')}
                </p>
              ) : null}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-subheadline text-label-secondary">
              {m['catalog.editorSecondaryMuscles']}
            </span>
            <ul
              aria-label={m['catalog.editorSecondaryMuscles']}
              className="m-0 flex list-none flex-wrap gap-2 p-0"
            >
              {MUSCLE_GROUP_CODES.filter(
                (code) => code !== draft.primaryMuscle,
              ).map((code) => {
                const on = draft.secondaryMuscles.includes(code);
                return (
                  <li key={code}>
                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={on}
                      onClick={() =>
                        change(
                          'secondaryMuscles',
                          on
                            ? draft.secondaryMuscles.filter((c) => c !== code)
                            : [...draft.secondaryMuscles, code],
                        )
                      }
                      className={`inline-flex min-h-8 items-center rounded-full px-3 text-subheadline transition-colors pointer-coarse:min-h-11 ${on ? 'bg-tint-fill text-on-tint' : 'bg-fill-tertiary text-label hover:bg-fill-secondary'}`}
                    >
                      {label('muscle', code)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </FormSection>

        <FormSection
          title={m['s93.ex.sectionDetails']}
          hint={m['s93.ex.sectionDetailsHint']}
        >
          <TextArea
            id={id('description')}
            label={m['catalog.editorDescription']}
            value={draft.description}
            disabled={saving}
            error={err('description')}
            onChange={(e) =>
              change('description', e.currentTarget.value, 'description')
            }
          />
          <TextArea
            id={id('notes')}
            label={m['catalog.editorNotes']}
            value={draft.notes}
            disabled={saving}
            error={err('notes')}
            rows={3}
            onChange={(e) => change('notes', e.currentTarget.value, 'notes')}
          />
          <TextField
            id={id('video')}
            label={m['catalog.editorVideo']}
            hint={m['s93.ex.videoHint']}
            type="url"
            dir="ltr"
            inputMode="url"
            placeholder="https://"
            value={draft.videoUrl}
            disabled={saving}
            error={err('videoUrl')}
            onChange={(e) =>
              change('videoUrl', e.currentTarget.value, 'videoUrl')
            }
          />
        </FormSection>

        <FormSection
          title={m['catalog.editorDefaultsTitle']}
          hint={m['catalog.editorDefaultsIntro']}
        >
          <RepsInputs
            m={m}
            ids={{
              value: id('reps'),
              min: id('reps-min'),
              max: id('reps-max'),
            }}
            value={draft}
            disabled={saving}
            errors={{
              value: err('repsValue'),
              min: err('repsMin'),
              max: err('repsMax'),
            }}
            onChange={(patch) => {
              setDraft((previous) => ({ ...previous, ...patch }));
              setErrors((previous) => {
                const copy = { ...previous };
                delete copy.repsValue;
                delete copy.repsMin;
                delete copy.repsMax;
                return copy;
              });
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={id('rest')}
              label={m['catalog.editorRest']}
              hint={m['s93.ex.restHint']}
              inputMode="numeric"
              dir="ltr"
              value={draft.restSeconds}
              disabled={saving}
              error={err('restSeconds')}
              onChange={(e) =>
                change('restSeconds', e.currentTarget.value, 'restSeconds')
              }
            />
            <TextField
              id={id('rir')}
              label={m['catalog.editorRir']}
              hint={m['s93.ex.rirHint']}
              inputMode="numeric"
              dir="ltr"
              value={draft.rir}
              disabled={saving}
              error={err('rir')}
              onChange={(e) => change('rir', e.currentTarget.value, 'rir')}
            />
          </div>
        </FormSection>

        <FormSection
          title={m['catalog.editorAlternatives']}
          hint={m['catalog.editorAlternativesHint']}
        >
          <AlternativesPicker
            id={id('alt')}
            locale={locale}
            workspaceId={workspaceId}
            value={draft.alternativeExerciseIds}
            disabled={saving}
            onChange={(next) =>
              change('alternativeExerciseIds', next, 'alternatives')
            }
            initialOptions={alternatives}
            initialCursor={alternativesNextCursor}
            initialFailed={initialAlternativesFailed}
            error={err('alternatives')}
          />
        </FormSection>

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--separator)] bg-background px-4 py-3 md:-mx-5 md:px-5">
          <Link
            href={library}
            aria-disabled={saving || undefined}
            className={buttonVariants({ variant: 'gray', size: 'lg' })}
          >
            {m['dialog.cancel']}
          </Link>
          <LoadingButton
            buttonRef={submitButtonRef}
            className="data-[loading-state=error]:bg-[var(--destructive-fill)]"
            disabled={saving}
            pendingLabel={m['catalog.editorSaving']}
            successLabel={m['s93.ex.saved']}
            errorLabel={m['s93.ex.tryAgain']}
            onAction={submit}
          >
            {scope === 'workspace'
              ? m['catalog.editorSaveWorkspace']
              : m['catalog.editorSave']}
          </LoadingButton>
        </div>
      </form>
    </ExerciseLibraryFrame>
  );
}
