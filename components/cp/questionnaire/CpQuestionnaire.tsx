'use client';

/**
 * P5-1 Client intake questionnaire (Client Portal view).
 *
 * PROVENANCE: the state machine below (answers, progression, autosave with
 * retry/backoff, conflict reload, submit/correct, CR-007/CR-008 fixes) is
 * copied VERBATIM from components/forms/QuestionFlow.tsx lines 144-677 at
 * worktree HEAD a105cff1 + PO edits. QuestionFlow is shared with the WO
 * studio preview and carries a PO edit, so it is not restyled in place
 * (DESIGN-DECISIONS D-FORM-1). Any fix to that logic must be mirrored here.
 * Controls are the exported QuestionControl, restyled by scoped CSS only.
 * Contract kept for e2e: h1 = forms.title, question h2s, Previous/Next are
 * the first two buttons, success announced in a status region.
 */
import { AnimatePresence, motion } from 'motion/react';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CloudOff,
  LoaderCircle,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { evaluateProgression } from '../../../lib/forms/progression';
import {
  answersForClientProgression,
  answersForBudgetSelection,
  applicableClientAnswers,
  setClientAnswer,
} from '../../../lib/forms/client-answer-state';
import { validateAnswerSet } from '../../../lib/forms/validation';
import type {
  FormAnswer,
  FormAnswerSet,
  FormQuestion,
} from '../../../lib/forms/validation';
import { getMessages } from '../../../lib/i18n';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import {
  nextAutosaveRetryDelay,
  scheduleDraftAutosave,
  withAutosaveTimeout,
} from '../../../lib/forms/autosave-timing';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { Bidi } from '../../ui/Bidi';
import {
  CorrectionHistory,
  type AnswerHistoryEntry,
} from '../../forms/CorrectionHistory';
import {
  QuestionControl,
  shouldAutoAdvanceAfterAnswer,
  type AnswerChangeMeta,
  type FormsClientAdapter,
  type LabeledQuestion,
} from '../../forms/QuestionFlow';
import { CpButton } from '../core/CpButton';
import { spring } from '../core/motion';
import styles from './CpQuestionnaire.module.css';

type Props = {
  locale: Locale;
  formTitle?: { en: string; ar: string };
  sections?: readonly { id: string; title: { en: string; ar: string } }[];
  questions: readonly LabeledQuestion[];
  adapter: FormsClientAdapter;
  assignmentId: string;
  initialAnswers?: FormAnswerSet;
  profileValues?: Readonly<Record<string, string>>;
  initialRevision?: number;
  initialState?:
    'ready' | 'loading' | 'missing-required' | 'submitted' | 'conflict';
  history?: readonly AnswerHistoryEntry[];
  relationshipActive?: boolean;
  /** Journey chrome (wordmark + rail); must not contain buttons (e2e order). */
  header?: ReactNode;
  /** Fired once when a first submission is confirmed by the server (P6-1 hand-off). */
  onSubmitted?: () => void;
  handoffToIntro?: boolean;
};

function progressText(
  template: string,
  current: number,
  total: number,
  locale: Locale,
) {
  return template.split(/(\{current\}|\{total\})/g).map((part, i) =>
    part === '{current}' ? (
      <Bidi key={i} dir="ltr">
        {formatUiNumber(current, locale)}
      </Bidi>
    ) : part === '{total}' ? (
      <Bidi key={i} dir="ltr">
        {formatUiNumber(total, locale)}
      </Bidi>
    ) : (
      part
    ),
  );
}

