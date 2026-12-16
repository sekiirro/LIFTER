'use client';

/*
 * Workspace exercise video (P17W, W9 from scratch; spec 016 FR-014 / S36-PO-2). Pick a workspace, pick a global exercise, then
 * edit that workspace's video mapping (https URL from the approved hosts and/or a workspace-only note). The workspace video takes
 * precedence over the global one; it never changes Global or another workspace. State machine unchanged from the previous flow:
 * a stale async load is discarded (sequence guard), switching workspace clears the exercise, one operation key per draft.
 */
import { Check, Dumbbell, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import {
  loadWorkspaceVideoVariationsAction,
  saveVideoVariationAction,
} from '../../app/(dashboard)/catalog-variations/actions';
import { MAX_CATALOG_NOTE_LENGTH } from '../../lib/catalog/schemas';
import {
  validateVideoVariationDraft,
  type VideoVariationDraft,
  type VideoVariationErrors,
} from '../../lib/catalog/video-variation';
import type { Locale } from '../../lib/design/preferences';
import { dirFor } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { detailHref, fill, fmtNumber } from '../../lib/exercise-library/model';
import { buttonVariants } from '../ds/Button';
import { TextField } from '../ds/TextField';
import { Alert } from '../ui/Alert';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '../ui/Item';
import { LoadingButton } from '../ui/LoadingButton';
import { Select } from '../ui/Select';
import { ExerciseLibraryFrame } from './ExerciseLibraryFrame';
import { TextArea } from './ExerciseFields';

type Mapping = VideoVariationDraft & { version: number };
type Phase = 'ready' | 'loading' | 'error';

export function VideoVariationsView({
  locale,
  workspaces,
  exercises,
  initialWorkspaceId,
}: {
  locale: Locale;
  workspaces: readonly { id: string; label: string }[];
  exercises: readonly { id: string; label: string; searchText?: string }[];
  initialWorkspaceId: string;
}) {
  const m = getMessages(locale);
  const dir = dirFor(locale);
  const [workspaceId, setWorkspaceId] = useState(initialWorkspaceId);
  const [exerciseId, setExerciseId] = useState('');
  const [filter, setFilter] = useState('');
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [note, setNote] = useState('');
  const [phase, setPhase] = useState<Phase>('ready');
  const [saving, setSaving] = useState(false);
  const [savedScope, setSavedScope] = useState<string | null>(null);
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const [errors, setErrors] = useState<VideoVariationErrors>({});
  const key = useRef<{ fingerprint: string; value: string } | null>(null);
  const sequence = useRef(0);
  const saveSequence = useRef(0);
  const radioRefs = useRef(new Map<string, HTMLButtonElement>());
  const submitButtonRef = useRef<HTMLButtonElement>(null);

  const currentScopeKey = `${workspaceId}:${exerciseId}`;
  const saved = savedScope === currentScopeKey;
  const saveFailed = failedScope === currentScopeKey;
  const busy = phase === 'loading' || saving;

  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return needle
      ? exercises.filter((item) =>
          (item.searchText ?? item.label).toLowerCase().includes(needle),
        )
      : exercises;
  }, [exercises, filter]);
  const selected = exercises.find((item) => item.id === exerciseId);

  function fillFrom(next: Mapping | null) {
    setMapping(next);
    setVideoUrl(next?.videoUrl ?? '');
    setNote(next?.note ?? '');
  }

  function chooseWorkspace(next: string) {
    if (saving) return;
    sequence.current += 1;
    saveSequence.current += 1;
    setWorkspaceId(next);
    setExerciseId('');
    fillFrom(null);
    setSavedScope(null);
    setFailedScope(null);
    setErrors({});
    setPhase('ready');
  }

  async function chooseExercise(next: string) {
    if (saving) return;
    const mine = ++sequence.current;
    saveSequence.current += 1;
    setExerciseId(next);
    fillFrom(null);
    setSavedScope(null);
    setFailedScope(null);
    setErrors({});
    setPhase('loading');
    try {
      const result = await loadWorkspaceVideoVariationsAction(
        workspaceId,
        next,
      );
      if (mine !== sequence.current) return;
      if (result.status !== 'ok') {
        setExerciseId('');
        return setPhase('error');
      }
      fillFrom(result.data[0] ?? null);
      setPhase('ready');
    } catch {
      if (mine !== sequence.current) return;
      setExerciseId('');
      setPhase('error');
    }
  }

  async function save() {
    if (saving || phase === 'loading') return;
    const scopeKey = `${workspaceId}:${exerciseId}`;
    const mySave = ++saveSequence.current;
    const mySeq = sequence.current;
    setSavedScope(null);
    setFailedScope(null);
    const draft: VideoVariationDraft = {
      workspaceId,
      exerciseId,
      videoUrl,
      note,
    };
    const next = validateVideoVariationDraft(draft);
    setErrors(next);
    if (Object.keys(next).length) throw new Error('invalid');
    const expected = mapping?.version ?? null;
    const fingerprint = JSON.stringify([draft, expected]);
    if (!key.current || key.current.fingerprint !== fingerprint)
      key.current = { fingerprint, value: crypto.randomUUID() };
    setSaving(true);
    let result;
    try {
      result = await saveVideoVariationAction(
        draft,
        expected,
        key.current.value,
      );
    } catch {
      if (mySave === saveSequence.current && mySeq === sequence.current) {
        setFailedScope(scopeKey);
      }
      throw new Error('save_failed');
    } finally {
      if (mySave === saveSequence.current) {
        setSaving(false);
      }
    }
    if (mySave !== saveSequence.current || mySeq !== sequence.current) return;
    if (result.status !== 'ok') {
      setFailedScope(scopeKey);
      throw new Error('save_failed');
    }
    key.current = null;
    setSavedScope(scopeKey);
    setMapping({ ...draft, version: expected === null ? 1 : expected + 1 });
  }

  const urlError =
    errors.videoUrl === 'host'
      ? m['catalog.videoVariationInvalidUrl']
      : undefined;
  const contentError =
    errors.content === 'too_long'
      ? fill(m['catalog.videoVariationNoteTooLong'], {
          amount: fmtNumber(MAX_CATALOG_NOTE_LENGTH, locale),
        })
      : errors.content
        ? m['catalog.videoVariationRequired']
        : undefined;

  return (
    <ExerciseLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={null}
      title={m['catalog.videoVariationTitle']}
      subtitle={m['s93.ex.variationsSubtitle']}
      back={
        <Link
          href={`/exercise-library?workspace=${encodeURIComponent(workspaceId)}`}
          className={`${buttonVariants({ variant: 'plain', size: 'md' })} -ms-2.5 w-fit`}
        >
          {m['s93.ex.back']}
        </Link>
      }
    >
      <div
        className="grid max-w-2xl min-w-0 gap-8"
        data-testid="video-variations"
      >
        <div className="max-w-md">
          <Select
            label={m['catalog.videoVariationWorkspace']}
            closeLabel={m['auth.close']}
            dir={dir}
            disabled={saving}
            value={workspaceId}
            onChange={chooseWorkspace}
            data={workspaces.map((ws) => ({
              value: ws.id,
              label: ws.label,
              labelNode: <bdi>{ws.label}</bdi>,
            }))}
          />
        </div>

        <section aria-labelledby="vv-exercise" className="grid gap-3">
          <h2 id="vv-exercise" className="m-0 text-headline text-label">
            {m['catalog.videoVariationExercise']}
          </h2>
          <TextField
            type="search"
            label={m['s93.ex.search']}
            placeholder={m['s93.ex.searchPlaceholder']}
            value={filter}
            autoComplete="off"
            onChange={(event) => setFilter(event.currentTarget.value)}
            start={
              <Search
                aria-hidden
                className="size-4 shrink-0 text-label-secondary"
              />
            }
          />
          {errors.exerciseId ? (
            <p role="alert" className="m-0 text-footnote text-red-text">
              {m['catalog.videoVariationExerciseRequired']}
            </p>
          ) : null}
          <div
            role="radiogroup"
            aria-labelledby="vv-exercise"
            className="max-h-72 overflow-y-auto rounded-xl bg-fill-quaternary/50 p-1"
            onKeyDown={(event) => {
              if (!shown.length || busy) return;
              const currentIndex = shown.findIndex(
                (item) => item.id === exerciseId,
              );
              let nextIndex = -1;
              if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                nextIndex =
                  currentIndex < 0 ? 0 : (currentIndex + 1) % shown.length;
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                nextIndex =
                  currentIndex <= 0 ? shown.length - 1 : currentIndex - 1;
              } else if (event.key === 'Home') {
                nextIndex = 0;
              } else if (event.key === 'End') {
                nextIndex = shown.length - 1;
              }
              if (nextIndex >= 0) {
                event.preventDefault();
                const target = shown[nextIndex]!;
                radioRefs.current.get(target.id)?.focus();
                void chooseExercise(target.id);
              }
            }}
          >
            <ItemGroup aria-label={m['catalog.videoVariationExercise']}>
              {shown.length === 0 ? (
                <li className="px-3 py-3 text-subheadline text-label-secondary">
                  {m['states.noResults.title']}
                </li>
              ) : null}
              {shown.map((item, index) => {
                const on = item.id === exerciseId;
                const tabStop = on || (!selected && index === 0);
                return (
                  <li key={item.id}>
                    <Item
                      asChild
                      size="sm"
                      className="rounded-lg hover:bg-fill-quaternary"
                    >
                      <button
                        ref={(el) => {
                          if (el) radioRefs.current.set(item.id, el);
                          else radioRefs.current.delete(item.id);
                        }}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-disabled={busy || undefined}
                        tabIndex={tabStop ? 0 : -1}
                        onClick={() => {
                          if (!busy) void chooseExercise(item.id);
                        }}
                        className="w-full text-start aria-disabled:opacity-60 pointer-coarse:min-h-11"
                      >
                        <ItemMedia variant="icon" aria-hidden>
                          {on ? <Check /> : <Dumbbell />}
                        </ItemMedia>
                        <ItemContent className="basis-0">
                          <ItemTitle>
                            <bdi className="[overflow-wrap:anywhere]">
                              {item.label}
                            </bdi>
                          </ItemTitle>
                        </ItemContent>
                      </button>
                    </Item>
                  </li>
                );
              })}
            </ItemGroup>
          </div>
        </section>

        {phase === 'error' ? (
          <Alert tone="error" title={m['catalog.videoVariationUnavailable']} />
        ) : null}

        {selected ? (
          <form
            key={currentScopeKey}
            noValidate
            aria-busy={busy || undefined}
            onSubmit={(event) => {
              event.preventDefault();
              submitButtonRef.current?.click();
            }}
            className="grid gap-4 border-t border-[var(--separator)] pt-6"
          >
            <div className="grid gap-1">
              <h2 className="m-0 text-headline text-label">
                <bdi>{selected.label}</bdi>
              </h2>
              <p className="m-0 text-footnote text-label-secondary">
                {mapping
                  ? fill(m['s93.ex.variationVersion'], {
                      version: fmtNumber(mapping.version, locale),
                    })
                  : m['s93.ex.variationNone']}
              </p>
            </div>
            {saved ? (
              <Alert tone="success" title={m['catalog.videoVariationSaved']} />
            ) : null}
            {saveFailed ? (
              <Alert
                tone="error"
                title={m['catalog.videoVariationUnavailable']}
              />
            ) : null}
            <TextField
              label={m['catalog.videoVariationUrl']}
              hint={m['s93.ex.videoHint']}
              type="url"
              dir="ltr"
              inputMode="url"
              placeholder="https://"
              value={videoUrl}
              disabled={busy}
              error={urlError}
              onChange={(event) => {
                setVideoUrl(event.currentTarget.value);
                setSavedScope(null);
                setErrors((previous) => ({
                  ...previous,
                  videoUrl: undefined,
                  content: undefined,
                }));
              }}
            />
            <TextArea
              label={m['catalog.videoVariationNote']}
              value={note}
              rows={3}
              disabled={busy}
              error={contentError}
              onChange={(event) => {
                setNote(event.currentTarget.value);
                setSavedScope(null);
                setErrors((previous) => ({ ...previous, content: undefined }));
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <LoadingButton
                buttonRef={submitButtonRef}
                className="data-[loading-state=error]:bg-[var(--destructive-fill)]"
                disabled={busy}
                pendingLabel={m['catalog.videoVariationSaving']}
                successLabel={m['s93.ex.saved']}
                errorLabel={m['s93.ex.tryAgain']}
                onAction={save}
              >
                {m['catalog.videoVariationSave']}
              </LoadingButton>
              {mapping ? (
                <Link
                  href={detailHref(exerciseId, { workspaceId })}
                  className={buttonVariants({ variant: 'gray', size: 'lg' })}
                >
                  {m['s93.ex.openExercise']}
                </Link>
              ) : null}
            </div>
          </form>
        ) : null}
      </div>
    </ExerciseLibraryFrame>
  );
}
