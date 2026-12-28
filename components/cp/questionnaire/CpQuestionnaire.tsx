'use client';

/**
 * Unified Client Intake Questionnaire (Approval Card shell + QuestionControlRegistry).
 * - Uses SectionStepper (adapted from 21st.dev MultiStepForm, id 9660) with real
 *   form sections only (NO Review step in Intake).
 * - Footer inside the card: Previous arrow, single step counter, Skip (optional only),
 *   Clear answer (explicit), Next (Send style) or IntakeSubmitButton (last step).
 * - Save status + Save now / Retry grouped directly below the card footer.
 */
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CloudOff,
  LoaderCircle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { evaluateProgression } from '../../../lib/forms/progression';
import {
  answersForBudgetSelection,
  answersForClientProgression,
  answersForGenderSelection,
  answersForMealCountSelection,
  applicableClientAnswers,
  setClientAnswer,
} from '../../../lib/forms/client-answer-state';
import {
  getGroupedCompanionQuestions,
  resolveQuestionPresentation,
} from '../../../lib/forms/presentation';
import { isAnswered, validateAnswerSet } from '../../../lib/forms/validation';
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
import type {
  FormsClientAdapter,
  LabeledQuestion,
} from '../../forms/QuestionFlow';
import { QuestionControlRegistry } from '../../forms/intake-controls/QuestionControlRegistry';
import { IntakeSubmitButton } from '../../forms/intake-controls/IntakeSubmitButton';
import { NextSendButton } from '../../forms/intake-controls/NextSendButton';
import { RollingCounter } from '../../forms/intake-controls/RollingCounter';
import { CpButton } from '../core/CpButton';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { IntakeSmokeBackdrop } from './IntakeSmokeBackdrop';
import { SectionStepper, type StepperSection } from './SectionStepper';
import styles from './CpQuestionnaire.module.css';

type FormSectionMeta = {
  id: string;
  title: { en: string; ar: string };
};

function isReadOnlyProfileOrDisplay(q: Pick<FormQuestion, 'type'>): boolean {
  return (
    q.type === 'profileText' ||
    q.type === 'computedAge' ||
    q.type === 'displayOnly'
  );
}

type Props = {
  locale: Locale;
  formTitle?: { en: string; ar: string };
  sections?: readonly FormSectionMeta[];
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
  header?: ReactNode;
  onSubmitted?: () => void;
  /** True on a client's first pending intake so successful submit hands straight
   * to IntakeIntro without flashing the done/revision screen underneath. */
  handoffToIntro?: boolean;
  /** Something came before the questions: the keyboard goes on from the first one. */
  focusFirst?: boolean;
};

