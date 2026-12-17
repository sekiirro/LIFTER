'use client';

/*
 * P14W-R /workforce/check-ins (W9 from-scratch rebuild, spec 027 FR-030, S93-PO-16).
 * Flat review queue inside the WO shell, Apple DS only:
 * - C35 tabs (Needs review / Reviewed / Late / All), C42 Select (form status), DS SegmentedControl (time window)
 * - C55 Item rows, DS StatusPill; one DOM for every width (container-relative, no duplicated card list)
 * - Mark as reviewed: C41 Loading Button -> C34 Alert Dialog -> C42 toast-save feedback (success / failure / stale)
 * - The review is recorded under the actual actor and gives no trainer points (FR-030); the RPC is idempotent, so a
 *   row someone else already reviewed resolves as "already recorded" and a lost-access row shows a stale notice.
 * - PO only: follow-up dispute list and resolve (function unchanged).
 */
import { useId, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import { numberingLocale } from '../../lib/i18n/format';
import { getMessages, type MessageKey, type Messages } from '../../lib/i18n';
import { Button } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { StatusPill, type Tone } from '../ds/StatusPill';
import { Alert } from '../ui/Alert';
import { AlertDialog } from '../ui/AlertDialog';
import { AnimatedNavTabs } from '../ui/AnimatedNavTabs';
import { Bidi } from '../ui/Bidi';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../ui/Item';
import { LoadingButton, type AsyncActionStatus } from '../ui/LoadingButton';
import { Select } from '../ui/Select';
import { EmptyState, NoResults, ErrorState } from '../ui/States';
import { ToastSave } from '../ui/ToastSave';
import { canonicalPointInput } from '../../lib/workforce/manual-points';
import type {
  TrainerCheckinRow,
  FormStatus,
  FollowupStatus,
  FormStatusFilter,
} from '../../lib/workforce/types';

export type FollowupDispute = {
  dispute_id: string;
  assignment_id: string;
  workspace_id: string;
  responsible_trainer_id: string | null;
  reason_code: string;
  state: 'open' | 'resolved';
  outcome: 'valid' | 'falseFollowUp' | 'additionalPenalty' | null;
  additional_amount: string | null;
  opened_at: string;
  resolved_at: string | null;
  opened_by_user_id: string;
  resolved_by_user_id: string | null;
};

type DisputeOutcome = 'valid' | 'falseFollowUp' | 'additionalPenalty';
type Tab = 'review' | 'reviewed' | 'late' | 'all';

// S73-PO-8 approved labels; unknown codes show no raw identifier.
function getDisputeReasonLabel(messages: Messages, code: string): string {
  const key = `workforce.checkin.dispute.reason.${code}` as MessageKey;
  return messages[key] ?? '—';
}

export function formatCairoDateTime(
  isoString: string | null | undefined,
  locale: Locale,
): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(numberingLocale(locale), {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '—';
  }
}

const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, value),
    text,
  );

function renderWindowNote(template: string, from: string, to: string) {
  return template.split(/(\{from\}|\{to\})/).map((part, index) => {
    if (part === '{from}') return <bdi key={`from-${index}`}>{from}</bdi>;
    if (part === '{to}') return <bdi key={`to-${index}`}>{to}</bdi>;
    return part;
  });
}

const hasLateHistory = (item: TrainerCheckinRow) =>
  item.followup_status === 'Late' ||
  Boolean(item.followup_history?.some((h) => h.status === 'Late'));

/** Only a submitted check-in that is not yet reviewed can be marked as reviewed (FR-030). */
const canReview = (item: TrainerCheckinRow) =>
  item.form_status === 'Submitted' && item.followup_status !== 'Followed Up';

const WINDOWS = [30, 60, 90] as const;

