'use client';

/*
 * Weekly check-in review (T9-1). Master-detail: queue of the trainer's own check-ins, inspector with
 * the answers (labelled from the form version the client answered, previous week beside them),
 * deadlines, Telegram contact and the explicit "Mark as reviewed" (Followed Up) action.
 * Opening a check-in or the Telegram link never records a follow-up. Disputes are read-only here.
 */
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck2,
  Check,
  Clock,
  MessageCircle,
  Scale,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  readCheckinSnapshotsAction,
  readPreviousCheckinAction,
} from '../../../app/(app)/trainer-actions';
import { confirmTrainerFollowupAction } from '../../../app/(app)/workforce/check-ins/actions';
import {
  labelAnswers,
  type AnswerLine,
} from '../../../lib/trainer-portal/checkin-answers';
import { useClock } from '../../../lib/trainer-portal/hooks';
import { remaining } from '../../../lib/trainer-portal/model';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import type { ReviewRow } from '../../../lib/trainer-portal/review-load';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ds/Overlays';
import { useShellCopy } from '../../shell/wo/hooks';
import { useTpPreview } from '../shell/preview';
import '../today/today.css';
import '../subscription/subscription.css';
import '../requests/requests.css';
import './review.css';

type Tab = 'review' | 'waiting' | 'done' | 'disputed';

const COPY = {
  en: {
    title: 'Check-ins',
    subtitle:
      'Weekly check-ins from your clients. Reply within 24 hours of each one.',
    tabs: {
      review: 'To review',
      waiting: 'Waiting on client',
      done: 'Reviewed',
      disputed: 'Disputed',
    },
    empty: {
      review: 'Nothing to review. You’re all caught up.',
      waiting: 'No check-ins are waiting on clients.',
      done: 'No reviewed check-ins in the last 90 days.',
      disputed: 'No disputed follow-ups.',
    },
    choose: 'Choose a check-in to read it.',
    back: 'All check-ins',
    sent: 'Sent',
    due: 'Reply by',
    expected: 'Expected',
    reviewedAt: 'Reviewed',
    answers: 'Answers',
    thisWeek: 'This check-in',
    previous: 'Previous',
    noPrevious: 'First check-in we have for this client.',
    answersLoading: 'Loading answers…',
    answersError: 'Answers didn’t load.',
    noAnswers: 'No answers recorded.',
    telegram: 'Message on Telegram',
    noTelegram: 'No Telegram username on file.',
    contactNote:
      'Opening the check-in or Telegram doesn’t mark it as reviewed.',
    waitingNote:
      'The client hasn’t sent this yet. Nothing is late on your side.',
    disputedNote: 'This follow-up is disputed. The Platform Owner reviews it.',
    cancel: 'Cancel',
    hours: '{n} h left',
    lateH: '{n} h late',
    days: '{n} d left',
    lateD: '{n} d late',
    mins: '{n} min left',
    lateM: '{n} min late',
    previewDone: 'Preview — nothing was saved.',
    error: 'Check-ins didn’t load.',
  },
  ar: {
    title: 'المتابعات',
    subtitle: 'المتابعات الأسبوعية من عملاءك. ردّ خلال 24 ساعة من كل واحدة.',
    tabs: {
      review: 'للمراجعة',
      waiting: 'مستنيين',
      done: 'اتراجعت',
      disputed: 'اعتراض',
    },
    empty: {
      review: 'مفيش حاجة تتراجع. إنت ماشي تمام.',
      waiting: 'مفيش متابعات مستنية العملاء.',
      done: 'مفيش متابعات اتراجعت في آخر 90 يوم.',
      disputed: 'مفيش متابعات عليها اعتراض.',
    },
    choose: 'اختار متابعة عشان تقراها.',
    back: 'كل المتابعات',
    sent: 'اتبعتت',
    due: 'ردّ قبل',
    expected: 'كان المفروض',
    reviewedAt: 'اتراجعت',
    answers: 'الإجابات',
    thisWeek: 'المتابعة دي',
    previous: 'اللي قبلها',
    noPrevious: 'دي أول متابعة عندنا للعميل ده.',
    answersLoading: 'بنحمّل الإجابات…',
    answersError: 'الإجابات ماتحمّلتش.',
    noAnswers: 'مفيش إجابات متسجلة.',
    telegram: 'ابعت على تيليجرام',
    noTelegram: 'مفيش يوزر تيليجرام متسجل.',
    contactNote: 'فتح المتابعة أو تيليجرام مش بيسجّلها إنها اتراجعت.',
    waitingNote: 'العميل لسه مابعتهاش. مفيش تأخير عليك.',
    disputedNote: 'المتابعة دي عليها اعتراض. صاحب المنصة هو اللي بيراجعه.',
    cancel: 'إلغاء',
    hours: 'فاضل {n} س',
    lateH: 'متأخر {n} س',
    days: 'فاضل {n} يوم',
    lateD: 'متأخر {n} يوم',
    mins: 'فاضل {n} د',
    lateM: 'متأخر {n} د',
    previewDone: 'معاينة — مفيش حاجة اتحفظت.',
    error: 'المتابعات ماتحمّلتش.',
  },
} as const;
type C = (typeof COPY)['en'] | (typeof COPY)['ar'];

