'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { publishWorkoutPlanAction } from '../../app/(app)/plans/publish-actions';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  addWorkoutItem,
  type WorkoutDocumentV1,
} from '../../lib/workout-planner/document';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { ToastSave } from '../ui/ToastSave';
import { WorkoutPlanBuilder } from './WorkoutPlanBuilder';
import { DraftPublishBar, type DraftSaveError } from './DraftPublishBar';
import type { WorkoutLabExercise } from './workout-lab-catalog';
import {
  saveWorkoutLabDraft,
  writeWorkoutLabTemplate,
} from './workout-lab-actions';

type Mode =
  | { kind: 'client'; planId: string; version: number; published: number }
  | {
      kind: 'template';
      workspaceId: string;
      id?: string;
      version?: number;
      title?: string;
    };

export function WorkoutLab({
  initial,
  exercises,
  mode,
  locale,
}: {
  initial: WorkoutDocumentV1;
  exercises: WorkoutLabExercise[] | null;
  mode: Mode;
  locale: Locale;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const [document, setDocument] = useState(initial);
  const [last, setLast] = useState(initial);
  const [dayId, setDay] = useState('');
  const [exerciseId, setExercise] = useState('');
  const [title, setTitle] = useState(
    mode.kind === 'template' ? (mode.title ?? '') : '',
  );
  const [savedTitle, setSavedTitle] = useState(title);
  const [template, setTemplate] = useState(
    mode.kind === 'template' ? { id: mode.id, version: mode.version } : null,
  );
  const [published, setPublished] = useState(
    mode.kind === 'client' ? mode.published : 0,
  );
  const [feedback, setFeedback] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<DraftSaveError>('none');
  const [changeError, setChangeError] = useState(false);
  const busyRef = useRef(false);
  const version = useRef(mode.version ?? 0);
  const pendingKey = useRef<{
    snapshot: WorkoutDocumentV1;
    title: string;
    key: string;
  } | null>(null);
  const dirty = document !== last || title !== savedTitle;
  const clientPlanId = mode.kind === 'client' ? mode.planId : null;
  const dayOptions = document.days.flatMap((day, i) =>
    day.kind !== 'session'
      ? []
      : [
          {
            value: day.id,
            label:
              (typeof day.title === 'string' && day.title.trim()) ||
              `${m['wo.page']} ${i + 1}`,
          },
        ],
  );
  const activeDay =
    dayOptions.find(({ value }) => value === dayId) ?? dayOptions[0];
  const picked = exercises?.find(({ value }) => value === exerciseId);

  const saveClient = useCallback(
    async (intent: 'autosave' | 'save_draft') => {
      if (!clientPlanId || busyRef.current || !dirty || error === 'conflict')
        return;
      busyRef.current = true;
      setBusy(true);
      const snapshot = document;
      const current = pendingKey.current;
      const key =
        current?.snapshot === snapshot ? current.key : crypto.randomUUID();
      pendingKey.current = { snapshot, title: '', key };
      try {
        const result = await saveWorkoutLabDraft({
          planId: clientPlanId,
          expectedDraftVersion: version.current,
          content: { kind: 'workout', schemaVersion: 1, document: snapshot },
          operationKey: key,
          intent,
        });
        if (result.status === 'ok') {
          version.current = result.receipt.draftVersion;
          pendingKey.current = null;
          setLast(snapshot);
          setSaved(true);
          setError('none');
        } else
          setError(result.status === 'stale_version' ? 'conflict' : 'failed');
      } catch {
        setError('failed');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [clientPlanId, dirty, document, error],
  );

  useEffect(() => {
    if (!clientPlanId || !dirty || busy || publishing || error !== 'none')
      return;
    const timer = window.setTimeout(() => void saveClient('autosave'), 600);
    return () => window.clearTimeout(timer);
  }, [clientPlanId, dirty, busy, publishing, error, saveClient]);

  useEffect(() => {
    if (!dirty && !busy && !publishing) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty, busy, publishing]);

  async function publish() {
    if (!clientPlanId || dirty || busyRef.current || error === 'conflict')
      return;
    busyRef.current = true;
    setPublishing(true);
    setFeedback(false);
    try {
      const result = await publishWorkoutPlanAction({
        planId: clientPlanId,
        expectedDraftVersion: version.current,
        expectedPublishedRevision: published,
        operationKey: crypto.randomUUID(),
      });
      if (result.status === 'ok') {
        setPublished(result.receipt.revisionNumber);
        setFeedback(true);
        router.refresh();
      } else
        setError(result.status === 'stale_version' ? 'conflict' : 'failed');
    } catch {
      setError('failed');
    } finally {
      busyRef.current = false;
      setPublishing(false);
    }
  }

  async function saveTemplate() {
    if (mode.kind !== 'template' || busyRef.current || error === 'conflict')
      return;
    if (!title.trim()) {
      setError('failed');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFeedback(false);
    const current = pendingKey.current;
    const key =
      current?.snapshot === document && current.title === title
        ? current.key
        : crypto.randomUUID();
    pendingKey.current = { snapshot: document, title, key };
    try {
      const result = await writeWorkoutLabTemplate({
        workspaceId: mode.workspaceId,
        templateId: template?.id,
        version: template?.version,
        title,
        document,
        operationKey: key,
      });
      if (result.status === 'ok') {
        setTemplate({ id: result.id, version: result.version });
        pendingKey.current = null;
        setLast(document);
        setSavedTitle(title);
        setError('none');
        setFeedback(true);
        router.replace(
          `/exercise-library?workspace=${mode.workspaceId}&tab=templates&template=${result.id}`,
          { scroll: false },
        );
      } else
        setError(result.status === 'stale_version' ? 'conflict' : 'failed');
    } catch {
      setError('failed');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-5">
      {mode.kind === 'template' && (
        <Field
          label={m['staff.clientDetails.templateName']}
          inputProps={{
            value: title,
            maxLength: 200,
            onChange: (event) => setTitle(event.currentTarget.value),
          }}
        />
      )}
      <WorkoutPlanBuilder
        document={document}
        locale={locale}
        onChange={(next) => {
          setDocument(next);
          setFeedback(false);
          setChangeError(false);
        }}
        onError={() => setChangeError(true)}
        readOnly={publishing}
      />
      {activeDay &&
        (exercises?.length ? (
          <div className="grid gap-3 rounded-xl border border-input bg-card p-4">
            <Select
              label={m['staff.clientDetails.addExercise']}
              closeLabel={m['registration.close']}
              data={dayOptions}
              value={activeDay.value}
              onChange={setDay}
              dir={dirFor(locale)}
            />
            <Select
              label={m['catalog.exerciseKind']}
              closeLabel={m['registration.close']}
              data={exercises}
              value={exerciseId}
              onChange={setExercise}
              dir={dirFor(locale)}
            />
            <Button
              variant="secondary"
              disabled={!picked || publishing}
              onClick={() => {
                if (!picked) return;
                try {
                  setDocument(
                    addWorkoutItem(document, activeDay.value, {
                      id: crypto.randomUUID(),
                      exercise: picked.reference,
                      name: picked.label,
                      alternatives: [],
                      sets: [],
                    }),
                  );
                  setChangeError(false);
                } catch {
                  setChangeError(true);
                }
              }}
            >
              {m['staff.clientDetails.addExercise']}
            </Button>
          </div>
        ) : (
          <p>{m[exercises ? 'states.noResults.title' : 'wo.unavailable']}</p>
        ))}
      {changeError && <p role="alert">{m['states.error.description']}</p>}
      {mode.kind === 'client' ? (
        <DraftPublishBar
          locale={locale}
          saving={busy}
          dirty={dirty}
          lastSaved={saved ? 'all' : 'none'}
          saveError={error}
          publishing={publishing}
          canPublish={
            !dirty &&
            document.days.some((day) => day.items.length > 0) &&
            error === 'none'
          }
          onSaveDraft={() => void saveClient('save_draft')}
          onPublish={() => void publish()}
          onReload={() => window.location.reload()}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            loading={busy}
            disabled={error === 'conflict'}
            onClick={() => void saveTemplate()}
          >
            {m['staff.clientDetails.saveTemplate']}
          </Button>
          {template?.version && (
            <span>
              {m['templates.version']} <bdi>{template.version}</bdi>
            </span>
          )}
          {error !== 'none' && (
            <p role="alert">
              {
                m[
                  error === 'conflict'
                    ? 'forms.conflictBody'
                    : 'forms.saveFailed'
                ]
              }
            </p>
          )}
        </div>
      )}
      {feedback && (
        <ToastSave state="success" successText={m['toast.success']} />
      )}
    </div>
  );
}
