'use client';

/*
 * Customize for this workspace (P17W, W9 from scratch; spec 016 FR-003 / FR-036, US2 sc.2). The eight FR-003 fields each show
 * their source (Inherited from Global | Customized) and a per-field "Reset to Global" for customized fields. Only dirty fields
 * are written (`buildOverrideRequest`), one operation key per request signature (idempotent retry), stale versions fail
 * closed (nothing claimed saved). Empty alternatives is a valid save, not a reset. Actions and validation are unchanged.
 */
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useSyncExternalStore } from 'react';
import {
  resetExerciseOverrideFieldAction,
  saveExerciseOverrideAction,
} from '../../app/(app)/exercise-library/actions';
import type { ExerciseAlternativeOption } from '../../lib/catalog/exercise-editor';
import {
  buildOverrideRequest,
  overrideDraftFromExercise,
  validateOverrideDraft,
  type OverrideDraft,
  type OverrideErrors,
  type OverrideField,
  type OverrideFieldSource,
} from '../../lib/catalog/exercise-override';
import type { NormalizedExercise } from '../../lib/catalog/schemas';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { Button } from '../ds/Button';
import { StatusPill } from '../ds/StatusPill';
import { TextField } from '../ds/TextField';
import { Alert } from '../ui/Alert';
import { LoadingButton } from '../ui/LoadingButton';
import { AlternativesPicker } from './AlternativesPicker';
import {
  errorMessage,
  FormSection,
  RepsInputs,
  TextArea,
} from './ExerciseFields';

const subscribeNever = () => () => {};

