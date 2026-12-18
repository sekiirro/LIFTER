'use client';

import { isolatedDateFormat } from '../../lib/i18n/isolated-date';
import { Check, ChevronLeft, Clock, Hourglass, Inbox } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StatusPill, type Tone } from '../ds/StatusPill';
import { GhostNotFound } from '../shell/wo/states';
import { useMediaQuery } from '../shell/wo/useMediaQuery';
import {
  canMarkReviewed,
  checkinReview,
  defaultCheckin,
  measurementsOnCheckinDay,
  type CheckinRow,
  type CheckinReview,
} from '../../lib/client-record/shape';
import {
  compareCheckins,
  formatCheckinAnswer,
  type CheckinForm,
  type CompareState,
} from '../../lib/client-record/checkin-compare';

const NO_FORM: CheckinForm = { formId: null, version: null, questions: [] };

export type CheckinMeasurement = {
  id: string;
  label: string;
  value: string;
  unit: string | null;
  recordedOn: string;
};

export type CheckinsCopy = {
  title: string;
  period: string;
  needsAction: string;
  history: string;
  fieldLabels: Record<string, string>;
  list: string;
  pick: string;
  scheduled: string;
  submitted: string;
  due: string;
  reviewedAt: string;
  answers: string;
  notSubmitted: string;
  measurements: string;
  noMeasurements: string;
  capped: string;
  empty: string;
  emptyDescription: string;
  review: string;
  reviewedLate: string;
  state: Record<CheckinReview, string>;
  form: Record<string, string>;
  compare: {
    on: string;
    off: string;
    none: string;
    differentForm: string;
    version: string;
    changed: string;
    unchanged: string;
    new: string;
    removed: string;
    missing: string;
    thisCheckin: string;
    previous: string;
    noAnswer: string;
    typeChanged: string;
  };
};

const TONE: Record<CheckinReview, Tone> = {
  reviewed: 'green',
  pending: 'blue',
  late: 'red',
  disputed: 'orange',
  none: 'gray',
};

function reviewBadge(row: CheckinRow, copy: CheckinsCopy) {
  const state = checkinReview(row);
  if (
    state === 'reviewed' &&
    row.reviewedAt &&
    row.followupDueAt &&
    Date.parse(row.reviewedAt) > Date.parse(row.followupDueAt)
  ) {
    return { label: copy.reviewedLate, tone: 'orange' as const };
  }
  return {
    label: copy.state[state] || copy.form[row.formStatus],
    tone: TONE[state],
  };
}

/**
 * Check-ins: submission list left, selected check-in right, review action at the bottom (Front pattern, S91-PO-5
 * inspiration). Below 768px the list and detail are separate views. Rows and the action come from the existing
 * get_trainer_checkins contract; only presentation is new.
 */