export function CpQuestionnaire({
  locale,
  formTitle,
  sections = [],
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
  focusFirst = false,
}: Props) {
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
  const permanentSaveErrorRef = useRef(false);
  const wakeRetry = useRef<(() => void) | undefined>(undefined);
  const intentKey = useRef<string | undefined>(undefined);
  const revisionRef = useRef(revision);
  const dirtySince = useRef<number | undefined>(undefined);
  const [stepRequiredError, setStepRequiredError] = useState<string | null>(
    null,
  );
  const [controlInvalid, setControlInvalid] = useState(false);
  const handleValidityChange = useCallback((valid: boolean) => {
    setControlInvalid(!valid);
  }, []);
  const cardHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusFirst) cardHeadingRef.current?.focus({ preventScroll: true });
  }, [focusFirst]);

  const [questionId, setQuestionId] = useState<string | undefined>(() => {
    const first = evaluateProgression({
      questions: runtimeQuestions,
      answers: applicableClientAnswers(runtimeQuestions, initialAnswers),
    }).stepQuestionIds.find((qid) => {
      const q = runtimeQuestions.find((x) => x.id === qid);
      return q ? !isReadOnlyProfileOrDisplay(q) : false;
    });
    return first;
  });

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

  const answerableStepIds = useMemo(
    () =>
      progression.stepQuestionIds.filter((qid) => {
        const q = runtimeQuestions.find((item) => item.id === qid);
        return q ? !isReadOnlyProfileOrDisplay(q) : false;
      }),
    [progression.stepQuestionIds, runtimeQuestions],
  );

  const profileSummaryItems = useMemo(
    () =>
      questions
        .filter(
          (q) =>
            (q.type === 'profileText' || q.type === 'computedAge') &&
            Boolean(profileValues[q.id]?.trim()),
        )
        .map((q) => ({
          id: q.id,
          label: q.title[locale],
          value: profileValues[q.id] ?? '',
          isAge: q.type === 'computedAge',
        })),
    [questions, profileValues, locale],
  );

  const current =
    progression.currentQuestion &&
    !isReadOnlyProfileOrDisplay(progression.currentQuestion)
      ? (questions.find(({ id }) => id === progression.currentQuestion?.id) ??
        null)
      : (questions.find(({ id }) => id === answerableStepIds[0]) ?? null);

  const index = current ? answerableStepIds.indexOf(current.id) : -1;
  const previousStepId =
    index > 0 ? (answerableStepIds[index - 1] ?? null) : null;
  const nextStepId =
    index >= 0 && index < answerableStepIds.length - 1
      ? (answerableStepIds[index + 1] ?? null)
      : null;
  const isLastStep = current !== null && nextStepId === null;

  const applicableIds = useMemo(
    () => new Set(progression.applicableQuestionIds),
    [progression.applicableQuestionIds],
  );

  const applicableLabeledQuestions = useMemo(
    () => questions.filter((q) => applicableIds.has(q.id)),
    [questions, applicableIds],
  );

  const companionQuestions = useMemo(
    () =>
      current
        ? getGroupedCompanionQuestions(current, applicableLabeledQuestions)
        : [],
    [current, applicableLabeledQuestions],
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
          Object.entries(entry.answers).filter(([qid]) =>
            applicableIds.has(qid),
          ),
        ),
      })),
    [applicableIds, historyEntries],
  );

  function updateAnswer(id: string, value: FormAnswer | undefined) {
    setStepRequiredError(null);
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
      applicableClientAnswers(runtimeQuestions, latestAnswers.current),
      id,
      value,
    );
    if (id === 'N08') {
      next = answersForBudgetSelection(
        next,
        typeof value === 'string' ? value : undefined,
      );
    }
    if (id === 'B06' && typeof value === 'string') {
      next = answersForGenderSelection(next, value);
    }
    if (id === 'N07.meal_count') {
      next = answersForMealCountSelection(
        next,
        typeof value === 'string' || typeof value === 'number'
          ? value
          : undefined,
      );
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
    permanentSaveErrorRef.current = false;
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
            intentKey.current = crypto.randomUUID();
          } else {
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
      // Best-effort refresh only.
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

  async function performSubmit() {
    // The last question holds the form exactly as Next does: its control says what is wrong.
    if (submittingRef.current || controlInvalid) return;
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
        const missingId = submissionProgression.missingRequiredQuestionIds[0];
        const targetId = missingId === 'N08.foods' ? 'N08' : missingId;
        setQuestionId(targetId);
        setStepRequiredError(targetId ?? null);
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
        const isFirstIntroHandoff = handoffToIntro && !submittedOnce.current;
        if (isFirstIntroHandoff) {
          submittedOnce.current = true;
          onSubmitted?.();
          setState('submitted');
          submittingRef.current = false;
          setSubmitting(false);
          return;
        }
        setState('submitted');
        submittingRef.current = false;
        setSubmitting(false);
        await refreshSubmittedHistory(nextRev);
      } else {
        setState(result.status === 'conflict' ? 'conflict' : 'submit-error');
      }
    } catch {
      setState('submit-error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLastStep) {
      void performSubmit();
    } else {
      goToNextStep(false);
    }
  }

  const t = cpCopy(locale);
  const reduced = usePrefersReducedMotion();
  const submittedOnce = useRef(initialState === 'submitted');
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

  const submitted = state === 'submitted';
  const suppressingForIntro = submitted && handoffToIntro;
  const locked = state === 'conflict' || state === 'submitting' || submitting;
  const total = answerableStepIds.length;
  const slideDir = (direction >= 0 ? 1 : -1) * (locale === 'ar' ? -1 : 1);
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;

  // Dynamic sections derived strictly from form definition (NO Review section in Intake!).
  const orderedSections = useMemo<FormSectionMeta[]>(() => {
    const byId = new Map<string, FormSectionMeta>();
    for (const sec of sections) byId.set(sec.id, sec);
    const seen: FormSectionMeta[] = [];
    const added = new Set<string>();
    for (const qid of answerableStepIds) {
      const q = questions.find((x) => x.id === qid);
      if (!q || added.has(q.sectionId)) continue;
      added.add(q.sectionId);
      seen.push(
        byId.get(q.sectionId) ?? {
          id: q.sectionId,
          title: { en: q.sectionId, ar: q.sectionId },
        },
      );
    }
    return seen;
  }, [sections, answerableStepIds, questions]);

  const currentSectionId = current?.sectionId ?? orderedSections[0]?.id ?? '';

  const stepperSections: StepperSection[] = orderedSections.map((sec) => {
    const qids = answerableStepIds.filter(
      (qid) => questions.find((x) => x.id === qid)?.sectionId === sec.id,
    );
    const answeredCount = qids.filter((qid) => isAnswered(answers[qid])).length;
    const missingReq = qids.some((qid) => {
      const q = runtimeQuestions.find((x) => x.id === qid);
      return Boolean(q?.required && !isAnswered(answers[qid]));
    });
    const currentIdx = orderedSections.findIndex(
      (s) => s.id === currentSectionId,
    );
    const secIdx = orderedSections.findIndex((s) => s.id === sec.id);
    let stepState: StepperSection['state'] = 'upcoming';
    if (sec.id === currentSectionId) {
      stepState = 'current';
    } else if (secIdx < currentIdx && !missingReq) {
      stepState = 'completed';
    } else if (qids.length > 0 && answeredCount === qids.length) {
      stepState = 'completed';
    }
    return {
      id: sec.id,
      label: sec.title[locale],
      state: stepState,
      answeredCount,
      totalCount: qids.length,
    };
  });

  const currentMissingRequired =
    Boolean(current && current.required && !isAnswered(answers[current.id])) &&
    stepRequiredError === current?.id;

  const pres = current ? resolveQuestionPresentation(current) : null;
  const isPairedTagStep =
    pres?.renderer === 'tagInput' && companionQuestions.length > 0;

  const isWideStep =
    pres?.renderer === 'elasticGallery' ||
    pres?.renderer === 'anatomy' ||
    pres?.renderer === 'infoCards' ||
    pres?.renderer === 'chips';

  const progressRatio =
    total > 0 ? Math.min(1, Math.max(0.04, (index + 1) / total)) : 0;

  const compactProfileLine = profileSummaryItems
    .map((item) => item.value)
    .filter(Boolean)
    .join(' · ');

  function goToNextStep(skip = false) {
    if (!current) return;
    if (!skip && controlInvalid) {
      return;
    }
    if (
      !skip &&
      current.required &&
      !isAnswered(latestAnswers.current[current.id])
    ) {
      setStepRequiredError(current.id);
      return;
    }
    setStepRequiredError(null);
    setControlInvalid(false);
    void saveRef.current();
    if (nextStepId) {
      setQuestionId(nextStepId);
      requestAnimationFrame(() => {
        cardHeadingRef.current?.focus({ preventScroll: true });
      });
    }
  }

  function handleSelectSection(sectionId: string) {
    setStepRequiredError(null);
    setControlInvalid(false);
    void saveRef.current();
    const firstInSection = answerableStepIds.find(
      (qid) => questions.find((x) => x.id === qid)?.sectionId === sectionId,
    );
    if (firstInSection) {
      setQuestionId(firstInSection);
    }
  }

  const displayTitle = formTitle?.[locale]?.trim() || messages['forms.title'];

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

  const saveShortText =
    state === 'conflict'
      ? messages['forms.conflictTitle']
      : saving
        ? messages['forms.saving']
        : saveError
          ? messages['forms.retrySave']
          : dirty
            ? messages['forms.saveNow']
            : state === 'saved'
              ? locale === 'ar'
                ? 'تم الحفظ'
                : 'Saved'
              : '';

  const saveAnnouncement =
    state === 'conflict'
      ? messages['forms.conflictTitle']
      : saving
        ? messages['forms.saving']
        : saveError
          ? messages['forms.saveFailed']
          : dirty
            ? messages['forms.unsaved']
            : state === 'saved'
              ? saveShortText
              : '';

  if (state === 'loading') {
    return (
      <div className={styles.page}>
        <IntakeSmokeBackdrop />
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
        <IntakeSmokeBackdrop />
        {header}
        <main className={styles.main}>
          <p
            role="alert"
            className={styles.notice}
            data-tone="error"
            data-notice-placement="below-header"
          >
            {messages['forms.invalidForm']}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <IntakeSmokeBackdrop />
      {header}
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {saveAnnouncement}
      </span>
      <main
        className={styles.main}
        data-width={isWideStep ? 'wide' : 'reading'}
      >
        {state === 'conflict' && (
          <div
            role="status"
            className={styles.notice}
            data-tone="warning"
            data-notice-placement="below-header"
          >
            <strong>{messages['forms.conflictTitle']}</strong>
            <span>{messages['forms.conflictBody']}</span>
            <CpButton tone="secondary" onClick={() => void reloadLatestDraft()}>
              {messages['forms.reloadDraft']}
            </CpButton>
          </div>
        )}
        {state === 'missing-required' && (
          <p
            role="alert"
            className={styles.notice}
            data-tone="error"
            data-notice-placement="below-header"
          >
            {messages['forms.submitMissing']}
          </p>
        )}
        {state === 'submit-error' && (
          <p
            role="alert"
            className={styles.notice}
            data-tone="error"
            data-notice-placement="below-header"
          >
            {messages['forms.submitFailed']}
          </p>
        )}

        {submitted && !suppressingForIntro && (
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

        {(!submitted || suppressingForIntro) && current && (
          <form className={styles.flow} onSubmit={handleFormSubmit} noValidate>
            <div className={styles.stageGroup}>
              {/* Top row: form title + client identity at logical start, 3 connected animated icons at logical end */}
              <div className={styles.stageHeader}>
                <div className={styles.stageHeaderInfo}>
                  <h1 className={styles.h1}>{displayTitle}</h1>
                  {compactProfileLine ? (
                    <p className={styles.profileInline}>
                      <Bidi dir="auto">{compactProfileLine}</Bidi>
                    </p>
                  ) : null}
                </div>
                {stepperSections.length > 1 ? (
                  <SectionStepper
                    locale={locale}
                    variant="icons"
                    sections={stepperSections}
                    onSelect={handleSelectSection}
                  />
                ) : null}
              </div>

              {/* Single slim animated progress track reflecting real visible question sequence */}
              <div className={styles.progressTrack} aria-hidden="true">
                <div
                  className={styles.progressFill}
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
              </div>

              {/* Question body — natural flow height so tall controls (anatomy, tags) never overlap footer */}
              <AnimatePresence mode="wait" initial={false} custom={slideDir}>
                <motion.section
                  key={current.id}
                  custom={slideDir}
                  aria-label={current.title[locale]}
                  className={styles.question}
                  data-type={current.type}
                  data-renderer={pres?.renderer}
                  initial={
                    reduced ? { opacity: 0 } : { opacity: 0, x: 36 * slideDir }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduced
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          x: -28 * slideDir,
                          transition: { duration: 0.15, ease: [0, 0, 0.58, 1] },
                        }
                  }
                  transition={
                    reduced
                      ? { duration: 0.01 }
                      : { duration: 0.28, ease: [0.23, 1, 0.32, 1] }
                  }
                  onBlurCapture={(event) => {
                    const target = event.relatedTarget;
                    const submitAttempt =
                      target instanceof HTMLButtonElement &&
                      target.type === 'submit';
                    if (dirty && !submitAttempt) void saveRef.current();
                  }}
                >
                  {/* Meta row: Required/Optional + health disclosure at logical start, ONE compact save control opposite */}
                  <div className={styles.metaRow}>
                    <div className={styles.metaStart}>
                      <span
                        className={
                          current.required
                            ? styles.requiredText
                            : styles.optionalText
                        }
                      >
                        {current.required
                          ? messages['forms.required']
                          : locale === 'ar'
                            ? 'اختياري'
                            : 'Optional'}
                      </span>
                      {current.privacy === 'health' ? (
                        <span className={styles.healthInline}>
                          <span className={styles.metaDot} aria-hidden>
                            ·
                          </span>
                          {messages['forms.aboutHealthData']}
                        </span>
                      ) : null}
                    </div>

                    {!hasSubmitted ? (
                      <div className={styles.saveSlot} data-tone={saveTone}>
                        {saveTone === 'dirty' || saveTone === 'error' ? (
                          <button
                            type="button"
                            className={styles.saveActionBtn}
                            data-tone={saveTone}
                            disabled={saving || (locked && !saveError)}
                            onClick={() =>
                              state === 'conflict'
                                ? void reloadLatestDraft()
                                : void persist(true)
                            }
                          >
                            {saveTone === 'error' ? (
                              <CloudOff size={14} aria-hidden />
                            ) : null}
                            <span>{saveShortText}</span>
                          </button>
                        ) : (
                          <span
                            className={styles.saveStatus}
                            data-tone={saveTone}
                          >
                            {saveTone === 'busy' ? (
                              <LoaderCircle
                                size={14}
                                className={styles.spin}
                                aria-hidden
                              />
                            ) : saveTone === 'ok' ? (
                              <Check size={14} strokeWidth={2.8} aria-hidden />
                            ) : null}
                            <span>{saveShortText}</span>
                          </span>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {!isPairedTagStep ? (
                    <h2
                      ref={cardHeadingRef}
                      tabIndex={-1}
                      className={styles.title}
                    >
                      {current.title[locale]}
                    </h2>
                  ) : null}

                  {current.description && !isPairedTagStep ? (
                    <p className={styles.description}>
                      {current.description[locale]}
                    </p>
                  ) : null}

                  <div className={styles.control}>
                    <QuestionControlRegistry
                      question={current}
                      companionQuestions={companionQuestions}
                      value={answers[current.id]}
                      answers={answers}
                      profileValue={profileValues[current.id]}
                      locale={locale}
                      messages={messages}
                      disabled={locked}
                      onChange={(value) => updateAnswer(current.id, value)}
                      onCompanionChange={(cid, val) => updateAnswer(cid, val)}
                      onValidityChange={handleValidityChange}
                    />
                  </div>

                  {currentMissingRequired ? (
                    <p role="alert" className={styles.fieldError}>
                      {locale === 'ar'
                        ? 'من فضلك جاوب على السؤال ده قبل ما تكمل.'
                        : 'Please answer this question to continue.'}
                    </p>
                  ) : null}
                </motion.section>
              </AnimatePresence>

              {/* Stable primary navigation row: Back + count at start, primary CTA at end */}
              <div className={styles.stageFooter}>
                <div className={styles.footerStart}>
                  <button
                    type="button"
                    className={styles.navIconBtn}
                    disabled={locked || !previousStepId}
                    aria-label={messages['forms.previous']}
                    onClick={() => {
                      setStepRequiredError(null);
                      setControlInvalid(false);
                      void saveRef.current();
                      if (previousStepId) setQuestionId(previousStepId);
                    }}
                  >
                    <Back size={18} aria-hidden />
                  </button>
                  <span className={styles.stepCounter} dir="ltr">
                    <RollingCounter value={formatUiNumber(index + 1, locale)} />
                    <span className={styles.stepSep}> / </span>
                    {formatUiNumber(total, locale)}
                  </span>
                </div>

                <div className={styles.footerEnd}>
                  {isLastStep ? (
                    <IntakeSubmitButton
                      locale={locale}
                      status={
                        state === 'submitting' || submitting
                          ? 'submitting'
                          : 'idle'
                      }
                      disabled={locked}
                      isCorrection={hasSubmitted && !suppressingForIntro}
                      onClick={() => void performSubmit()}
                    />
                  ) : (
                    <NextSendButton
                      label={messages['forms.next']}
                      disabled={locked}
                    />
                  )}
                </div>
              </div>

              {/* Separate lightweight row for optional Clear answer + Skip so Next never overflows */}
              {(() => {
                const clearableIds: string[] = [];
                if (!current.required && isAnswered(answers[current.id])) {
                  clearableIds.push(current.id);
                }
                for (const comp of companionQuestions) {
                  if (!comp.required && isAnswered(answers[comp.id])) {
                    clearableIds.push(comp.id);
                  }
                }
                const canClear = clearableIds.length > 0;
                const canSkip = !current.required && !isLastStep;
                if (!canClear && !canSkip) return null;
                return (
                  <div className={styles.secondaryActions}>
                    {canClear ? (
                      <button
                        type="button"
                        className={styles.textActionBtn}
                        disabled={locked}
                        aria-label={`${messages['forms.clearAnswer']}: ${current.title[locale]}`}
                        onClick={() => {
                          for (const cid of clearableIds) {
                            updateAnswer(cid, undefined);
                          }
                        }}
                      >
                        {messages['forms.clearAnswer']}
                      </button>
                    ) : null}

                    {canSkip ? (
                      <button
                        type="button"
                        className={styles.skipBtn}
                        disabled={locked}
                        onClick={() => goToNextStep(true)}
                      >
                        {locale === 'ar' ? 'تخطي' : 'Skip'}
                      </button>
                    ) : null}
                  </div>
                );
              })()}
            </div>
          </form>
        )}

        {submitted && !suppressingForIntro && relationshipActive && (
          <CpButton tone="secondary" onClick={() => setState('ready')}>
            {messages['forms.correct']}
          </CpButton>
        )}
        {submitted && !suppressingForIntro && !relationshipActive && (
          <p className={styles.description}>
            {messages['forms.correctionUnavailable']}
          </p>
        )}
        {!suppressingForIntro && visibleHistory.length > 0 && (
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