export function ExerciseOverridePanel({
  locale,
  workspaceId,
  exerciseId,
  expectedVersion,
  exercise,
  sources,
  alternatives,
  nextCursor,
  initialAlternativesFailed = false,
}: {
  locale: Locale;
  workspaceId: string;
  exerciseId: string;
  expectedVersion: number;
  exercise: NormalizedExercise;
  sources: Record<OverrideField, OverrideFieldSource>;
  alternatives: readonly ExerciseAlternativeOption[];
  nextCursor: string | null;
  initialAlternativesFailed?: boolean;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const base = useId();
  const id = (suffix: string) => `${base}-${suffix}`;
  const [draft, setDraft] = useState<OverrideDraft>(() =>
    overrideDraftFromExercise(exercise),
  );
  const [dirty, setDirty] = useState<ReadonlySet<OverrideField>>(new Set());
  const [errors, setErrors] = useState<OverrideErrors>({});
  const [busy, setBusy] = useState<null | OverrideField>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const keys = useRef(new Map<string, string>());
  const submitButtonRef = useRef<HTMLButtonElement>(null);

  function keyFor(signature: string) {
    let key = keys.current.get(signature);
    if (!key) {
      key = crypto.randomUUID();
      keys.current.set(signature, key);
    }
    return key;
  }
  function patch(update: Partial<OverrideDraft>, field: OverrideField) {
    setDraft((previous) => ({ ...previous, ...update }));
    setDirty((previous) => new Set(previous).add(field));
    setErrors((previous) => {
      const copy = { ...previous };
      delete copy[field];
      return copy;
    });
  }
  const err = (field: OverrideField) => errorMessage(errors[field], m);

  async function save() {
    if (saving || busy !== null) return;
    setFailed(false);
    if (dirty.size === 0) return;
    const next = validateOverrideDraft(draft, dirty, exerciseId);
    setErrors(next);
    if (Object.keys(next).length) throw new Error('invalid');
    const request = buildOverrideRequest(draft, dirty);
    if (!request) return;
    const signature = JSON.stringify([
      'save',
      workspaceId,
      exerciseId,
      expectedVersion,
      request,
    ]);
    setSaving(true);
    let result;
    try {
      result = await saveExerciseOverrideAction({
        workspaceId,
        exerciseId,
        expectedVersion,
        operationKey: keyFor(signature),
        request,
      });
    } catch {
      setFailed(true);
      throw new Error('save_failed');
    } finally {
      setSaving(false);
    }
    if (result.status === 'ok') {
      keys.current.delete(signature);
      router.refresh();
      return;
    }
    setFailed(true);
    throw new Error('save_failed');
  }

  async function reset(field: OverrideField) {
    if (saving || busy || dirty.size > 0) return;
    setFailed(false);
    setBusy(field);
    const signature = JSON.stringify([
      'reset',
      workspaceId,
      exerciseId,
      expectedVersion,
      field,
    ]);
    try {
      const result = await resetExerciseOverrideFieldAction({
        workspaceId,
        exerciseId,
        expectedVersion,
        operationKey: keyFor(signature),
        field,
      });
      if (result.status === 'ok') {
        keys.current.delete(signature);
        router.refresh();
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  const aside = (field: OverrideField, label: string) => (
    <span className="flex shrink-0 items-center gap-2">
      <StatusPill tone={sources[field] === 'override' ? 'blue' : 'gray'}>
        {sources[field] === 'override'
          ? m['catalog.overrideCustomized']
          : m['catalog.overrideInherited']}
      </StatusPill>
      {sources[field] === 'override' ? (
        <Button
          type="button"
          variant="plain"
          size="sm"
          disabled={busy !== null || dirty.size > 0}
          aria-label={`${m['catalog.overrideReset']}: ${label}`}
          onClick={() => void reset(field)}
        >
          {busy === field ? m['s93.ex.resetting'] : m['catalog.overrideReset']}
        </Button>
      ) : null}
    </span>
  );
  // Text fields stay disabled until hydration: a pre-hydration edit is otherwise
  // merged with the server-rendered textarea text (typed value + Global description).
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const disabled = busy !== null || saving;
  const textDisabled = disabled || !hydrated;

  return (
    <section
      id="customize"
      aria-labelledby={id('title')}
      data-testid="exercise-override-editor"
      className="grid min-w-0 scroll-mt-6 gap-6 border-t border-[var(--separator)] pt-8"
    >
      <header className="grid max-w-2xl gap-1">
        <h2 id={id('title')} className="m-0 text-title-3 text-label">
          {m['s93.ex.customize']}
        </h2>
        <p className="m-0 text-subheadline text-label-secondary">
          {m['s93.ex.customizeIntro']}
        </p>
      </header>
      {failed ? (
        <Alert tone="error" title={m['catalog.editorStatusError']}>
          <p className="m-0 pt-1 text-subheadline">
            {m['s93.ex.customizeFailed']}
          </p>
        </Alert>
      ) : null}
      <form
        noValidate
        aria-busy={disabled || undefined}
        onSubmit={(event) => {
          event.preventDefault();
          submitButtonRef.current?.click();
        }}
        className="grid max-w-2xl min-w-0 gap-8"
      >
        <FormSection
          title={m['s93.ex.sectionNames']}
          aside={aside('name', m['s93.ex.sectionNames'])}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={id('name-en')}
              label={m['catalog.editorNameEn']}
              value={draft.names.en}
              dir="ltr"
              lang="en"
              maxLength={200}
              disabled={textDisabled}
              error={err('name')}
              onChange={(e) =>
                patch(
                  { names: { ...draft.names, en: e.currentTarget.value } },
                  'name',
                )
              }
            />
            <TextField
              id={id('name-ar')}
              label={m['catalog.editorNameAr']}
              value={draft.names.ar}
              dir="rtl"
              lang="ar"
              maxLength={200}
              disabled={textDisabled}
              onChange={(e) =>
                patch(
                  { names: { ...draft.names, ar: e.currentTarget.value } },
                  'name',
                )
              }
            />
          </div>
        </FormSection>
        <FormSection
          title={m['catalog.editorDescription']}
          aside={aside('description', m['catalog.editorDescription'])}
        >
          <TextArea
            id={id('description')}
            label={m['catalog.editorDescription']}
            value={draft.description}
            disabled={textDisabled}
            error={err('description')}
            onChange={(e) =>
              patch({ description: e.currentTarget.value }, 'description')
            }
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorNotes']}
          aside={aside('notes', m['catalog.editorNotes'])}
        >
          <TextArea
            id={id('notes')}
            label={m['catalog.editorNotes']}
            value={draft.notes}
            rows={3}
            disabled={textDisabled}
            error={err('notes')}
            onChange={(e) => patch({ notes: e.currentTarget.value }, 'notes')}
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorVideo']}
          aside={aside('video', m['catalog.editorVideo'])}
        >
          <TextField
            id={id('video')}
            label={m['catalog.editorVideo']}
            hint={m['s93.ex.videoHint']}
            type="url"
            dir="ltr"
            inputMode="url"
            placeholder="https://"
            value={draft.videoUrl}
            disabled={textDisabled}
            error={err('video')}
            onChange={(e) =>
              patch({ videoUrl: e.currentTarget.value }, 'video')
            }
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorAlternatives']}
          hint={m['catalog.editorAlternativesHint']}
          aside={aside('alternatives', m['catalog.editorAlternatives'])}
        >
          <AlternativesPicker
            id={id('alt')}
            locale={locale}
            workspaceId={workspaceId}
            excludeId={exerciseId}
            value={draft.alternativeExerciseIds}
            onChange={(next) =>
              patch({ alternativeExerciseIds: next }, 'alternatives')
            }
            initialOptions={alternatives}
            initialCursor={nextCursor}
            initialFailed={initialAlternativesFailed}
            disabled={disabled}
            error={err('alternatives')}
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorReps']}
          aside={aside('default_reps', m['catalog.editorReps'])}
        >
          <RepsInputs
            m={m}
            ids={{
              value: id('reps'),
              min: id('reps-min'),
              max: id('reps-max'),
            }}
            value={draft}
            disabled={disabled}
            errors={{
              value: err('default_reps'),
              min: err('default_reps'),
            }}
            onChange={(update) => patch(update, 'default_reps')}
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorRest']}
          aside={aside('default_rest_time', m['catalog.editorRest'])}
        >
          <TextField
            id={id('rest')}
            label={m['catalog.editorRest']}
            hint={m['s93.ex.restHint']}
            inputMode="numeric"
            dir="ltr"
            value={draft.restSeconds}
            disabled={textDisabled}
            error={err('default_rest_time')}
            className="max-w-48"
            onChange={(e) =>
              patch({ restSeconds: e.currentTarget.value }, 'default_rest_time')
            }
          />
        </FormSection>
        <FormSection
          title={m['catalog.editorRir']}
          aside={aside('default_rir', m['catalog.editorRir'])}
        >
          <TextField
            id={id('rir')}
            label={m['catalog.editorRir']}
            hint={m['s93.ex.rirHint']}
            inputMode="numeric"
            dir="ltr"
            value={draft.rir}
            disabled={textDisabled}
            error={err('default_rir')}
            className="max-w-48"
            onChange={(e) =>
              patch({ rir: e.currentTarget.value }, 'default_rir')
            }
          />
        </FormSection>
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--separator)] bg-background px-4 py-3 md:-mx-5 md:px-5">
          <span
            role="status"
            aria-live="polite"
            className="me-auto text-footnote text-label-secondary"
          >
            {dirty.size ? m['s93.ex.unsaved'] : ''}
          </span>
          <LoadingButton
            buttonRef={submitButtonRef}
            className="data-[loading-state=error]:bg-[var(--destructive-fill)]"
            disabled={dirty.size === 0 || disabled}
            pendingLabel={m['catalog.editorSaving']}
            successLabel={m['s93.ex.saved']}
            errorLabel={m['s93.ex.tryAgain']}
            onAction={save}
          >
            {m['catalog.editorSaveWorkspace']}
          </LoadingButton>
        </div>
      </form>
    </section>
  );
}