export type TrainerCheckinsViewProps = {
  /** Deep link (Team Overview): show only this responsible trainer's check-ins. */
  trainerId?: string | null;
  /** Link that removes the trainer filter. */
  clearTrainerHref?: string;
  workspaceId: string;
  locale: Locale;
  checkins: TrainerCheckinRow[];
  denied?: boolean;
  error?: boolean;
  onRetry?: () => void;
  hasMore?: boolean;
  onLoadMore?: (offset: number) => Promise<{
    status: 'ok' | 'denied' | 'error';
    checkins?: TrainerCheckinRow[];
  }>;
  confirmFollowup: (params: {
    workspaceId: string;
    assignmentId: string;
    currentFollowupStatus: string;
  }) => Promise<{ status: string; transitionId?: string }>;
  /** Cairo window shown (YYYY-MM-DD). `windowDays` = days back from `windowToday` (30/60/90 highlight a preset). */
  windowFrom?: string;
  windowTo?: string;
  windowToday?: string;
  windowDays?: number;
  disputes?: FollowupDispute[];
  disputesHasMore?: boolean;
  onLoadMoreDisputes?: (cursor: {
    afterOpenedAt: string;
    afterDisputeId: string;
  }) => Promise<{
    status: 'ok' | 'denied' | 'error';
    disputes?: FollowupDispute[];
    hasMore?: boolean;
  }>;
  resolveDispute?: (input: {
    workspaceId: string;
    disputeId: string;
    outcome: DisputeOutcome;
    additionalAmount: string | null;
    idempotencyKey: string;
  }) => Promise<{ status: string }>;
};

type Feedback = {
  state: 'loading' | 'success' | 'error';
  text: string;
  stale?: boolean;
  retryRow?: TrainerCheckinRow;
} | null;