export function CpQuestionnaire({
  locale,
  formTitle,
  questions,
  adapter,
  assignmentId,
  initialAnswers = {},
  profileValues = {},
  initialRevision = 1,
  initialState = 'ready',
  history = [],
  relationshipActive = true,
  header,
  onSubmitted,
  handoffToIntro = false,
}: Props) {
  // ---- BEGIN verbatim QuestionFlow state machine (lines 144-677) ----
  const messages = getMessages(locale);
  const runtimeQuestions = useMemo(
    () =>
      questions.map(
        (question) =>
          Object.fromEntries(
            Object.entries(question).filter(
              ([key]) => key !== 'title' && key !== 'description',
            ),
          ) as unknown as FormQuestion,
      ),
    [questions],
  );
  const [answers, setAnswers] = useState<FormAnswerSet>(() =>
    applicableClientAnswers(runtimeQuestions, initialAnswers),
  );
  const [revision, setRevision] = useState(initialRevision);
  const [state, setState] = useState<
    | 'ready'
    | 'loading'
    | 'missing-required'
    | 'submitted'
    | 'saving'
    | 'saved'
    | 'conflict'
    | 'save-error'
    | 'submitting'
    | 'submit-error'
    | 'invalid-answer'
  >(initialState);
  const [hasSubmitted, setHasSubmitted] = useState(
    initialState === 'submitted',
  );
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const clearingRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const latestAnswers = useRef(answers);
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  const inFlight = useRef(false);
  const pending = useRef(false);
  const conflicted = useRef(initialState === 'conflict');
  // CR-007: a save that failed with a permanent client error ('error'
  // status) must not be re-sent automatically. The flag is cleared when
  // the user changes an answer, when a save succeeds, or when the user
  // presses the explicit retry/save control (persist(true)).
  const permanentSaveErrorRef = useRef(false);
  const wakeRetry = useRef<(() => void) | undefined>(undefined);
  const intentKey = useRef<string | undefined>(undefined);
  const revisionRef = useRef(revision);
  const dirtySince = useRef<number | undefined>(undefined);
  const [questionId, setQuestionId] = useState<string | undefined>(
    () =>
      evaluateProgression({
        questions: runtimeQuestions,
        answers: applicableClientAnswers(runtimeQuestions, initialAnswers),
      }).applicableQuestionIds[0],
  );
  const progression = useMemo(
    () =>
      evaluateProgression({
        questions: runtimeQuestions,
        answers: answersForClientProgression(
          runtimeQuestions,
          applicableClientAnswers(runtimeQuestions, answers),
        ),
        currentQuestionId: questionId,
      }),
    [answers, questionId, runtimeQuestions],
  );
  const current = progression.currentQuestion
    ? (questions.find(({ id }) => id === progression.currentQuestion?.id) ??
      null)
    : null;
  const index = current ? progression.stepQuestionIds.indexOf(current.id) : -1;
  const applicableIds = useMemo(
    () => new Set(progression.applicableQuestionIds),
    [progression.applicableQuestionIds],
  );
  const [localHistory, setLocalHistory] = useState<
    readonly AnswerHistoryEntry[]
  >([]);

  const [removedQuestionIds, setRemovedQuestionIds] = useState<Set<string>>(
    () => new Set(),
  );

  const historyEntries = useMemo(
    () => [...history, ...localHistory],
    [history, localHistory],
  );

  const visibleHistory = useMemo(
    () =>
      historyEntries.map((entry) => ({
        ...entry,
        answers: Object.fromEntries(
          Object.entries(entry.answers).filter(([questionId]) =>
            applicableIds.has(questionId),
          ),
        ),
      })),
    [applicableIds, historyEntries],
  );

  function updateAnswer(
    id: string,
    value: FormAnswer | undefined,
    meta?: AnswerChangeMeta,
  ) {
    if (value === undefined) {
      if (hasSubmitted) {
        setRemovedQuestionIds((prev) => new Set(prev).add(id));
      }
    } else {
      setRemovedQuestionIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    let next = setClientAnswer(
      applicableClientAnswers(runtimeQuestions, answers),
      id,
      value,
    );
    if (id === 'N08' && typeof value === 'string') {
      next = answersForBudgetSelection(next, value);
    }
    const currentAnswers = applicableClientAnswers(runtimeQuestions, next);
    setAnswers(currentAnswers);
    latestAnswers.current = currentAnswers;
    if (inFlight.current) pending.current = true;
    else intentKey.current = crypto.randomUUID();
    if (!dirtyRef.current) dirtySince.current = Date.now();
    dirtyRef.current = true;
    setDirty(true);
    setSaveError(false);
    // The payload changed, so a previously permanent save error no longer
    // blocks autosave: the next automatic save sends the new answers.
    permanentSaveErrorRef.current = false;
    // WCAG 3.2.2: arrow-key browsing of a radiogroup must not change context.
    if (shouldAutoAdvanceAfterAnswer(current?.type) && !meta?.viaArrowKey) {
      const nextProgression = evaluateProgression({
        questions: runtimeQuestions,
        answers: currentAnswers,
        currentQuestionId: id,
      });
      const firstMissing = nextProgression.missingRequiredQuestionIds[0];
      setQuestionId(
        firstMissing === 'N08.foods'
          ? 'N08'
          : (firstMissing ?? (id === 'N08.foods' ? 'N08' : id)),
      );
    } else {
      setQuestionId(id === 'N08.foods' ? 'N08' : id);
    }
    setState('ready');
  }

  async function handleClearAnswer(id: string) {
    if (
      !relationshipActive ||
      locked ||
      clearingRef.current ||
      submittingRef.current
    )
      return;
    const question = runtimeQuestions.find((q) => q.id === id);
    if (question?.required) return;
    clearingRef.current = true;
    setState('submitting');
    try {
      const result = await adapter.correct({
        assignmentId,
        expectedRevision: revisionRef.current,
        answers: {},
        remove: [id],
      });
      if (result.status === 'saved') {
        const nextRevision = result.revision ?? revisionRef.current + 1;
        revisionRef.current = nextRevision;
        setRevision(nextRevision);
        const baseAnswers = {
          ...(historyEntries[historyEntries.length - 1]?.answers ?? {}),
          ...latestAnswers.current,
        };
        const nextAnswers = { ...baseAnswers };
        delete nextAnswers[id];
        setAnswers(nextAnswers);
        latestAnswers.current = nextAnswers;
        setLocalHistory((prev) => [
          ...prev,
          {
            version: nextRevision,
            createdAt: new Date().toISOString(),
            answers: nextAnswers,
          },
        ]);
        setState('submitted');
      } else {
        setState(result.status === 'conflict' ? 'conflict' : 'submit-error');
      }
    } catch {
      setState('submit-error');
    } finally {
      clearingRef.current = false;
    }
  }

  async function persist(force = false) {
    if (conflicted.current) return false;
    // CR-007: after a permanent client error, do not re-send the same
    // payload automatically. Only an explicit retry (force) may try again;
    // an answer change clears the flag in updateAnswer.
    if (permanentSaveErrorRef.current && !force) return false;
    if (inFlight.current) {
      if (wakeRetry.current) wakeRetry.current();
      return false;
    }
    if (!dirtyRef.current && !force) return true;
    inFlight.current = true;
    setSaving(true);
    setSaveError(false);
    setState('saving');
    const snapshot = applicableClientAnswers(
      runtimeQuestions,
      latestAnswers.current,
    );
    const thisIntent = intentKey.current ?? crypto.randomUUID();
    intentKey.current = thisIntent;
    try {
      let retry = 0;
      while (true) {
        setSaving(true);
        let result: Awaited<ReturnType<typeof adapter.saveDraft>>;
        try {
          const operation = adapter.saveDraft({
            assignmentId,
            expectedRevision: revisionRef.current,
            answers: snapshot,
            intentKey: thisIntent,
          });
          result = await withAutosaveTimeout(operation);
        } catch {
          setSaveError(true);
          setState('save-error');
          setSaving(false);
          retry += 1;
          const delay = nextAutosaveRetryDelay(retry);
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              wakeRetry.current = undefined;
              resolve();
            }, delay);
            wakeRetry.current = () => {
              clearTimeout(timer);
              wakeRetry.current = undefined;
              resolve();
            };
          });
          continue;
        }
        if (result.status === 'conflict') {
          conflicted.current = true;
          pending.current = false;
          setState('conflict');
          return false;
        }
        if (result.status === 'saved') {
          setSaveError(false);
          permanentSaveErrorRef.current = false;
          const nextRevision = result.revision ?? revisionRef.current + 1;
          revisionRef.current = nextRevision;
          setRevision(nextRevision);
          const changedDuringSave =
            JSON.stringify(snapshot) !==
            JSON.stringify(
              applicableClientAnswers(runtimeQuestions, latestAnswers.current),
            );
          dirtyRef.current = changedDuringSave;
          setDirty(changedDuringSave);
          if (!changedDuringSave) dirtySince.current = undefined;
          setState(changedDuringSave ? 'ready' : 'saved');
          intentKey.current = changedDuringSave
            ? crypto.randomUUID()
            : undefined;
          return true;
        }
        if (result.status === 'error') {
          setSaveError(true);
          setState('save-error');
          const changedDuringSave =
            JSON.stringify(snapshot) !==
            JSON.stringify(
              applicableClientAnswers(runtimeQuestions, latestAnswers.current),
            );
          if (changedDuringSave) {
            // The user already changed an answer: the pending retry in the
            // finally block must send the new payload, so do not block it.
            intentKey.current = crypto.randomUUID();
          } else {
            // Permanent client error for the current payload: keep the
            // save-error state and stop automatic re-sends of it.
            permanentSaveErrorRef.current = true;
          }
          return false;
        }
        setSaveError(true);
        setState('save-error');
        setSaving(false);
        retry += 1;
        const delay = nextAutosaveRetryDelay(retry);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            wakeRetry.current = undefined;
            resolve();
          }, delay);
          wakeRetry.current = () => {
            clearTimeout(timer);
            wakeRetry.current = undefined;
            resolve();
          };
        });
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
      if (pending.current && !conflicted.current) {
        pending.current = false;
        void saveRef.current();
      }
    }
  }

  useEffect(() => {
    saveRef.current = hasSubmitted ? async () => true : () => persist();
  });

  useEffect(() => {
    if (
      !dirty ||
      state === 'conflict' ||
      state === 'submitted' ||
      state === 'saving' ||
      inFlight.current
    )
      return;
    return scheduleDraftAutosave(
      () => void saveRef.current(),
      dirtySince.current ?? Date.now(),
    );
  }, [answers, dirty, state]);

  useEffect(() => {
    const immediate = () => {
      if (document.visibilityState === 'hidden') void saveRef.current();
    };
    const pagehide = () => void saveRef.current();
    const beforeunload = (event: BeforeUnloadEvent) => {
      if (!dirty && !saving && !saveError) return;
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('visibilitychange', immediate);
    window.addEventListener('pagehide', pagehide);
    window.addEventListener('beforeunload', beforeunload);
    return () => {
      document.removeEventListener('visibilitychange', immediate);
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('beforeunload', beforeunload);
    };
  }, [dirty, saving, saveError]);

  /**
   * CR-008: after a successful submission or correction, re-fetch the
   * submitted record with the existing loader and rebuild the
   * just-appended history entry from the server's authoritative answers
   * and revision. Silent and best-effort: when the loader is absent or
   * the fetch fails, the locally appended entry stays as-is and no error
   * state is shown for the (already successful) submission.
   */
  async function refreshSubmittedHistory(entryVersion: number) {
    const loader = adapter.reloadSubmitted;
    if (!loader) return;
    try {
      const result = await loader({ assignmentId });
      if (result.status !== 'loaded' || result.revision === undefined) return;
      const serverRevision = result.revision;
      const serverAnswers = applicableClientAnswers(
        runtimeQuestions,
        result.answers ?? {},
      );
      setLocalHistory((prev) =>
        prev.map((entry) =>
          entry.version === entryVersion
            ? {
                ...entry,
                version: serverRevision,
                answers: serverAnswers,
              }
            : entry,
        ),
      );
    } catch {
      // Keep the locally appended entry.
    }
  }

  async function reloadLatestDraft() {
    setState('loading');
    try {
      const result = await (hasSubmitted && adapter.reloadSubmitted
        ? adapter.reloadSubmitted({ assignmentId })
        : adapter.reloadDraft({ assignmentId }));
      if (result.status !== 'loaded' || result.revision === undefined) {
        setState('conflict');
        return;
      }
      const latest = applicableClientAnswers(
        runtimeQuestions,
        result.answers ?? {},
      );
      setAnswers(latest);
      latestAnswers.current = latest;
      setRevision(result.revision);
      revisionRef.current = result.revision;
      conflicted.current = false;
      dirtyRef.current = false;
      setDirty(false);
      dirtySince.current = undefined;
      setSaveError(false);
      setQuestionId(undefined);
      setState('ready');
    } catch {
      setState('conflict');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      while (inFlight.current) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      if (conflicted.current) return;
      if (!hasSubmitted && dirtyRef.current && !(await persist())) return;
      const submissionAnswers = applicableClientAnswers(
        runtimeQuestions,
        latestAnswers.current,
      );
      const validation = validateAnswerSet(runtimeQuestions, submissionAnswers);
      if (validation.length > 0) {
        const invalid = validation[0];
        if (invalid?.questionId) setQuestionId(invalid.questionId);
        setState(
          invalid?.code === 'answer_too_long' ? 'invalid-answer' : 'ready',
        );
        return;
      }
      const submissionProgression = evaluateProgression({
        questions: runtimeQuestions,
        answers: answersForClientProgression(
          runtimeQuestions,
          submissionAnswers,
        ),
        currentQuestionId: questionId,
      });
      if (!submissionProgression.complete) {
        setQuestionId(submissionProgression.missingRequiredQuestionIds[0]);
        setState('missing-required');
        return;
      }
      setState('submitting');
      const correctionAnswers = submissionAnswers;
      const result = hasSubmitted
        ? await adapter.correct({
            assignmentId,
            expectedRevision: revisionRef.current,
            answers: correctionAnswers,
            remove: Array.from(removedQuestionIds),
          })
        : await adapter.submit({
            assignmentId,
            expectedRevision: revisionRef.current,
            answers: submissionAnswers,
          });
      if (result.status === 'submitted' || result.status === 'saved') {
        setRemovedQuestionIds(new Set());
        if (
          hasSubmitted &&
          JSON.stringify(correctionAnswers) ===
            JSON.stringify(latestAnswers.current)
        ) {
          dirtyRef.current = false;
          setDirty(false);
          dirtySince.current = undefined;
        }
        setHasSubmitted(true);
        const nextRev = result.revision ?? revisionRef.current + 1;
        revisionRef.current = nextRev;
        setRevision(nextRev);
        setLocalHistory((prev) => [
          ...prev,
          {
            version: nextRev,
            createdAt: new Date().toISOString(),
            answers: hasSubmitted ? correctionAnswers : submissionAnswers,
          },
        ]);
        setState('submitted');
        // S74-R21: the submission is confirmed here — end the submitting
        // phase before the best-effort history refresh. While submitting
        // is true the form stays locked, which disables the history Clear
        // buttons at reduced opacity (3.99:1) and fails axe
        // color-contrast in the submitted state. The refresh is a read,
        // not part of the submission, and must not hold the lock.
        submittingRef.current = false;
        setSubmitting(false);
        // CR-008: refresh the just-appended history entry from the server
        // so the displayed history shows the authoritative answers and
        // revision instead of the client-side guess, without a reload.
        await refreshSubmittedHistory(nextRev);
      } else
        setState(result.status === 'conflict' ? 'conflict' : 'submit-error');
    } catch {
      setState('submit-error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }
  // ---- END verbatim QuestionFlow state machine (lines 144-677) ----

  const t = cpCopy(locale);
  const reduced = usePrefersReducedMotion();
  const submittedOnce = useRef(initialState === 'submitted');
  // Slide direction: derived state updated during render (no refs read in render).
  const [lastIndex, setLastIndex] = useState(index);
  const [direction, setDirection] = useState(1);
  if (index !== lastIndex) {
    setDirection(index > lastIndex ? 1 : -1);
    setLastIndex(index);
  }
  useEffect(() => {
    if (state === 'submitted' && !submittedOnce.current) {
      submittedOnce.current = true;
      onSubmitted?.();
    }
  }, [state, onSubmitted]);

  const submitted = state === 'submitted' && !handoffToIntro;
  const locked = state === 'conflict' || state === 'submitting' || submitting;
  const total = progression.stepQuestionIds.length;
  const ratio = total > 0 ? Math.min(1, (index + 1) / total) : 0;
  const dirX = (locale === 'ar' ? -1 : 1) * direction;
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;
  const Forward = locale === 'ar' ? ArrowLeft : ArrowRight;

  const saveLabel =
    state === 'conflict'
      ? messages['forms.conflictTitle']
      : saving
        ? messages['forms.saving']
        : saveError
          ? messages['forms.saveFailed']
          : dirty
            ? messages['forms.unsaved']
            : state === 'saved'
              ? messages['forms.draftSaved']
              : '';
  const saveTone =
    saveError || state === 'conflict'
      ? 'error'
      : saving
        ? 'busy'
        : dirty
          ? 'dirty'
          : state === 'saved'
            ? 'ok'
            : 'idle';

  if (state === 'loading') {
    return (
      <div className={styles.page}>
        {header}
        <main className={styles.main} aria-busy="true">
          <p role="status" className={styles.loading}>
            <LoaderCircle size={20} className={styles.spin} aria-hidden />
            {messages['forms.loading']}
          </p>
        </main>
      </div>
    );
  }
  if (progression.errors.length > 0) {
    return (
      <div className={styles.page}>
        {header}
        <main className={styles.main}>
          <p role="alert" className={styles.notice} data-tone="error">
            {messages['forms.invalidForm']}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {header}
      <main className={styles.main}>
        <div className={styles.top}>
          <p className={styles.eyebrow}>{t('form.eyebrow')}</p>
          <h1 className={styles.h1}>
            {formTitle?.[locale]?.trim() || messages['forms.title']}
          </h1>
          {!submitted && current ? (
            <div className={styles.progressRow}>
              <div className={styles.bar} aria-hidden>
                <motion.span
                  className={styles.barFill}
                  initial={false}
                  animate={{ scaleX: ratio }}
                  transition={reduced ? { duration: 0 } : spring.calm}
                />
              </div>
              <p className={styles.progress}>
                {progressText(
                  messages['forms.progress'],
                  index + 1,
                  total,
                  locale,
                )}
              </p>
            </div>
          ) : null}
        </div>

        {state === 'conflict' && (
          <div role="status" className={styles.notice} data-tone="warning">
            <strong>{messages['forms.conflictTitle']}</strong>
            <span>{messages['forms.conflictBody']}</span>
          </div>
        )}
        {state === 'missing-required' && (
          <p role="alert" className={styles.notice} data-tone="error">
            {messages['forms.submitMissing']}
          </p>
        )}
        {state === 'submit-error' && (
          <p role="alert" className={styles.notice} data-tone="error">
            {messages['forms.submitFailed']}
          </p>
        )}

        {submitted && (
          <section className={styles.done} aria-labelledby="cpq-done">
            <span className={styles.doneIcon} aria-hidden>
              <Check size={28} strokeWidth={3} />
            </span>
            <p role="status" className={styles.doneStatus}>
              {messages['forms.submitSuccess']}
            </p>
            <h2 id="cpq-done" className={`cp-display ${styles.doneTitle}`}>
              {t('form.doneTitle')}
            </h2>
            <p className={styles.doneBody}>{t('form.doneBody')}</p>
          </section>
        )}

        {!submitted && current && (
          <form className={styles.flow} onSubmit={submit}>
            <AnimatePresence mode="popLayout" initial={false} custom={dirX}>
              <motion.section
                key={current.id}
                custom={dirX}
                aria-label={current.title[locale]}
                className={styles.question}
                initial={
                  reduced
                    ? { opacity: 0 }
                    : { opacity: 0, x: 28 * dirX, filter: 'blur(4px)' }
                }
                animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                exit={
                  reduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        x: -20 * dirX,
                        transition: { duration: 0.15 },
                      }
                }
                transition={spring.ui}
                onBlurCapture={(event) => {
                  const target = event.relatedTarget;
                  const submitAttempt =
                    target instanceof HTMLButtonElement &&
                    target.type === 'submit';
                  if (dirty && !submitAttempt) void saveRef.current();
                }}
              >
                {current.privacy === 'health' && (
                  <p className={styles.health}>
                    {messages['forms.aboutHealthData']}
                  </p>
                )}
                {current.type !== 'shortText' &&
                  current.type !== 'longText' && (
                    <h2 className={styles.title}>{current.title[locale]}</h2>
                  )}
                {current.description &&
                  current.type !== 'shortText' &&
                  current.type !== 'longText' && (
                    <p className={styles.description}>
                      {current.description[locale]}
                    </p>
                  )}
                {current.required && (
                  <p className={styles.required}>
                    {messages['forms.required']}
                  </p>
                )}
                <div className={styles.control}>
                  <QuestionControl
                    question={current}
                    value={answers[current.id]}
                    answers={answers}
                    profileValue={profileValues[current.id]}
                    locale={locale}
                    messages={messages}
                    disabled={locked}
                    onChange={(value, meta) =>
                      updateAnswer(current.id, value, meta)
                    }
                  />
                  {current.id === 'N08' &&
                    progression.applicableQuestionIds.includes('N08.foods') &&
                    questions.find(({ id }) => id === 'N08.foods') && (
                      <QuestionControl
                        question={questions.find(
                          ({ id }) => id === 'N08.foods',
                        )!}
                        value={answers['N08.foods']}
                        answers={answers}
                        profileValue={undefined}
                        locale={locale}
                        messages={messages}
                        disabled={locked}
                        onChange={(value) => updateAnswer('N08.foods', value)}
                      />
                    )}
                </div>
              </motion.section>
            </AnimatePresence>

            <div className={styles.actions}>
              <CpButton
                tone="secondary"
                size="lg"
                className={styles.back}
                disabled={locked || !progression.previousQuestionId}
                aria-label={messages['forms.previous']}
                onClick={(event) => {
                  event.preventDefault();
                  void saveRef.current();
                  setQuestionId(progression.previousQuestionId ?? undefined);
                }}
              >
                <Back size={20} aria-hidden />
              </CpButton>
              {progression.nextQuestionId ? (
                <CpButton
                  type="button"
                  size="lg"
                  className={styles.forward}
                  disabled={locked}
                  onClick={(event) => {
                    event.preventDefault();
                    void saveRef.current();
                    setQuestionId(progression.nextQuestionId ?? undefined);
                  }}
                >
                  {messages['forms.next']}
                  <Forward size={18} aria-hidden />
                </CpButton>
              ) : (
                <CpButton
                  type="submit"
                  size="lg"
                  className={styles.forward}
                  disabled={state === 'conflict' || state === 'submitting'}
                  aria-busy={state === 'submitting' || undefined}
                >
                  {state === 'submitting' ? (
                    <LoaderCircle
                      size={18}
                      className={styles.spin}
                      aria-hidden
                    />
                  ) : null}
                  {
                    messages[
                      hasSubmitted ? 'forms.saveCorrection' : 'forms.submit'
                    ]
                  }
                </CpButton>
              )}
            </div>

            {state === 'conflict' && (
              <CpButton
                tone="secondary"
                onClick={() => void reloadLatestDraft()}
              >
                {messages['forms.reloadDraft']}
              </CpButton>
            )}
            {!current.required &&
              answers[current.id] !== undefined &&
              answers[current.id] !== '' && (
                <CpButton
                  tone="plain"
                  disabled={locked}
                  aria-label={`${messages['forms.clearAnswer']}: ${current.title[locale]}`}
                  onClick={() => updateAnswer(current.id, undefined)}
                >
                  {messages['forms.clearAnswer']}
                </CpButton>
              )}
          </form>
        )}

        <div className={styles.saveRow}>
          <p
            className={styles.saveStatus}
            data-tone={saveTone}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {saveTone === 'ok' ? (
              <Check size={14} strokeWidth={3} aria-hidden />
            ) : null}
            {saveTone === 'error' ? <CloudOff size={14} aria-hidden /> : null}
            {saveLabel}
          </p>
          {!submitted && current && !hasSubmitted && (
            <CpButton
              tone="plain"
              disabled={saving || (locked && !saveError)}
              onClick={() => void persist(true)}
            >
              {saveError
                ? messages['forms.retrySave']
                : messages['forms.saveNow']}
            </CpButton>
          )}
        </div>

        {submitted && relationshipActive && (
          <CpButton tone="secondary" onClick={() => setState('ready')}>
            {messages['forms.correct']}
          </CpButton>
        )}
        {submitted && !relationshipActive && (
          <p className={styles.description}>
            {messages['forms.correctionUnavailable']}
          </p>
        )}
        {visibleHistory.length > 0 && (
          <div className={styles.history}>
            <CorrectionHistory
              locale={locale}
              entries={visibleHistory}
              questions={questions}
              relationshipActive={relationshipActive}
              disabled={locked}
              onClearAnswer={handleClearAnswer}
            />
          </div>
        )}
      </main>
    </div>
  );
}
