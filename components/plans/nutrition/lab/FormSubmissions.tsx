'use client';

/*
 * Form submissions inside the Plans panel (same interaction as Exercise Lab): a list of the client's submitted
 * forms; selecting one collapses the plan list upward and shows the answers in place. Answers come from
 * read_form_answer through the existing readLabSubmission action, which authorizes and audits every view.
 */
import { ChevronLeft, ChevronRight, ClipboardList } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  formatCheckinAnswer,
  type CheckinQuestion,
} from '../../../../lib/client-record/checkin-compare';
import { getMessages } from '../../../../lib/i18n';
import { readLabSubmission } from '../../../workout-planner/exercise-lab/actions';

export type NutritionSubmission = {
  id: string;
  title: string;
  submittedAt: string;
  corrected: boolean;
  questions: CheckinQuestion[];
};

type Loaded = { key: string } & (
  { status: 'error' } | { status: 'ok'; answers: Record<string, unknown> }
);

export function FormSubmissions({
  m,
  locale,
  workspaceId,
  clientName,
  submissions,
  viewingId,
  onView,
}: {
  m: ReturnType<typeof getMessages>;
  locale: 'en' | 'ar';
  workspaceId: string;
  clientName: string;
  submissions: NutritionSubmission[] | null;
  viewingId: string | null;
  onView: (id: string | null) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const request = useRef(0);
  const opener = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const date = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' },
  );
  const viewing = submissions?.find((s) => s.id === viewingId) ?? null;

  const requestKey = viewing ? `${viewing.id}:${attempt}` : null;
  useEffect(() => {
    if (!viewing || !requestKey) return;
    const seq = ++request.current;
    readLabSubmission({ workspaceId, assignmentId: viewing.id })
      .then((result) => {
        if (seq !== request.current) return;
        setLoaded(
          result.status === 'ok'
            ? { key: requestKey, status: 'ok', answers: result.answers }
            : { key: requestKey, status: 'error' },
        );
      })
      .catch(
        () =>
          seq === request.current &&
          setLoaded({ key: requestKey, status: 'error' }),
      );
    back.current?.focus({ preventScroll: true });
  }, [viewing, requestKey, workspaceId]);

  useEffect(() => {
    if (!viewing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onView(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing, onView]);

  if (viewing) {
    const answers: { status: 'loading' } | Loaded =
      loaded && loaded.key === requestKey ? loaded : { status: 'loading' };
    const byId = new Map(viewing.questions.map((q) => [q.id, q]));
    const rows =
      answers.status === 'ok'
        ? [
            ...viewing.questions.map((q) => q.id),
            ...Object.keys(answers.answers).filter((id) => !byId.has(id)),
          ].flatMap((id) => {
            const text = formatCheckinAnswer(byId.get(id), answers.answers[id]);
            return text === null
              ? []
              : [{ id, label: byId.get(id)?.label ?? id, text }];
          })
        : [];
    return (
      <section className="nl-fv" aria-labelledby="nl-fv-title">
        <header className="nl-fv-head">
          <button
            ref={back}
            type="button"
            className="nl-icon-btn"
            aria-label={m['s100.cl.formBack']}
            onClick={() => {
              onView(null);
              queueMicrotask(() => opener.current?.focus());
            }}
          >
            <ChevronLeft aria-hidden size={16} className="nl-flip" />
          </button>
          <div>
            <h3 id="nl-fv-title" dir="auto">
              {viewing.title}
            </h3>
            <p className="nl-muted">
              <bdi>{clientName}</bdi> ·{' '}
              {m['s100.cl.formSubmittedOn'].replace(
                '{date}',
                date.format(new Date(viewing.submittedAt)),
              )}
              {viewing.corrected ? ` · ${m['s100.cl.formCorrected']}` : ''}
            </p>
          </div>
        </header>
        <div
          className="nl-fv-body"
          tabIndex={0}
          role="region"
          aria-label={m['s100.cl.formAnswers']}
          aria-busy={answers.status === 'loading'}
        >
          {answers.status === 'loading' && (
            <div className="nl-skel" aria-hidden="true" />
          )}
          {answers.status === 'error' && (
            <p role="alert" className="nl-error">
              {m['s100.cl.formAnswersError']}{' '}
              <button
                type="button"
                className="nl-link"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {m['s100.cl.formRetry']}
              </button>
            </p>
          )}
          {answers.status === 'ok' &&
            (rows.length === 0 ? (
              <p className="nl-muted">{m['s100.cl.formNoAnswers']}</p>
            ) : (
              <dl>
                {rows.map((row) => (
                  <div key={row.id}>
                    <dt dir="auto">{row.label}</dt>
                    <dd dir="auto">{row.text}</dd>
                  </div>
                ))}
              </dl>
            ))}
        </div>
      </section>
    );
  }

  return (
    <details open className="nl-fold" aria-label={m['s100.cl.formSubs']}>
      <summary className="nl-fold-title">
        <ClipboardList aria-hidden size={14} />
        {m['s100.cl.formSubs']}
        <span className="nl-count">{submissions?.length ?? 0}</span>
      </summary>
      {submissions === null ? (
        <p role="alert" className="nl-error">
          {m['s100.cl.formsError']}
        </p>
      ) : submissions.length === 0 ? (
        <p className="nl-muted">{m['s100.cl.formsEmpty']}</p>
      ) : (
        <ul>
          {submissions.map((submission) => (
            <li key={submission.id}>
              <button
                type="button"
                className="nl-revision"
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  onView(submission.id);
                }}
              >
                <span className="nl-result-text">
                  <strong dir="auto">{submission.title}</strong>
                  <span>{date.format(new Date(submission.submittedAt))}</span>
                </span>
                <ChevronRight aria-hidden size={14} className="nl-flip" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