export function TrainerCheckinsView({
  workspaceId,
  locale,
  checkins: initialCheckins,
  denied = false,
  error = false,
  onRetry,
  hasMore = false,
  onLoadMore,
  confirmFollowup,
  windowFrom,
  windowTo,
  windowToday,
  windowDays,
  disputes: initialDisputes,
  disputesHasMore = false,
  onLoadMoreDisputes,
  resolveDispute,
  trainerId = null,
  clearTrainerHref,
}: TrainerCheckinsViewProps) {
  const messages: Messages = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();
  const formStatusId = useId();

  const [rowsState, setRowsState] = useState({
    workspaceId,
    locale,
    source: initialCheckins,
    items: initialCheckins,
  });
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pageHasMore, setPageHasMore] = useState(hasMore);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [locallyDenied, setLocallyDenied] = useState(false);
  const rowsMatchProps =
    rowsState.workspaceId === workspaceId &&
    rowsState.locale === locale &&
    rowsState.source === initialCheckins;
  const items = rowsMatchProps ? rowsState.items : initialCheckins;
  const replaceItems = (
    update: (rows: TrainerCheckinRow[]) => TrainerCheckinRow[],
  ) => {
    setRowsState((state) => {
      const current =
        state.workspaceId === workspaceId &&
        state.locale === locale &&
        state.source === initialCheckins
          ? state.items
          : initialCheckins;
      return {
        workspaceId,
        locale,
        source: initialCheckins,
        items: update(current),
      };
    });
  };
  const [tab, setTab] = useState<Tab>(() =>
    initialCheckins.some(canReview) ? 'review' : 'all',
  );
  const [formFilter, setFormFilter] = useState<FormStatusFilter>('all');
  const [confirmRow, setConfirmRow] = useState<TrainerCheckinRow | null>(null);
  const [active, setActive] = useState<{
    id: string;
    status: AsyncActionStatus;
  } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [staleState, setStaleState] = useState<{
    workspaceId: string;
    locale: Locale;
    source: TrainerCheckinRow[];
    ids: string[];
  }>({
    workspaceId,
    locale,
    source: initialCheckins,
    ids: [],
  });
  const staleIds =
    staleState.workspaceId === workspaceId &&
    staleState.locale === locale &&
    staleState.source === initialCheckins
      ? staleState.ids
      : [];
  const markRowStale = (assignmentId: string) => {
    setStaleState((state) => {
      const current =
        state.workspaceId === workspaceId &&
        state.locale === locale &&
        state.source === initialCheckins
          ? state.ids
          : [];
      if (current.includes(assignmentId)) return state;
      return {
        workspaceId,
        locale,
        source: initialCheckins,
        ids: [...current, assignmentId],
      };
    });
  };
  const clearStale = () => {
    setStaleState({
      workspaceId,
      locale,
      source: initialCheckins,
      ids: [],
    });
  };
  const [isPending, startTransition] = useTransition();
  const [disputesState, setDisputesState] = useState({
    workspaceId,
    locale,
    source: initialDisputes,
    items: initialDisputes ?? [],
    hasMore: disputesHasMore,
  });
  const disputesMatchProps =
    disputesState.workspaceId === workspaceId &&
    disputesState.locale === locale &&
    disputesState.source === initialDisputes;
  const disputes = disputesMatchProps
    ? disputesState.items
    : (initialDisputes ?? []);
  const disputesHaveMore = disputesMatchProps
    ? disputesState.hasMore
    : disputesHasMore;
  const [isLoadingDisputes, setIsLoadingDisputes] = useState(false);
  const [selectedDispute, setSelectedDispute] =
    useState<FollowupDispute | null>(null);
  const [disputeOutcome, setDisputeOutcome] = useState<DisputeOutcome>('valid');
  const [additionalAmount, setAdditionalAmount] = useState('');
  const [disputeResult, setDisputeResult] = useState<
    'success' | 'duplicate' | 'error' | 'denied' | null
  >(null);
  const replaceDisputes = (
    update: (rows: FollowupDispute[]) => FollowupDispute[],
    hasMore?: boolean,
  ) => {
    setDisputesState((state) => {
      const current =
        state.workspaceId === workspaceId &&
        state.locale === locale &&
        state.source === initialDisputes
          ? state.items
          : (initialDisputes ?? []);
      return {
        workspaceId,
        locale,
        source: initialDisputes,
        items: update(current),
        hasMore:
          hasMore ??
          (disputesMatchProps ? disputesState.hasMore : disputesHasMore),
      };
    });
  };
  const canonicalAdditionalAmount = canonicalPointInput(
    additionalAmount,
    'deduct',
  );

  // Paging offsets stay on `items` (unfiltered); only what is shown is scoped.
  const scoped = useMemo(
    () =>
      trainerId
        ? items.filter((row) => row.responsible_trainer_id === trainerId)
        : items,
    [items, trainerId],
  );

  const tabRows = useMemo(
    () => ({
      review: scoped.filter(canReview),
      reviewed: scoped.filter((row) => row.followup_status === 'Followed Up'),
      late: scoped.filter(hasLateHistory),
      all: scoped,
    }),
    [scoped],
  );
  const filteredItems = useMemo(
    () =>
      tabRows[tab].filter(
        (item) => formFilter === 'all' || item.form_status === formFilter,
      ),
    [tabRows, tab, formFilter],
  );

  // If permission denied, show only the denied message without disclosing data existence
  if (denied || locallyDenied) {
    return (
      <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-5 px-4 py-6 md:px-5 md:py-8">
        <div
          className="rounded-xl border border-separator bg-grouped-secondary p-6 text-center text-label continuous"
          role="alert"
          data-testid="workforce-denied"
        >
          <h2 className="m-0 text-title-3 font-semibold text-label">
            {messages['workforce.checkin.denied']}
          </h2>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-5 px-4 py-6 md:px-5 md:py-8">
        <header className="grid min-w-0 gap-1">
          <h1 className="m-0 text-title-1 text-label">
            {messages['workforce.checkin.title']}
          </h1>
        </header>
        <ErrorState
          title={messages['workforce.checkin.loadError']}
          retryLabel={messages['states.retry']}
          onRetry={onRetry ?? (() => window.location.reload())}
        />
      </main>
    );
  }

  const markReviewedLocally = (assignmentId: string) =>
    replaceItems((prev) =>
      prev.map((row) =>
        row.assignment_id === assignmentId
          ? {
              ...row,
              followup_status: 'Followed Up',
              followup_at: row.followup_at ?? new Date().toISOString(),
            }
          : row,
      ),
    );

  const runReview = (row: TrainerCheckinRow) => {
    setConfirmRow(null);
    setActive({ id: row.assignment_id, status: 'pending' });
    setFeedback({ state: 'loading', text: messages['s93.checkins.saving'] });
    startTransition(async () => {
      try {
        const result = await confirmFollowup({
          workspaceId,
          assignmentId: row.assignment_id,
          currentFollowupStatus: row.followup_status,
        });
        if (result.status === 'ok' || result.status === 'already_recorded') {
          markReviewedLocally(row.assignment_id);
          setActive({ id: row.assignment_id, status: 'success' });
          setFeedback({
            state: 'success',
            text:
              result.status === 'ok'
                ? messages['workforce.checkin.followUp.success']
                : messages['workforce.checkin.followUp.alreadyRecorded'],
          });
          router.refresh();
        } else if (result.status === 'denied') {
          // Access or assignment lost since this list loaded: stale, not a retryable failure.
          setActive(null);
          markRowStale(row.assignment_id);
          setFeedback({
            state: 'error',
            text: `${messages['s93.checkins.staleTitle']}. ${messages['s93.checkins.staleBody']}`,
            stale: true,
          });
        } else {
          setActive({ id: row.assignment_id, status: 'error' });
          setFeedback({
            state: 'error',
            text: messages['workforce.checkin.followUp.error'],
            retryRow: row,
          });
        }
      } catch {
        setActive({ id: row.assignment_id, status: 'error' });
        setFeedback({
          state: 'error',
          text: messages['workforce.checkin.followUp.error'],
          retryRow: row,
        });
      }
    });
  };

  const handleLoadMore = async () => {
    if (!onLoadMore || isLoadingMore) return;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const result = await onLoadMore(items.length);
      if (result.status === 'denied') {
        replaceItems(() => []);
        setLocallyDenied(true);
        setConfirmRow(null);
      } else if (result.status === 'ok') {
        const nextRows = result.checkins ?? [];
        setPageHasMore(nextRows.length === 100);
        replaceItems((current) => {
          const seen = new Set(current.map((row) => row.assignment_id));
          return [
            ...current,
            ...nextRows.filter((row) => !seen.has(row.assignment_id)),
          ];
        });
      } else {
        setLoadMoreError(true);
      }
    } catch {
      setLoadMoreError(true);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleLoadMoreDisputes = async () => {
    const last = disputes.at(-1);
    if (!last || !onLoadMoreDisputes || isLoadingDisputes) return;
    setIsLoadingDisputes(true);
    setDisputeResult(null);
    try {
      const result = await onLoadMoreDisputes({
        afterOpenedAt: last.opened_at,
        afterDisputeId: last.dispute_id,
      });
      if (result.status === 'ok') {
        replaceDisputes((current) => {
          const existing = new Set(current.map((item) => item.dispute_id));
          return [
            ...current,
            ...(result.disputes ?? []).filter(
              (item) => !existing.has(item.dispute_id),
            ),
          ];
        }, result.hasMore === true);
      } else {
        setDisputeResult(result.status === 'denied' ? 'denied' : 'error');
      }
    } catch {
      setDisputeResult('error');
    } finally {
      setIsLoadingDisputes(false);
    }
  };

  const handleResolveDispute = () => {
    if (!selectedDispute || !resolveDispute) return;
    if (disputeOutcome === 'additionalPenalty' && !canonicalAdditionalAmount)
      return;
    startTransition(async () => {
      try {
        const result = await resolveDispute({
          workspaceId,
          disputeId: selectedDispute.dispute_id,
          outcome: disputeOutcome,
          additionalAmount:
            disputeOutcome === 'additionalPenalty'
              ? canonicalAdditionalAmount
              : null,
          idempotencyKey: crypto.randomUUID(),
        });
        if (result.status === 'ok') {
          setDisputeResult('success');
          setSelectedDispute(null);
          router.refresh();
        } else if (result.status === 'already_resolved') {
          setDisputeResult('duplicate');
        } else if (result.status === 'denied') {
          setDisputeResult('denied');
        } else {
          setDisputeResult('error');
        }
      } catch {
        setDisputeResult('error');
      }
    });
  };

  const formLabel = (status: FormStatus) =>
    ({
      Scheduled: messages['workforce.checkin.formStatus.scheduled'],
      'Awaiting Client':
        messages['workforce.checkin.formStatus.awaitingClient'],
      'Client Overdue': messages['workforce.checkin.formStatus.clientOverdue'],
      Submitted: messages['workforce.checkin.formStatus.submitted'],
    })[status];
  const formTone = (status: FormStatus): Tone =>
    status === 'Submitted'
      ? 'green'
      : status === 'Client Overdue'
        ? 'red'
        : status === 'Awaiting Client'
          ? 'orange'
          : 'gray';
  const followLabel = (status: FollowupStatus) =>
    ({
      Pending: messages['workforce.checkin.followStatus.pending'],
      'Followed Up': messages['workforce.checkin.followStatus.followedUp'],
      Late: messages['workforce.checkin.followStatus.late'],
      Disputed: messages['workforce.checkin.followStatus.disputed'],
    })[status];
  const followTone = (status: FollowupStatus): Tone =>
    status === 'Followed Up'
      ? 'green'
      : status === 'Late'
        ? 'red'
        : status === 'Disputed'
          ? 'orange'
          : 'blue';

  const num = (value: number) => value.toLocaleString(numberingLocale(locale));
  const tabs = [
    {
      id: 'review',
      label: `${messages['s93.checkins.tabReview']} (${num(tabRows.review.length)})`,
    },
    {
      id: 'reviewed',
      label: `${messages['s93.checkins.tabReviewed']} (${num(tabRows.reviewed.length)})`,
    },
    {
      id: 'late',
      label: `${messages['s93.checkins.tabLate']} (${num(tabRows.late.length)})`,
    },
    {
      id: 'all',
      label: `${messages['s93.checkins.tabAll']} (${num(scoped.length)})`,
    },
  ];

  const changeWindow = (days: number) => {
    if (!windowToday) return;
    const today = new Date(`${windowToday}T00:00:00Z`);
    if (Number.isNaN(today.getTime())) return;
    const params = new URLSearchParams(window.location.search);
    params.set(
      'from',
      new Date(today.getTime() - days * 86_400_000).toISOString().slice(0, 10),
    );
    params.set(
      'to',
      new Date(today.getTime() + 14 * 86_400_000).toISOString().slice(0, 10),
    );
    router.push(`${window.location.pathname}?${params.toString()}`);
  };

  const emptyTabText =
    tab === 'review'
      ? messages['s93.checkins.noReviewNeeded']
      : messages['s93.checkins.noMatchesTab'];

  const countText = fill(
    pageHasMore
      ? messages['s93.checkins.countMore']
      : messages['s93.checkins.count'],
    { shown: num(filteredItems.length), total: num(scoped.length) },
  );

  const list =
    scoped.length === 0 ? (
      <EmptyState title={messages['workforce.checkin.empty']} />
    ) : filteredItems.length === 0 ? (
      formFilter !== 'all' ? (
        <NoResults title={messages['workforce.checkin.noResults']} />
      ) : (
        <p className="m-0 py-6 text-subheadline text-label-secondary">
          {emptyTabText}
        </p>
      )
    ) : (
      <ItemGroup
        aria-label={messages['s93.checkins.resultLabel']}
        className="gap-1"
        data-testid="trainer-checkins-list"
      >
        {filteredItems.map((item) => {
          const late = hasLateHistory(item);
          const reviewed = item.followup_status === 'Followed Up';
          const Icon = reviewed ? CheckCircle2 : late ? AlertTriangle : Clock3;
          const mine =
            active?.id === item.assignment_id ? active.status : 'idle';
          const isStale = staleIds.includes(item.assignment_id);
          return (
            <Item
              key={item.assignment_id}
              data-testid={`checkin-row-${item.assignment_id}`}
              data-assignment-id={item.assignment_id}
              className="@container items-start rounded-xl px-2 py-3 hover:bg-fill-quaternary/60"
            >
              <div className="flex min-w-0 flex-1 basis-full items-start gap-3 @md:basis-0">
                <ItemMedia variant="icon" aria-hidden>
                  <Icon />
                </ItemMedia>
                <ItemContent className="basis-auto gap-1.5">
                  <ItemTitle className="flex-col items-start gap-1.5 @sm:flex-row @sm:flex-wrap @sm:items-center @sm:gap-x-2 @sm:gap-y-1">
                    <bdi
                      className="[overflow-wrap:anywhere]"
                      data-field="client-name"
                    >
                      {item.client_name}
                    </bdi>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone={followTone(item.followup_status)}>
                        {followLabel(item.followup_status)}
                      </StatusPill>
                      <StatusPill tone={formTone(item.form_status)}>
                        {formLabel(item.form_status)}
                      </StatusPill>
                    </span>
                  </ItemTitle>
                  <ItemDescription className="grid gap-0.5">
                    <span>
                      {item.submitted_at
                        ? fill(messages['s93.checkins.submitted'], {
                            time: formatCairoDateTime(
                              item.submitted_at,
                              locale,
                            ),
                          })
                        : fill(messages['s93.checkins.scheduled'], {
                            time: formatCairoDateTime(
                              item.scheduled_at,
                              locale,
                            ),
                          })}
                      {item.followup_due_at && !reviewed
                        ? ` · ${fill(messages['s93.checkins.deadline'], {
                            time: formatCairoDateTime(
                              item.followup_due_at,
                              locale,
                            ),
                          })}`
                        : ''}
                    </span>
                    {reviewed && item.followup_at ? (
                      <span data-field="reviewed">
                        {item.followup_actor_name
                          ? fill(messages['s93.checkins.reviewedBy'], {
                              time: formatCairoDateTime(
                                item.followup_at,
                                locale,
                              ),
                              name: item.followup_actor_name,
                            })
                          : fill(messages['s93.checkins.reviewedAt'], {
                              time: formatCairoDateTime(
                                item.followup_at,
                                locale,
                              ),
                            })}
                      </span>
                    ) : null}
                    <span data-field="trainer">
                      {item.responsible_trainer_name
                        ? fill(messages['s93.checkins.trainer'], {
                            name: item.responsible_trainer_name,
                          })
                        : messages['s93.checkins.trainerNone']}
                    </span>
                  </ItemDescription>
                  <p className="m-0 flex flex-wrap gap-x-3 gap-y-0.5 text-footnote text-label-secondary">
                    <Bidi>{item.phone_e164 ?? '—'}</Bidi>
                    {item.telegram_username ? (
                      <Bidi>{`@${item.telegram_username}`}</Bidi>
                    ) : null}
                    {item.username_normalized ? (
                      <Bidi>{item.username_normalized}</Bidi>
                    ) : null}
                  </p>
                  {late ? (
                    <p
                      className="m-0 text-footnote text-red-text"
                      data-testid="late-warning"
                    >
                      {messages['workforce.checkin.lateWarning']}
                    </p>
                  ) : null}
                </ItemContent>
              </div>
              {canReview(item) ? (
                <div
                  className="flex w-full shrink-0 items-center ps-12 @md:w-auto @md:ps-0"
                  data-testid={`followup-btn-${item.assignment_id}`}
                >
                  <LoadingButton
                    variant="filled"
                    externalStatus={mine}
                    announce={false}
                    disabled={(isPending && mine !== 'pending') || isStale}
                    pendingLabel={messages['s93.checkins.saving']}
                    successLabel={messages['s93.checkins.done']}
                    errorLabel={messages['states.retry']}
                    onAction={() => {
                      setFeedback(null);
                      setActive(null);
                      setConfirmRow(item);
                    }}
                  >
                    {messages['workforce.checkin.followUp.action']}
                  </LoadingButton>
                </div>
              ) : null}
            </Item>
          );
        })}
      </ItemGroup>
    );

  return (
    <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-5 px-4 py-6 md:px-5 md:py-8">
      <header className="grid min-w-0 gap-1">
        <h1 className="m-0 text-title-1 text-label">
          {messages['workforce.checkin.title']}
        </h1>
        <p className="m-0 max-w-[var(--readable-width)] text-subheadline text-label-secondary">
          {messages['s93.checkins.subtitle']}
        </p>
      </header>

      <section
        className="@container grid min-w-0 gap-3"
        aria-label={messages['s93.checkins.filters']}
        data-testid="checkin-filters"
      >
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="grid w-full max-w-60 gap-1.5">
            <label
              htmlFor={formStatusId}
              className="text-subheadline font-medium text-label-secondary"
            >
              {messages['workforce.checkin.filter.formStatus']}
            </label>
            <Select
              id={formStatusId}
              label={messages['workforce.checkin.filter.formStatus']}
              closeLabel={messages['dialog.cancel']}
              dir={dir}
              value={formFilter}
              onChange={(value) => setFormFilter(value as FormStatusFilter)}
              triggerClassName="min-h-[var(--hit-min)] py-0.5 md:min-h-[var(--control-lg)]"
              data={[
                { value: 'all', label: messages['catalog.all'] },
                {
                  value: 'Scheduled',
                  label: messages['workforce.checkin.formStatus.scheduled'],
                },
                {
                  value: 'Awaiting Client',
                  label:
                    messages['workforce.checkin.formStatus.awaitingClient'],
                },
                {
                  value: 'Client Overdue',
                  label: messages['workforce.checkin.formStatus.clientOverdue'],
                },
                {
                  value: 'Submitted',
                  label: messages['workforce.checkin.formStatus.submitted'],
                },
              ]}
            />
          </div>
          {windowDays !== undefined &&
          windowToday &&
          (WINDOWS as readonly number[]).includes(windowDays) ? (
            <div className="grid gap-1.5">
              <span className="text-subheadline font-medium text-label-secondary">
                {messages['s93.checkins.window']}
              </span>
              <SegmentedControl
                aria-label={messages['s93.checkins.window']}
                className="min-h-[var(--hit-min)] md:min-h-[var(--control-lg)]"
                segments={WINDOWS.map((days) => ({
                  value: String(days),
                  label: messages[`s93.checkins.window${days}` as MessageKey],
                }))}
                value={String(windowDays)}
                onValueChange={(value) => changeWindow(Number(value))}
              />
            </div>
          ) : null}
        </div>
        {windowFrom && windowTo ? (
          <p className="m-0 text-footnote text-label-secondary">
            {renderWindowNote(
              messages['s93.checkins.windowNote'],
              windowFrom,
              windowTo,
            )}
          </p>
        ) : null}
        <AnimatedNavTabs
          items={tabs}
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          dir={dir}
          label={messages['s93.checkins.filters']}
          panelContent={
            <>
              <p
                role="status"
                aria-live="polite"
                className="m-0 pb-2 text-footnote text-label-secondary"
                data-testid="checkin-count"
              >
                {scoped.length > 0 ? countText : ''}
              </p>
              {feedback ? (
                <div className="pb-3" data-testid="review-feedback">
                  <ToastSave
                    state={feedback.state}
                    loadingText={
                      feedback.state === 'loading' ? feedback.text : undefined
                    }
                    successText={
                      feedback.state === 'success' ? feedback.text : undefined
                    }
                    errorText={
                      feedback.state === 'error' ? feedback.text : undefined
                    }
                    onSave={
                      feedback.state === 'error'
                        ? feedback.stale
                          ? () => {
                              setFeedback(null);
                              setActive(null);
                              clearStale();
                              router.refresh();
                            }
                          : feedback.retryRow
                            ? () => runReview(feedback.retryRow!)
                            : undefined
                        : undefined
                    }
                    saveText={
                      feedback.state === 'error'
                        ? feedback.stale
                          ? messages['s93.checkins.refresh']
                          : messages['states.retry']
                        : undefined
                    }
                  />
                </div>
              ) : null}
              {trainerId && clearTrainerHref ? (
                <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-footnote text-label-secondary">
                  <span>{messages['s94.team.checkinsScoped']}</span>
                  <a
                    className="inline-flex min-h-11 items-center font-semibold text-tint-text"
                    href={clearTrainerHref}
                  >
                    {messages['s94.team.checkinsShowAll']}
                  </a>
                </p>
              ) : null}
              {list}
            </>
          }
        />
      </section>

      {pageHasMore && onLoadMore && !denied && !locallyDenied ? (
        <div className="grid justify-items-start gap-2">
          <Button
            variant="gray"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            aria-busy={isLoadingMore || undefined}
            data-testid="checkins-next-page"
          >
            {isLoadingMore
              ? messages['s93.checkins.loadingMore']
              : messages['s93.checkins.loadMore']}
          </Button>
          {loadMoreError ? (
            <Alert tone="error" title={messages['workforce.checkin.loadError']}>
              <Button variant="plain" onClick={handleLoadMore}>
                {messages['states.retry']}
              </Button>
            </Alert>
          ) : null}
        </div>
      ) : null}

      {initialDisputes !== undefined ? (
        <section
          className="grid min-w-0 gap-3"
          aria-labelledby="followup-disputes-title"
          data-testid="followup-disputes"
        >
          <h2
            id="followup-disputes-title"
            className="m-0 text-headline text-label"
          >
            {messages['workforce.checkin.dispute.resolveTitle']}
          </h2>
          {disputeResult ? (
            <p
              className="m-0 text-footnote text-label-secondary"
              role={disputeResult === 'success' ? 'status' : 'alert'}
              data-testid="dispute-feedback"
            >
              {
                messages[
                  disputeResult === 'success'
                    ? 'workforce.checkin.dispute.resolve.success'
                    : disputeResult === 'duplicate'
                      ? 'workforce.checkin.dispute.resolve.duplicate'
                      : disputeResult === 'denied'
                        ? 'workforce.checkin.dispute.resolve.denied'
                        : 'workforce.checkin.dispute.resolve.error'
                ]
              }
            </p>
          ) : null}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {disputes.map((dispute) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 hover:bg-fill-quaternary/60"
                key={dispute.dispute_id}
                data-testid={`followup-dispute-${dispute.dispute_id}`}
                data-state={dispute.state}
              >
                <dl className="m-0 flex min-w-0 flex-wrap gap-x-6 gap-y-1 text-subheadline">
                  <div>
                    <dt className="text-footnote text-label-secondary">
                      {messages['workforce.report.ledger.column.reason']}
                    </dt>
                    <dd className="m-0">
                      {getDisputeReasonLabel(messages, dispute.reason_code)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-footnote text-label-secondary">
                      {messages['registration.opened']}
                    </dt>
                    <dd className="m-0">
                      {formatCairoDateTime(dispute.opened_at, locale)}
                    </dd>
                  </div>
                  {dispute.state === 'open' ? (
                    <div>
                      <dt className="text-footnote text-label-secondary">
                        {messages['reports.column.status']}
                      </dt>
                      <dd className="m-0">
                        {messages['workforce.checkin.followStatus.disputed']}
                      </dd>
                    </div>
                  ) : null}
                  {dispute.additional_amount ? (
                    <div>
                      <dt className="text-footnote text-label-secondary">
                        {
                          messages[
                            'workforce.checkin.dispute.resolve.additionalPenalty'
                          ]
                        }
                      </dt>
                      <dd className="m-0">
                        <Bidi>{dispute.additional_amount}</Bidi>
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {dispute.state === 'open' && resolveDispute ? (
                  <Button
                    variant="gray"
                    data-testid={`resolve-dispute-${dispute.dispute_id}`}
                    onClick={() => {
                      setSelectedDispute(dispute);
                      setDisputeOutcome('valid');
                      setAdditionalAmount('');
                      setDisputeResult(null);
                    }}
                  >
                    {messages['workforce.checkin.dispute.resolveTitle']}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {disputesHaveMore && onLoadMoreDisputes ? (
            <div>
              <Button
                variant="gray"
                data-testid="followup-disputes-next-page"
                disabled={isLoadingDisputes}
                onClick={handleLoadMoreDisputes}
              >
                {messages['registrationApproval.nextPage']}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <AlertDialog
        open={rowsMatchProps && confirmRow !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmRow(null);
        }}
        title={messages['workforce.checkin.followUp.confirmTitle']}
        description={fill(messages['s93.checkins.confirmFor'], {
          client: confirmRow?.client_name ?? '',
        })}
        confirmLabel={messages['dialog.confirm']}
        cancelLabel={messages['dialog.cancel']}
        destructive={false}
        onConfirm={() => {
          if (confirmRow) runReview(confirmRow);
        }}
      />
      <ConfirmDialog
        open={selectedDispute !== null}
        title={messages['workforce.checkin.dispute.resolve.confirmTitle']}
        description={messages['workforce.checkin.dispute.resolve.hint']}
        confirmLabel={messages['dialog.confirm']}
        cancelLabel={messages['dialog.cancel']}
        loading={isPending}
        confirmDisabled={
          disputeOutcome === 'additionalPenalty' && !canonicalAdditionalAmount
        }
        onConfirm={handleResolveDispute}
        onCancel={() => setSelectedDispute(null)}
      >
        <fieldset className="mb-4 grid min-w-0 gap-2 rounded-xl border border-separator p-3 continuous">
          <legend className="px-1 text-footnote font-medium text-label-secondary">
            {messages['workforce.checkin.dispute.resolveTitle']}
          </legend>
          {(
            [
              ['valid', 'workforce.checkin.dispute.resolve.valid'],
              [
                'falseFollowUp',
                'workforce.checkin.dispute.resolve.falseFollowUp',
              ],
              [
                'additionalPenalty',
                'workforce.checkin.dispute.resolve.additionalPenalty',
              ],
            ] as const
          ).map(([value, key]) => (
            <label
              className="flex min-h-[var(--hit-min)] cursor-pointer items-center gap-2 text-subheadline text-label"
              key={value}
            >
              <input
                type="radio"
                name="dispute-outcome"
                value={value}
                checked={disputeOutcome === value}
                onChange={() => setDisputeOutcome(value)}
                className="size-[1.125rem] accent-[var(--tint-fill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              />
              <span>{messages[key]}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            className="text-subheadline font-medium text-label"
            htmlFor="dispute-additional-amount"
          >
            {messages['workforce.checkin.dispute.resolve.additionalPenalty']}
          </label>
          <input
            id="dispute-additional-amount"
            className="min-h-[var(--hit-min)] w-full rounded-lg border border-separator bg-fill-quaternary px-3 text-body text-label tabular-nums continuous focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] aria-[invalid=true]:border-[var(--sys-red)]"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={additionalAmount}
            onChange={(event) => setAdditionalAmount(event.currentTarget.value)}
            aria-invalid={
              disputeOutcome === 'additionalPenalty' &&
              !canonicalAdditionalAmount
            }
            data-testid="dispute-additional-amount"
          />
        </div>
      </ConfirmDialog>
    </main>
  );
}
