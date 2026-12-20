'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Monitor,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import {
  getGroupedCompanionQuestions,
  resolveQuestionPresentation,
} from '../../../lib/forms/presentation';
import { QuestionControl } from '../../forms/QuestionFlow';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { useMediaQuery } from '../../shell/wo/useMediaQuery';
import { getMessages } from '../../../lib/i18n';
import type { Locale } from '../../../lib/design/preferences';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import {
  answersForBudgetSelection,
  answersForClientProgression,
  applicableClientAnswers,
  setClientAnswer,
} from '../../../lib/forms/client-answer-state';
import { evaluateProgression } from '../../../lib/forms/progression';
import {
  isAnswered,
  validateAnswerSet,
  type FormAnswer,
  type FormAnswerSet,
} from '../../../lib/forms/validation';
import { localized } from './form-labels';
import {
  findInvalidDependencies,
  orderedQuestions,
} from '../../../lib/forms/builder-model';

type Step = {
  kind: 'intro' | 'section' | 'question' | 'terms' | 'complete';
  id: string;
};

export function StudioPreview({
  form,
  locale,
  isDefault,
  onEdit,
}: {
  form: StaffFormDraft;
  locale: Locale;
  isDefault: boolean;
  onEdit: (id: string) => void;
}) {
  const [clientLocale, setClientLocale] = useState(locale);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const wideTools = useMediaQuery('(min-width: 1241px)');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [answers, setAnswers] = useState<FormAnswerSet>({});
  const [position, setPosition] = useState('intro');
  const [direction, setDirection] = useState<'next' | 'previous'>('next');
  const [error, setError] = useState('');
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [resume, setResume] = useState(false);
  const [saveFailure, setSaveFailure] = useState(false);
  const [cleared, setCleared] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const [hasNavigated, setHasNavigated] = useState(false);
  const m = getMessages(clientLocale);
  const ar = clientLocale === 'ar';
  const staffAr = locale === 'ar';

  const ordered = useMemo(() => orderedQuestions(form), [form]);
  const depIssues = useMemo(() => findInvalidDependencies(form), [form]);
  const runtime = useMemo(
    () =>
      ordered.map(({ label, ...question }) => {
        void label;
        return question;
      }),
    [ordered],
  );
  const answerIssues = validateAnswerSet(runtime, answers);
  const branchAnswers = { ...answersForClientProgression(runtime, answers) };
  for (const issue of answerIssues) {
    if (issue.questionId) delete branchAnswers[issue.questionId];
  }
  const progression = evaluateProgression({
    questions: runtime,
    answers: branchAnswers,
  });
  function stepsFor(ids: readonly string[]): Step[] {
    const steps: Step[] = isDefault ? [{ kind: 'intro', id: 'intro' }] : [];
    for (const [sectionIndex, section] of form.sections.entries()) {
      const questions = form.questions.filter(
        ({ id, sectionId }) => sectionId === section.id && ids.includes(id),
      );
      if (!questions.length) continue;
      if (form.sections.length > 1 && (sectionIndex > 0 || isDefault))
        steps.push({ kind: 'section', id: `section:${section.id}` });
      for (const { id } of questions) steps.push({ kind: 'question', id });
    }
    if (isDefault) steps.push({ kind: 'terms', id: 'terms' });
    steps.push({ kind: 'complete', id: 'complete' });
    return steps;
  }
  const steps = stepsFor(progression.stepQuestionIds);
  const index = Math.max(
    0,
    steps.findIndex(({ id }) => id === position),
  );
  const active = steps[index]!;
  const question =
    active.kind === 'question'
      ? form.questions.find(({ id }) => id === active.id)
      : undefined;
  const section =
    active.kind === 'section'
      ? form.sections.find(({ id }) => `section:${id}` === active.id)
      : undefined;
  const inlineFood =
    question?.id === 'N08' &&
    progression.applicableQuestionIds.includes('N08.foods')
      ? form.questions.find(({ id }) => id === 'N08.foods')
      : undefined;
  const visit = (id: string, nextDirection: 'next' | 'previous' = 'next') => {
    setHasNavigated(true);
    setDirection(nextDirection);
    setError('');
    setPosition(id);
  };
  useLayoutEffect(() => {
    if (hasNavigated) title.current?.focus({ preventScroll: true });
  }, [active.id, resume, hasNavigated]);

  const reset = () => {
    setAnswers({});
    setTerms(false);
    setMarketing(false);
    setResume(false);
    setSaveFailure(false);
    setCleared('');
    visit('intro');
  };
  function next() {
    if (progression.errors.length) return;
    if (
      question &&
      answerIssues.some(
        ({ questionId }) =>
          questionId === question.id ||
          (inlineFood && questionId === inlineFood.id),
      )
    ) {
      setError(
        ar
          ? 'راجع إجابتك قبل ما تكمل.'
          : 'Check your answer before continuing.',
      );
      return;
    }
    if (
      question &&
      ((question.required && !isAnswered(answers[question.id])) ||
        (inlineFood?.required && !isAnswered(answers[inlineFood.id])))
    ) {
      setError(m['forms.submitMissing']);
      return;
    }
    if (active.kind === 'terms' && !terms) {
      setError(m['forms.intakeIncomplete']);
      return;
    }
    const upcoming = steps[index + 1];
    if (!upcoming) return;
    if (upcoming.kind === 'terms' || upcoming.kind === 'complete') {
      const missing = progression.missingRequiredQuestionIds[0];
      if (missing) {
        visit(missing === 'N08.foods' ? 'N08' : missing);
        setError(m['forms.submitMissing']);
        return;
      }
    }
    visit(upcoming.id);
  }
  function update(id: string, value: FormAnswer | undefined) {
    let updated = setClientAnswer(answers, id, value);
    if (id === 'N08' && typeof value === 'string')
      updated = answersForBudgetSelection(updated, value);
    const sanitized = answersForClientProgression(runtime, updated);
    let nextProgression = evaluateProgression({
      questions: runtime,
      answers: sanitized,
    });
    for (const issue of nextProgression.errors) {
      if (
        issue.questionId &&
        issue.questionId !== id &&
        updated[issue.questionId] !== undefined
      ) {
        updated = setClientAnswer(updated, issue.questionId, undefined);
      }
    }
    updated = applicableClientAnswers(runtime, updated);
    nextProgression = evaluateProgression({
      questions: runtime,
      answers: answersForClientProgression(runtime, updated),
    });
    if (Object.keys(answers).some((key) => key !== id && !(key in updated))) {
      setCleared(
        ar
          ? 'اتمسحت إجابة بعد تغيير اختيارك.'
          : 'An answer was cleared after your selection changed.',
      );
    } else setCleared('');
    setAnswers(updated);
    setError('');
    // Preview matches Client Portal: never auto-advance on selection.
    void getGroupedCompanionQuestions;
    void resolveQuestionPresentation;
  }
  const control = (item: NonNullable<typeof question>) => (
    <QuestionControl
      question={{
        ...item,
        title: {
          en: localized(item.label, 'en'),
          ar: localized(item.label, 'ar'),
        },
      }}
      locale={clientLocale}
      value={answers[item.id]}
      answers={answers}
      profileValue={undefined}
      messages={m}
      disabled={false}
      onChange={(value) => update(item.id, value)}
    />
  );
  const progress =
    active.kind === 'complete'
      ? progression.stepQuestionIds.length
      : question
        ? progression.stepQuestionIds.indexOf(question.id) + 1
        : steps.slice(0, index).filter(({ kind }) => kind === 'question')
            .length;
  const heading = resume
    ? ar
      ? 'كمّل من مكان ما وقفت'
      : 'Pick up where you left off'
    : question
      ? localized(question.label, clientLocale)
      : section
        ? localized(section.title, clientLocale)
        : active.kind === 'terms'
          ? m['forms.termsCardTitle']
          : active.kind === 'complete'
            ? isDefault
              ? m['forms.welcomeTitle']
              : ar
                ? 'خلصت الاستمارة'
                : 'Form complete'
            : isDefault
              ? m['forms.healthDataNoticeTitle']
              : localized(form.title, clientLocale);
  const tools = (
    <aside
      className="fs-preview-tools"
      aria-label={staffAr ? 'أدوات المعاينة' : 'Preview tools'}
    >
      <h3>{staffAr ? 'أدوات المعاينة' : 'Preview tools'}</h3>
      <label>
        {staffAr ? 'انتقل لسؤال' : 'Jump to question'}
        <select
          value={question?.id ?? ''}
          onChange={(event) => {
            if (event.target.value) {
              visit(event.target.value);
              setToolsOpen(false);
            }
          }}
        >
          <option value="">
            {staffAr ? 'اختار سؤال' : 'Choose a question'}
          </option>
          {form.questions
            .filter(({ id }) => progression.stepQuestionIds.includes(id))
            .map((item) => (
              <option key={item.id} value={item.id}>
                {localized(item.label, locale)}
              </option>
            ))}
        </select>
      </label>
      {question && (
        <button
          className="fs-button"
          type="button"
          onClick={() => onEdit(question.id)}
        >
          {staffAr ? 'عدّل السؤال ده' : 'Edit this question'}
        </button>
      )}
      <div className="fs-actions">
        <button
          type="button"
          className="fs-button"
          onClick={() => setSaveFailure(true)}
        >
          {staffAr ? 'محاكاة فشل الحفظ' : 'Simulate save failure'}
        </button>
        <button
          type="button"
          className="fs-button"
          onClick={() => setResume(true)}
        >
          {staffAr ? 'محاكاة الاستكمال' : 'Simulate resume'}
        </button>
      </div>
      <details>
        <summary>
          {staffAr ? 'إجابات المعاينة' : 'Sample answers'} (
          {Object.keys(answers).length})
        </summary>
        {form.questions
          .filter(({ id }) => id in answers)
          .map((item) => (
            <p key={item.id}>
              <bdi>{localized(item.label, locale)}</bdi> ·{' '}
              <bdi>{String(answers[item.id])}</bdi>
            </p>
          ))}
      </details>
      <details>
        <summary>{staffAr ? 'الأسئلة المخفية' : 'Hidden questions'}</summary>
        {form.questions
          .filter(({ id }) => !progression.applicableQuestionIds.includes(id))
          .map((item) => (
            <p key={item.id}>
              <bdi>{localized(item.label, locale)}</bdi>
            </p>
          ))}
      </details>
    </aside>
  );
  const conditionalQuestions = form.questions.filter((q) => q.when);
  return (
    <div className="fs-preview">
      <div
        className="fs-preview-grid"
        data-tools={wideTools ? 'inline' : 'drawer'}
      >
        <div className="fs-client-stage">
          {conditionalQuestions.length > 0 ? (
            <div className="tfs-preview-logic-strip" aria-live="polite">
              <span className="tfs-preview-logic-title">
                {staffAr ? 'حالة الأسئلة الشرطية' : 'Conditional visibility'}
              </span>
              <div className="tfs-preview-logic-chips">
                {conditionalQuestions.map((cq) => {
                  const visible = progression.applicableQuestionIds.includes(
                    cq.id,
                  );
                  return (
                    <button
                      type="button"
                      key={cq.id}
                      className="tfs-preview-logic-chip"
                      data-visible={visible || undefined}
                      onClick={() => visible && visit(cq.id)}
                    >
                      <bdi>{localized(cq.label, clientLocale) || cq.id}</bdi>
                      <span>
                        {visible
                          ? staffAr
                            ? 'ظاهر'
                            : 'Shown'
                          : staffAr
                            ? 'مخفي'
                            : 'Hidden'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="fs-preview-toolbar">
            <div className="fs-segment">
              <button
                type="button"
                aria-pressed={device === 'desktop'}
                onClick={() => setDevice('desktop')}
              >
                <Monitor size={16} />
                {staffAr ? 'كمبيوتر' : 'Desktop'}
              </button>
              <button
                type="button"
                aria-pressed={device === 'mobile'}
                onClick={() => setDevice('mobile')}
              >
                <Smartphone size={16} />
                {staffAr ? 'موبايل' : 'Mobile'}
              </button>
            </div>
            <div className="fs-segment">
              <button
                type="button"
                lang="ar"
                aria-pressed={clientLocale === 'ar'}
                onClick={() => setClientLocale('ar')}
              >
                العربية
              </button>
              <button
                type="button"
                lang="en"
                aria-pressed={clientLocale === 'en'}
                onClick={() => setClientLocale('en')}
              >
                English
              </button>
            </div>
            <div className="fs-segment">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                {staffAr ? 'فاتح' : 'Light'}
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                {staffAr ? 'غامق' : 'Dark'}
              </button>
            </div>
            <button type="button" className="fs-button" onClick={reset}>
              <RotateCcw size={15} />
              {staffAr ? 'ابدأ من جديد' : 'Reset preview'}
            </button>
            {!wideTools && (
              <button
                type="button"
                className="fs-button"
                onClick={() => setToolsOpen(true)}
              >
                {staffAr ? 'أدوات المعاينة' : 'Preview tools'}
              </button>
            )}
          </div>
          <section
            className="fs-client"
            data-device={device}
            lang={clientLocale}
            dir={ar ? 'rtl' : 'ltr'}
            data-scope-theme={theme}
          >
            <div className="fs-client-top">
              <bdi>LIFTER</bdi>
              {saveFailure ? (
                <span role="status">
                  {m['forms.saveFailed']}{' '}
                  <button
                    className="fs-link"
                    type="button"
                    onClick={() => setSaveFailure(false)}
                  >
                    {ar ? 'حاول تاني' : 'Try again'}
                  </button>
                </span>
              ) : (
                Object.keys(answers).length > 0 && (
                  <span role="status">
                    {ar ? 'محفوظ للمعاينة' : 'Saved for preview'}
                  </span>
                )
              )}
            </div>
            {(question || section) && (
              <div className="fs-client-progress">
                <progress
                  aria-label={ar ? 'التقدم' : 'Progress'}
                  value={question ? progress - 1 : progress}
                  max={Math.max(1, progression.stepQuestionIds.length)}
                />
                <div>
                  <span>
                    <bdi>
                      {question
                        ? `${progress} / ${progression.stepQuestionIds.length}`
                        : progression.stepQuestionIds.length}
                    </bdi>
                  </span>
                  <bdi>
                    {localized(
                      (
                        section ??
                        form.sections.find(
                          ({ id }) => id === question?.sectionId,
                        )
                      )?.title ?? form.title,
                      clientLocale,
                    )}
                  </bdi>
                </div>
              </div>
            )}
            <form
              noValidate
              onKeyDown={(event) => {
                const target = event.target as HTMLElement;
                if (event.key === 'Enter' && target.tagName === 'H2') {
                  event.preventDefault();
                  event.currentTarget.requestSubmit();
                  return;
                }
                if (
                  event.key === 'Enter' &&
                  (event.ctrlKey || event.metaKey) &&
                  target instanceof HTMLTextAreaElement
                ) {
                  event.preventDefault();
                  next();
                  return;
                }
                if (
                  event.ctrlKey ||
                  event.metaKey ||
                  event.altKey ||
                  target.matches(
                    'input, textarea, select, [contenteditable]',
                  ) ||
                  !/^[1-9]$/.test(event.key)
                )
                  return;
                const choices =
                  event.currentTarget.querySelectorAll<HTMLInputElement>(
                    '.fs-client-step input[type=radio], .fs-client-step input[type=checkbox]',
                  );
                const choice = choices[Number(event.key) - 1];
                if (choice) {
                  event.preventDefault();
                  choice.click();
                }
              }}
              onSubmit={(event) => {
                event.preventDefault();
                if (resume) setResume(false);
                else if (active.kind === 'complete') reset();
                else next();
              }}
            >
              <div
                className="fs-client-step"
                key={resume ? 'resume' : active.id}
                data-direction={direction}
                data-kind={resume ? 'resume' : active.kind}
              >
                {active.kind === 'intro' && isDefault && !resume && (
                  <span className="fs-client-context">
                    <bdi>{localized(form.title, clientLocale)}</bdi>
                  </span>
                )}
                {active.kind === 'complete' && !resume && (
                  <span className="fs-client-complete-icon">
                    <Check size={28} aria-hidden="true" />
                  </span>
                )}
                <h2
                  ref={title}
                  tabIndex={-1}
                  className={
                    question &&
                    ['shortText', 'longText'].includes(question.type) &&
                    !resume
                      ? 'sr-only'
                      : undefined
                  }
                >
                  {heading}
                </h2>
                {resume ? (
                  <p>
                    {ar
                      ? 'إجابات المعاينة لسه موجودة.'
                      : 'Your preview answers are still available.'}
                  </p>
                ) : (
                  <>
                    {(progression.errors.length > 0 ||
                      depIssues.length > 0) && (
                      <p role="alert">
                        {ar
                          ? 'راجع مشاكل الاستمارة أو شروط الترتيب قبل المعاينة.'
                          : 'Resolve form or conditional order issues before continuing.'}
                      </p>
                    )}
                    {active.kind === 'intro' && (
                      <p className={isDefault ? 'fs-client-notice' : undefined}>
                        {isDefault
                          ? m['forms.healthDataNoticeBody']
                          : `${progression.stepQuestionIds.length} ${ar ? 'أسئلة' : 'questions'}`}
                      </p>
                    )}
                    {section && (
                      <p>
                        {
                          progression.stepQuestionIds.filter((id) =>
                            form.questions.some(
                              (item) =>
                                item.id === id && item.sectionId === section.id,
                            ),
                          ).length
                        }{' '}
                        {ar ? 'أسئلة' : 'questions'}
                      </p>
                    )}
                    {question && (
                      <>
                        {question.required && (
                          <small>{m['forms.required']}</small>
                        )}
                        <div className="fs-client-control">
                          {control(question)}
                          {inlineFood && control(inlineFood)}
                        </div>
                      </>
                    )}
                    {active.kind === 'terms' && (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            checked={terms}
                            onChange={(event) => {
                              setTerms(event.target.checked);
                              setError('');
                            }}
                          />
                          {m['forms.requiredTerms']}
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={marketing}
                            onChange={(event) =>
                              setMarketing(event.target.checked)
                            }
                          />
                          {m['forms.optionalMarketing']}
                        </label>
                      </>
                    )}
                    {active.kind === 'complete' && (
                      <p>
                        {isDefault
                          ? m['forms.welcomeBody']
                          : ar
                            ? 'شكرًا على إجاباتك.'
                            : 'Thank you for your answers.'}
                      </p>
                    )}
                  </>
                )}
                {error && (
                  <p role="alert" className="fs-client-error">
                    {error}
                  </p>
                )}
                {cleared && <p role="status">{cleared}</p>}
              </div>
              <div className="fs-client-footer">
                {resume ? (
                  <button type="button" className="fs-button" onClick={reset}>
                    {ar ? 'ابدأ من جديد' : 'Start over'}
                  </button>
                ) : (
                  index > 0 && (
                    <button
                      className="fs-button"
                      type="button"
                      onClick={() => visit(steps[index - 1]!.id, 'previous')}
                    >
                      <ArrowLeft size={16} />
                      {ar ? 'السابق' : 'Previous'}
                    </button>
                  )
                )}
                {question && device === 'desktop' && (
                  <small className="fs-client-key-hint">
                    {question.type === 'longText'
                      ? ar
                        ? 'اضغط Ctrl + Enter'
                        : 'Press Ctrl + Enter'
                      : ar
                        ? 'اضغط Enter'
                        : 'Press Enter'}
                  </small>
                )}
                <button
                  className="fs-button fs-primary"
                  type="submit"
                  disabled={progression.errors.length > 0 && !resume}
                >
                  {active.kind === 'complete' && !resume
                    ? ar
                      ? 'ابدأ من جديد'
                      : 'Start over'
                    : ar
                      ? 'كمّل'
                      : 'Continue'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </section>
        </div>
        {wideTools ? (
          tools
        ) : (
          <ResponsiveDialog
            open={toolsOpen}
            onOpenChange={setToolsOpen}
            title={staffAr ? 'أدوات المعاينة' : 'Preview tools'}
            closeLabel={getMessages(locale)['auth.close']}
            className="fs-drawer fs-preview-tools-dialog"
            mobileBottom
          >
            {tools}
          </ResponsiveDialog>
        )}
      </div>
    </div>
  );
}