export function CheckinsPanel({
  rows,
  measurements,
  copy,
  locale,
  capped,
  renderAction,
  forms,
  formsLink,
  formsNote,
}: {
  rows: readonly CheckinRow[];
  measurements: readonly (CheckinMeasurement & { recordedOn: string })[];
  copy: CheckinsCopy;
  locale: 'en' | 'ar';
  capped: boolean;
  /** server-bound review action for one assignment (confirm dialog inside). */
  renderAction: Record<string, ReactNode>;
  /** Immutable form version behind each check-in, keyed by assignment id. */
  forms: Record<string, CheckinForm>;
  formsLink?: ReactNode;
  formsNote?: string;
}) {
  const desktop = useMediaQuery('(min-width: 768px)', true);
  const sorted = useMemo(
    () => [...rows].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)),
    [rows],
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () => defaultCheckin(rows)?.assignmentId ?? null,
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const restoreListFocus = useRef(false);
  const showMobileDetail = !desktop && mobileDetailOpen;
  useEffect(() => {
    if (showMobileDetail) back.current?.focus({ preventScroll: true });
    else if (restoreListFocus.current) {
      selectedRow.current?.focus({ preventScroll: true });
      restoreListFocus.current = false;
    }
  }, [showMobileDetail]);
  function backToList() {
    restoreListFocus.current = true;
    setMobileDetailOpen(false);
  }
  const selected = sorted.find((r) => r.assignmentId === selectedId) ?? null;
  const fmt = useMemo(
    () =>
      isolatedDateFormat(
        new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
          timeZone: 'Africa/Cairo',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
        locale,
      ),
    [locale],
  );
  const day = useMemo(
    () =>
      isolatedDateFormat(
        new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
          timeZone: 'Africa/Cairo',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        locale,
      ),
    [locale],
  );
  const when = (iso: string | null) =>
    iso ? <bdi>{fmt.format(new Date(iso))}</bdi> : null;
  // A submitted check-in is dated by its submission. `scheduledAt` only dates one still waiting on the
  // client, as a day: its clock time is when the system opened the occurrence, not an appointment.
  const scheduledDay = (row: CheckinRow) => (
    <>
      {copy.scheduled}
      {' · '}
      <bdi>{day.format(new Date(row.scheduledAt))}</bdi>
    </>
  );

  if (sorted.length === 0)
    return (
      <GhostNotFound
        empty={{ title: copy.empty, description: copy.emptyDescription }}
      />
    );

  const previousRow = selected
    ? (sorted.find(
        (r) =>
          r.submittedAt && r.answers && r.scheduledAt < selected.scheduledAt,
      ) ?? null)
    : null;
  const detail = selected ? (
    <CheckinDetail
      key={selected.assignmentId}
      row={selected}
      form={forms[selected.assignmentId] ?? NO_FORM}
      previous={
        previousRow
          ? {
              row: previousRow,
              form: forms[previousRow.assignmentId] ?? NO_FORM,
              label: day.format(new Date(previousRow.submittedAt!)),
            }
          : null
      }
      copy={copy}
      when={when}
      scheduled={scheduledDay(selected)}
      measurements={measurementsOnCheckinDay(
        selected.submittedAt,
        measurements,
      )}
      action={
        canMarkReviewed(selected) ? renderAction[selected.assignmentId] : null
      }
    />
  ) : (
    <p className="m-0 py-8 text-subheadline text-label-secondary">
      {copy.pick}
    </p>
  );

  if (showMobileDetail) {
    return (
      <section
        className="px-3.5 pb-20 pt-4"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) backToList();
        }}
      >
        <button
          ref={back}
          type="button"
          onClick={backToList}
          className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-md border-0 bg-transparent px-2 text-subheadline text-label-secondary focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft size={16} className="rtl:rotate-180" aria-hidden />
          {copy.title}
        </button>
        {detail}
      </section>
    );
  }

  return (
    <div className="grid min-h-[calc(100dvh-var(--record-header-offset,107px))] min-w-0 md:grid-cols-[minmax(0,clamp(240px,20%,304px))_minmax(0,1fr)]">
      <section
        aria-label={copy.list}
        className="min-w-0 bg-grouped-secondary px-3 pb-5 pt-5"
      >
        <div className="mb-3 flex items-center justify-between gap-2 px-2">
          <h2 className="m-0 text-title-3 font-bold">{copy.title}</h2>
          {formsLink}
        </div>
        <p className="m-0 mb-2 px-2 text-footnote text-label-secondary">
          {copy.period}
        </p>
        {capped && (
          <p className="m-0 mb-2 text-footnote text-label-secondary">
            {copy.capped}
          </p>
        )}
        {[
          {
            key: 'needs',
            label: copy.needsAction,
            rows: sorted.filter((r) => {
              const st = checkinReview(r);
              return st === 'pending' || st === 'late';
            }),
          },
          {
            key: 'history',
            label: copy.history,
            rows: sorted.filter((r) => {
              const st = checkinReview(r);
              return st !== 'pending' && st !== 'late';
            }),
          },
        ]
          .filter((group) => group.rows.length > 0)
          .map((group) => (
            <div key={group.key} className="grid gap-0.5">
              <h3 className="m-0 px-3 pb-1.5 pt-3.5 text-footnote font-semibold text-label-secondary">
                {group.label}
              </h3>
              <ul className="m-0 grid list-none gap-0.5 p-0">
                {group.rows.map((row) => {
                  const state = checkinReview(row);
                  const active = row.assignmentId === selectedId;
                  const badge = reviewBadge(row, copy);
                  const status = row.submittedAt
                    ? copy.form.Submitted
                    : (copy.form[row.formStatus] ?? row.formStatus);
                  return (
                    <li key={row.assignmentId}>
                      <button
                        type="button"
                        ref={active ? selectedRow : undefined}
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedId(row.assignmentId);
                          if (!desktop) setMobileDetailOpen(true);
                        }}
                        className="flex min-h-[var(--hit-min)] w-full items-center gap-3 rounded-xl continuous border-0 bg-transparent px-3 py-2.5 text-start text-label aria-pressed:bg-blue/10 hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span
                          aria-hidden
                          className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${state === 'reviewed' ? 'bg-green/10 text-green' : state === 'late' ? 'bg-red/10 text-red' : row.submittedAt ? 'bg-blue/10 text-blue' : 'bg-fill-quaternary text-label-tertiary'}`}
                        >
                          {state === 'reviewed' ? (
                            <Check size={16} />
                          ) : state === 'late' ? (
                            <Hourglass size={16} />
                          ) : row.submittedAt ? (
                            <Inbox size={16} />
                          ) : (
                            <Clock size={16} />
                          )}
                        </span>
                        <span className="grid min-w-0 flex-1 gap-0.5">
                          <span className="text-subheadline font-medium">
                            {row.submittedAt ? (
                              <bdi>{day.format(new Date(row.submittedAt))}</bdi>
                            ) : (
                              scheduledDay(row)
                            )}
                          </span>
                          {(row.submittedAt || status !== copy.scheduled) && (
                            <span className="text-footnote text-label-secondary">
                              {status}
                            </span>
                          )}
                        </span>
                        {badge.label && (
                          // Opaque base: the selected row's blue tint behind a red pill fails contrast in dark.
                          <span className="inline-flex rounded-full bg-grouped-secondary">
                            <StatusPill tone={badge.tone} dot>
                              {badge.label}
                            </StatusPill>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        {formsNote && (
          <p className="mx-2 mb-0 mt-4 text-footnote text-label-secondary">
            {formsNote}
          </p>
        )}
      </section>
      {desktop && (
        <section
          aria-live="polite"
          aria-label={copy.title}
          className="w-full min-w-0 px-6 pb-[60px] pt-6 lg:px-8"
        >
          {detail}
        </section>
      )}
    </div>
  );
}

type PreviousCheckin = { row: CheckinRow; form: CheckinForm; label: string };

const STATE_TONE: Record<CompareState, string> = {
  changed: 'text-blue',
  unchanged: 'text-label-secondary',
  new: 'text-green',
  removed: 'text-orange',
  missing: 'text-label-secondary',
};

function CheckinDetail({
  row,
  form,
  previous,
  copy,
  when,
  scheduled,
  measurements,
  action,
}: {
  row: CheckinRow;
  form: CheckinForm;
  previous: PreviousCheckin | null;
  copy: CheckinsCopy;
  when: (iso: string | null) => ReactNode;
  scheduled: ReactNode;
  measurements: readonly CheckinMeasurement[];
  action: ReactNode;
}) {
  const state = checkinReview(row);
  const badge = reviewBadge(row, copy);
  const lines: [string, ReactNode][] = [
    [copy.submitted, when(row.submittedAt) ?? copy.notSubmitted],
    [copy.due, when(row.followupDueAt) ?? '\u2014'],
    [copy.reviewedAt, when(row.reviewedAt ?? null) ?? '\u2014'],
  ];
  const byId = new Map(form.questions.map((q) => [q.id, q]));
  const answered = row.answers ?? {};
  const answerEntries = [
    ...form.questions.map((q) => q.id),
    ...Object.keys(answered).filter((id) => !byId.has(id)),
  ].flatMap((id) => {
    const text = formatCheckinAnswer(byId.get(id), answered[id]);
    return text === null
      ? []
      : [
          {
            id,
            label: byId.get(id)?.label ?? copy.fieldLabels[id] ?? id,
            text,
          },
        ];
  });
  const [comparing, setComparing] = useState(false);
  const comparison =
    comparing && previous && row.answers
      ? compareCheckins(
          { answers: row.answers, form },
          { answers: previous.row.answers ?? null, form: previous.form },
        )
      : null;
  const stateText = (state: CompareState) => copy.compare[state];
  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          aria-hidden
          className={`grid size-10 shrink-0 place-items-center rounded-xl continuous ${state === 'reviewed' ? 'bg-green/10 text-green' : state === 'late' ? 'bg-red/10 text-red' : row.submittedAt ? 'bg-blue/10 text-blue' : 'bg-fill-quaternary text-label-tertiary'}`}
        >
          {state === 'reviewed' ? (
            <Check size={18} />
          ) : state === 'late' ? (
            <Hourglass size={18} />
          ) : row.submittedAt ? (
            <Inbox size={18} />
          ) : (
            <Clock size={18} />
          )}
        </span>
        <div className="grid min-w-0 flex-1 basis-32 gap-0.5">
          <h2 className="m-0 text-title-3 font-bold text-label">
            <bdi>
              {row.submittedAt
                ? copy.form.Submitted
                : (copy.form[row.formStatus] ?? row.formStatus)}
            </bdi>
          </h2>
          <p className="m-0 text-footnote text-label-secondary">
            {when(row.submittedAt) ?? scheduled}
          </p>
        </div>
        {row.submittedAt && (
          <StatusPill tone={badge.tone} dot>
            {badge.label}
          </StatusPill>
        )}
        {action}
      </header>
      <dl className="m-0 grid min-h-[84px] grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] items-center gap-y-3 rounded-[14px] bg-grouped-secondary px-1 py-3.5">
        {lines.map(([k, v]) => (
          <div key={k} className="grid content-start gap-1 px-4">
            <dt className="text-subheadline text-label-secondary">{k}</dt>
            <dd className="m-0 text-subheadline text-label">{v}</dd>
          </div>
        ))}
      </dl>
      <section aria-label={copy.measurements} className="grid gap-2">
        <h3 className="m-0 text-headline font-semibold">{copy.measurements}</h3>
        {measurements.length === 0 ? (
          <p className="m-0 text-subheadline text-label-secondary">
            {copy.noMeasurements}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {measurements.map((m) => (
              <li
                key={m.id}
                className="inline-flex items-baseline gap-2 rounded-[10px] continuous bg-grouped-secondary px-3 py-2"
              >
                <bdi className="text-subheadline text-label-secondary">
                  {m.label}
                </bdi>
                <span className="text-subheadline font-semibold tabular-nums">
                  <bdi dir="ltr">{m.value}</bdi>
                  {m.unit ? (
                    <>
                      {' '}
                      <bdi>{m.unit}</bdi>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {answerEntries.length > 0 && (
        <section aria-label={copy.answers} className="grid gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="m-0 text-headline font-semibold">{copy.answers}</h3>
            {row.submittedAt && (
              <button
                type="button"
                role="switch"
                aria-checked={comparing}
                aria-label={copy.compare.on}
                disabled={!previous}
                title={previous ? undefined : copy.compare.none}
                onClick={() => setComparing((value) => !value)}
                className="group flex min-h-8 items-center gap-2 rounded-lg border-0 bg-transparent px-1.5 text-footnote font-medium text-label-secondary disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-[var(--hit-min)]"
              >
                {copy.compare.on}
                <span
                  className="relative h-[21px] w-[38px] shrink-0 rounded-full bg-fill-tertiary group-aria-checked:bg-tint-fill"
                  aria-hidden
                >
                  <span className="absolute start-0.5 top-0.5 size-[17px] rounded-full bg-white shadow-sm transition-[inset-inline-start] group-aria-checked:start-[19px] motion-reduce:transition-none" />
                </span>
              </button>
            )}
          </div>
          {comparison && !comparison.comparable && (
            <p role="status" className="m-0 text-footnote text-label-secondary">
              {copy.compare.differentForm}
            </p>
          )}
          {comparison && comparison.comparable ? (
            <>
              {!comparison.sameVersion && (
                <p
                  role="status"
                  className="m-0 text-footnote text-label-secondary"
                >
                  {copy.compare.version}
                </p>
              )}
              <dl className="m-0 grid gap-3">
                {comparison.items.map((item) => (
                  <div key={item.id} className="grid gap-1 pt-3 first:pt-0">
                    <dt className="flex items-baseline justify-between gap-3 text-footnote text-label-secondary">
                      <bdi>{item.label}</bdi>
                      <span className={STATE_TONE[item.state]}>
                        {stateText(item.state)}
                        {item.typeChanged
                          ? ` · ${copy.compare.typeChanged}`
                          : ''}
                      </span>
                    </dt>
                    <dd className="m-0 grid gap-0.5 text-subheadline text-label sm:grid-cols-2 sm:gap-4">
                      <span className="grid">
                        <span className="text-footnote text-label-secondary">
                          {copy.compare.thisCheckin}
                        </span>
                        <bdi>{item.current ?? copy.compare.noAnswer}</bdi>
                      </span>
                      <span className="grid">
                        <span className="text-footnote text-label-secondary">
                          {copy.compare.previous}
                          {previous ? ` · ${previous.label}` : ''}
                        </span>
                        <bdi>{item.previous ?? copy.compare.noAnswer}</bdi>
                      </span>
                      {item.delta !== null && item.delta !== 0 && (
                        <span className="text-footnote text-label-secondary tabular-nums sm:col-span-2">
                          <bdi dir="ltr">
                            {item.delta > 0 ? '+' : '−'}
                            {Math.abs(item.delta)}
                            {item.unit ? ` ${item.unit}` : ''}
                          </bdi>
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <dl className="m-0 grid rounded-[16px] bg-grouped-secondary px-5">
              {answerEntries.map((entry) => (
                <div key={entry.id} className="grid min-h-[76px] gap-2 py-4">
                  <dt className="text-[14px] font-medium text-label-secondary">
                    <bdi>{entry.label}</bdi>
                  </dt>
                  <dd className="m-0 text-[16px] leading-snug text-label">
                    <bdi>{entry.text}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </div>
  );
}