const tabOf = (r: ReviewRow): Tab =>
  r.followupStatus === 'Disputed'
    ? 'disputed'
    : r.followupStatus === 'Followed Up'
      ? 'done'
      : r.formStatus === 'Submitted'
        ? 'review'
        : 'waiting';

const FORM_KEY = {
  Scheduled: 'workforce.checkin.formStatus.scheduled',
  'Awaiting Client': 'workforce.checkin.formStatus.awaitingClient',
  'Client Overdue': 'workforce.checkin.formStatus.clientOverdue',
  Submitted: 'workforce.checkin.formStatus.submitted',
} as const;
const FOLLOW_KEY = {
  Pending: 'workforce.checkin.followStatus.pending',
  'Followed Up': 'workforce.checkin.followStatus.followedUp',
  Late: 'workforce.checkin.followStatus.late',
  Disputed: 'workforce.checkin.followStatus.disputed',
} as const;

export function ReviewView({
  workspaceId,
  rows,
  serverNow,
  failed = false,
  previewSnapshots,
}: {
  workspaceId: string;
  rows: ReviewRow[];
  serverNow: number;
  failed?: boolean;
  previewSnapshots?: Record<string, unknown>;
}) {
  const { locale, dir, m } = useShellCopy();
  const msg = m as Record<string, string>;
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/trainer-check-ins';
  const params = useSearchParams();
  const now = useClock(serverNow);
  const [local, setLocal] = useState<Record<string, string>>({});
  const all = useMemo(
    () =>
      rows.map((r) =>
        local[r.assignmentId]
          ? {
              ...r,
              followupStatus: 'Followed Up' as const,
              followupAt: local[r.assignmentId]!,
            }
          : r,
      ),
    [rows, local],
  );
  const selectedId = params.get('assignment');
  const selected = all.find((r) => r.assignmentId === selectedId) ?? null;
  const [tab, setTab] = useState<Tab>(selected ? tabOf(selected) : 'review');

  const select = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('assignment', id);
    else next.delete('assignment');
    window.history.replaceState(null, '', `${pathname}?${next.toString()}`);
  };

  const sorted = useMemo(() => {
    const key = (r: ReviewRow) =>
      Date.parse(r.followupDueAt ?? r.submittedAt ?? r.scheduledAt);
    return [...all].sort((a, b) =>
      tabOf(a) === 'done' && tabOf(b) === 'done'
        ? Date.parse(b.followupAt ?? '') - Date.parse(a.followupAt ?? '')
        : key(a) - key(b),
    );
  }, [all]);
  const counts = { review: 0, waiting: 0, done: 0, disputed: 0 } as Record<
    Tab,
    number
  >;
  for (const r of all) counts[tabOf(r)] += 1;
  const list = sorted.filter((r) => tabOf(r) === tab);

  const fmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  );
  const left = (iso: string) => {
    const r = remaining(iso, now);
    const tpl = r.late
      ? { minutes: c.lateM, hours: c.lateH, days: c.lateD }[r.unit]
      : { minutes: c.mins, hours: c.hours, days: c.days }[r.unit];
    return {
      late: r.late,
      text: tpl.replace('{n}', String(r.n)),
      soon: !r.late && Date.parse(iso) - now < 6 * 3_600_000,
    };
  };

  if (failed)
    return (
      <div className="tp-req" dir={dir}>
        <div className="tp-empty">
          <AlertTriangle size={22} aria-hidden />
          <p className="m-0">{c.error}</p>
        </div>
      </div>
    );

  return (
    <div
      className="tp-req tp-rev"
      data-tour="tp-checkins-list"
      dir={dir}
      data-has-selection={selected ? true : undefined}
    >
      <div className="tp-req-list-pane">
        <header className="grid gap-1 px-1">
          <h1 className="tp-page-title" data-tour="tp-title">
            {c.title}
          </h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {c.subtitle}
          </p>
        </header>
        <div
          className="tp-seg tp-req-tabs tp-rev-tabs"
          data-tour="tp-checkins-filter"
          role="group"
          aria-label={c.title}
        >
          {(
            [
              'review',
              'waiting',
              'done',
              ...(counts.disputed ? (['disputed'] as const) : []),
            ] as Tab[]
          ).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {c.tabs[key]}
              {counts[key] ? (
                <span className="tp-req-count">{counts[key]}</span>
              ) : null}
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <div className="tp-empty">
            <CalendarCheck2 size={24} aria-hidden />
            <p className="m-0">{c.empty[tab]}</p>
          </div>
        ) : (
          <ul className="tp-req-list">
            {list.map((r) => {
              const d =
                tab === 'review' && r.followupDueAt
                  ? left(r.followupDueAt)
                  : null;
              return (
                <li key={r.assignmentId}>
                  <button
                    type="button"
                    className="tp-req-item"
                    aria-current={
                      r.assignmentId === selected?.assignmentId
                        ? 'true'
                        : undefined
                    }
                    data-late={r.followupStatus === 'Late' || undefined}
                    onClick={() => select(r.assignmentId)}
                  >
                    <span className="tp-req-item-top">
                      <span className="tp-req-food">{r.clientName}</span>
                      {d ? (
                        <span
                          className="tp-due"
                          data-tone={d.late ? 'late' : d.soon ? 'soon' : 'calm'}
                        >
                          <Clock size={13} aria-hidden />
                          {d.text}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-footnote text-label-secondary">
                      {tab === 'waiting'
                        ? `${msg[FORM_KEY[r.formStatus]] ?? ''} · ${fmt.format(new Date(r.scheduledAt))}`
                        : tab === 'done' && r.followupAt
                          ? `${c.reviewedAt} ${fmt.format(new Date(r.followupAt))}`
                          : r.submittedAt
                            ? `${c.sent} ${fmt.format(new Date(r.submittedAt))}`
                            : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <section className="tp-req-detail" aria-live="polite">
        {selected ? (
          <Inspector
            key={selected.assignmentId}
            row={selected}
            all={all}
            c={c}
            msg={msg}
            locale={locale === 'ar' ? 'ar' : 'en'}
            fmt={fmt}
            left={left}
            preview={preview}
            previewSnapshots={previewSnapshots}
            workspaceId={workspaceId}
            onBack={() => select(null)}
            onReviewed={(id) => {
              setLocal((prev) => ({ ...prev, [id]: new Date().toISOString() }));
              if (!preview) router.refresh();
            }}
          />
        ) : (
          <div className="tp-req-card tp-req-placeholder tp-empty">
            <CalendarCheck2 size={24} aria-hidden />
            <p className="m-0">{c.choose}</p>
          </div>
        )}
      </section>
    </div>
  );
}

function Inspector({
  row,
  all,
  c,
  msg,
  locale,
  fmt,
  left,
  preview,
  previewSnapshots,
  workspaceId,
  onBack,
  onReviewed,
}: {
  row: ReviewRow;
  all: ReviewRow[];
  c: C;
  msg: Record<string, string>;
  locale: 'en' | 'ar';
  fmt: Intl.DateTimeFormat;
  left: (iso: string) => { late: boolean; text: string; soon: boolean };
  preview: boolean;
  previewSnapshots?: Record<string, unknown>;
  workspaceId: string;
  onBack: () => void;
  onReviewed: (assignmentId: string) => void;
}) {
  const ownPrev = useMemo(
    () =>
      all
        .filter(
          (r) =>
            r.clientId === row.clientId &&
            r.submittedAt &&
            r.assignmentId !== row.assignmentId &&
            Date.parse(r.scheduledAt) < Date.parse(row.scheduledAt),
        )
        .sort(
          (a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt),
        )[0] ?? null,
    [all, row],
  );
  // TP-BG-17: when the previous check-in was answered under another trainer it is not in this
  // trainer's own list; read it from the client's history (answers only, no reviewer identity).
  const [history, setHistory] = useState<{
    key: string;
    prev: { assignmentId: string; answers: Record<string, unknown> } | null;
  } | null>(null);
  useEffect(() => {
    if (preview || ownPrev || !row.answers) return;
    let live = true;
    const beforeDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(Date.parse(row.scheduledAt));
    readPreviousCheckinAction({
      workspaceId,
      clientId: row.clientId,
      excludeAssignmentId: row.assignmentId,
      beforeDate,
    })
      .then((r) => {
        if (live && r.status === 'ok')
          setHistory({ key: row.assignmentId, prev: r.previous });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [preview, ownPrev, row, workspaceId]);
  const prev =
    ownPrev ??
    (history && history.key === row.assignmentId ? history.prev : null);
  const [snaps, setSnaps] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ok'; snapshots: Record<string, unknown> }
  >(() =>
    preview || !row.answers
      ? { status: 'ok', snapshots: previewSnapshots ?? {} }
      : { status: 'loading' },
  );
  useEffect(() => {
    if (preview || !row.answers) return;
    let live = true;
    readCheckinSnapshotsAction({
      workspaceId,
      clientId: row.clientId,
      assignmentIds: [row.assignmentId, ...(prev ? [prev.assignmentId] : [])],
    })
      .then(
        (r) =>
          live &&
          setSnaps(
            r.status === 'ok'
              ? { status: 'ok', snapshots: r.snapshots }
              : { status: 'error' },
          ),
      )
      .catch(() => live && setSnaps({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [preview, row, prev, workspaceId]);

  const lines: AnswerLine[] =
    snaps.status === 'ok' && row.answers
      ? labelAnswers(
          row.answers,
          snaps.snapshots[row.assignmentId] ??
            (preview ? snaps.snapshots['*'] : undefined),
          prev?.answers ?? null,
          locale,
        )
      : [];

  const [asking, setAsking] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'good' | 'bad';
    text: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const canReview =
    row.formStatus === 'Submitted' &&
    (row.followupStatus === 'Pending' || row.followupStatus === 'Late');
  const review = () =>
    startTransition(async () => {
      if (preview) {
        onReviewed(row.assignmentId);
        setFeedback({ tone: 'good', text: c.previewDone });
        return;
      }
      const result = await confirmTrainerFollowupAction({
        workspaceId,
        assignmentId: row.assignmentId,
        currentFollowupStatus: row.followupStatus,
      }).catch(() => ({ status: 'error' as const }));
      if (result.status === 'ok' || result.status === 'already_recorded') {
        onReviewed(row.assignmentId);
        setFeedback({
          tone: 'good',
          text:
            msg[
              result.status === 'ok'
                ? 'workforce.checkin.followUp.success'
                : 'workforce.checkin.followUp.alreadyRecorded'
            ] ?? '',
        });
      } else
        setFeedback({
          tone: 'bad',
          text: msg['workforce.checkin.followUp.error'] ?? '',
        });
    });

  const due = row.followupDueAt && canReview ? left(row.followupDueAt) : null;
  const tg = row.telegram?.replace(/^@/, '') ?? null;

  return (
    <article className="tp-req-card" aria-labelledby="tp-rev-title">
      <button type="button" className="tp-req-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden className="rtl:-scale-x-100" />
        {c.back}
      </button>
      <header className="grid gap-2">
        <h2 id="tp-rev-title" className="m-0 text-title-3 font-semibold">
          <Link
            href={tpClientHref(row.clientId, workspaceId, preview, 'checkins')}
            className="tp-row-name"
          >
            {row.clientName}
          </Link>
        </h2>
        <div className="flex flex-wrap gap-2">
          <span
            className="tp-pill"
            data-tone={
              row.formStatus === 'Submitted'
                ? 'good'
                : row.formStatus === 'Client Overdue'
                  ? 'warn'
                  : undefined
            }
          >
            {msg[FORM_KEY[row.formStatus]]}
          </span>
          {row.formStatus === 'Submitted' ? (
            <span
              className="tp-pill"
              data-tone={
                row.followupStatus === 'Followed Up'
                  ? 'good'
                  : row.followupStatus === 'Late'
                    ? 'bad'
                    : row.followupStatus === 'Disputed'
                      ? 'warn'
                      : undefined
              }
            >
              {msg[FOLLOW_KEY[row.followupStatus]]}
            </span>
          ) : null}
        </div>
      </header>

      <dl className="tp-rev-times">
        <div>
          <dt>{row.submittedAt ? c.sent : c.expected}</dt>
          <dd>{fmt.format(new Date(row.submittedAt ?? row.scheduledAt))}</dd>
        </div>
        {row.followupDueAt && row.formStatus === 'Submitted' ? (
          <div>
            <dt>{c.due}</dt>
            <dd>
              {fmt.format(new Date(row.followupDueAt))}
              {due ? (
                <span
                  className="tp-due"
                  data-tone={due.late ? 'late' : due.soon ? 'soon' : 'calm'}
                >
                  <Clock size={13} aria-hidden />
                  {due.text}
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {row.followupAt && row.followupStatus === 'Followed Up' ? (
          <div>
            <dt>{c.reviewedAt}</dt>
            <dd>{fmt.format(new Date(row.followupAt))}</dd>
          </div>
        ) : null}
      </dl>

      {row.followupStatus === 'Late' ? (
        <p className="tp-req-status" data-state="open">
          <AlertTriangle size={16} aria-hidden />
          <span>{msg['workforce.checkin.lateWarning']}</span>
        </p>
      ) : null}
      {row.formStatus !== 'Submitted' ? (
        <p className="tp-req-status" data-state="approved">
          <Clock size={16} aria-hidden />
          <span>{c.waitingNote}</span>
        </p>
      ) : null}
      {row.followupStatus === 'Disputed' ? (
        <p className="tp-req-status">
          <Scale size={16} aria-hidden />
          <span>{c.disputedNote}</span>
        </p>
      ) : null}

      {row.formStatus === 'Submitted' ? (
        <section aria-labelledby="tp-rev-answers" className="grid gap-2">
          <h3 id="tp-rev-answers" className="m-0 text-headline font-semibold">
            {c.answers}
          </h3>
          {!row.answers ? (
            <p className="tp-muted m-0">{c.noAnswers}</p>
          ) : snaps.status === 'loading' ? (
            <div className="grid gap-2" aria-busy="true">
              <span className="tp-skel h-10 rounded-lg" />
              <span className="tp-skel h-10 rounded-lg" />
              <span className="sr-only">{c.answersLoading}</span>
            </div>
          ) : snaps.status === 'error' ? (
            <p className="tp-muted m-0">{c.answersError}</p>
          ) : (
            <>
              <table className="tp-rev-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">{c.answers}</span>
                    </th>
                    <th scope="col">{c.thisWeek}</th>
                    {prev ? <th scope="col">{c.previous}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <th scope="row">{l.label}</th>
                      <td>
                        <bdi>{l.value || '—'}</bdi>
                        {l.delta ? (
                          <span
                            className="tp-rev-delta"
                            data-dir={l.delta > 0 ? 'up' : 'down'}
                          >
                            {l.delta > 0 ? '+' : '−'}
                            {Math.abs(Math.round(l.delta * 100) / 100)}
                          </span>
                        ) : null}
                      </td>
                      {prev ? (
                        <td className="tp-muted">
                          <bdi>{l.previous || '—'}</bdi>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!prev ? <p className="tp-muted m-0">{c.noPrevious}</p> : null}
            </>
          )}
        </section>
      ) : null}

      <div className="tp-req-actions">
        {canReview ? (
          <button
            type="button"
            className="tp-sub-btn"
            data-variant="primary"
            disabled={pending}
            onClick={() => setAsking(true)}
          >
            <Check size={16} aria-hidden />
            {msg['workforce.checkin.followUp.action']}
          </button>
        ) : null}
        {tg ? (
          <a
            className="tp-sub-btn"
            data-variant="secondary"
            href={`https://t.me/${encodeURIComponent(tg)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={16} aria-hidden />
            {c.telegram}
          </a>
        ) : (
          <span className="tp-muted">{c.noTelegram}</span>
        )}
      </div>
      {canReview ? <p className="tp-sub-hint m-0">{c.contactNote}</p> : null}
      {feedback ? (
        <p
          className="tp-req-status m-0"
          data-state={feedback.tone === 'good' ? 'approved' : 'open'}
          role="status"
        >
          {feedback.text}
        </p>
      ) : null}

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="grid gap-4">
          <DialogTitle className="m-0 text-title-3 font-semibold">
            {msg['workforce.checkin.followUp.confirmTitle']}
          </DialogTitle>
          <DialogDescription className="m-0 text-subheadline text-label-secondary">
            {msg['workforce.checkin.followUp.confirmBody']}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="plain"
              onClick={() => setAsking(false)}
            >
              {c.cancel}
            </button>
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="primary"
              onClick={() => {
                setAsking(false);
                review();
              }}
            >
              {msg['workforce.checkin.followUp.action']}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}
