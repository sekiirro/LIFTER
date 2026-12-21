'use client';

/*
 * Monthly Leaderboard Review (PO only, FR-003/FR-028):
 * - Reuses shared PageHeader, LeaderboardPodium (#2/#1/#3), RunnerUpPair (#4-#5),
 *   and RankedEntriesTable (search + MorphingPageDots)
 * - Displays workspace, month, participant count, pending/approval status
 * - Preserves AlertDialog confirmations, LoadingButton states, ToastSave feedback,
 *   stale-workspace race protection, and WhatsApp verification workflow
 */
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Trophy } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { formatNumber } from '../../../lib/i18n/format';
import { formatResultsMonth } from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import {
  REVIEW_PAGE_SIZE,
  fillTemplate,
  reviewPageCount,
  reviewPageSlice,
} from '../../../lib/leaderboard/wo-view';
import { buttonVariants } from '../../ds/Button';
import { PageHeader } from '../../ds/PageHeader';
import { Alert } from '../../ui/Alert';
import { AlertDialog } from '../../ui/AlertDialog';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import { EmptyState } from '../../ui/States';
import { ToastSave } from '../../ui/ToastSave';
import type {
  DecisionActionState,
  GenerateActionState,
} from '../../../app/(app)/workspace-leaderboard/actions';
import {
  decisionNotice,
  generateNotice,
} from '../../../app/(app)/workspace-leaderboard/review/ApproveForm';
import {
  LeaderboardPodium,
  LeaderboardStatusPill,
  RankedEntriesTable,
  RunnerUpPair,
} from './LeaderboardShowcase';
import { WorkspaceSelectNav } from './WorkspaceSelectNav';

export type WoReviewProps = {
  locale: Locale;
  workspaceId: string;
  workspaceName: string;
  workspaces: readonly { id: string; name: string }[];
  pending: {
    publicationId: string;
    periodMonth: string;
    entries: readonly LeaderboardEntryView[];
  } | null;
  decide: (
    previous: DecisionActionState,
    formData: FormData,
  ) => Promise<DecisionActionState>;
  generate: (
    previous: GenerateActionState,
    formData: FormData,
  ) => Promise<GenerateActionState>;
};

export function WoReviewView(props: WoReviewProps) {
  return <Review key={props.workspaceId} {...props} />;
}

type DecisionFeedback =
  | { state: 'loading'; text: string }
  | { state: 'success'; text: string }
  | { state: 'error'; text: string; stale: boolean };

function Review({
  locale,
  workspaceId,
  workspaceName,
  workspaces,
  pending,
  decide,
  generate,
}: WoReviewProps) {
  const m = getMessages(locale);
  const ar = locale === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const BackIcon = ar ? ArrowRight : ArrowLeft;
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [confirm, setConfirm] = useState<'approve' | 'reject' | null>(null);
  const [activeDecision, setActiveDecision] = useState<
    'approve' | 'reject' | null
  >(null);
  const [decisionStatus, setDecisionStatus] =
    useState<AsyncActionStatus>('idle');
  const [decisionFeedback, setDecisionFeedback] =
    useState<DecisionFeedback | null>(null);
  const [committed, setCommitted] = useState(false);

  const [genNote, setGenNote] = useState<{
    tone: 'success' | 'error' | 'info';
    title: string;
  } | null>(null);

  const [query, setQuery] = useState('');

  const approveBtnRef = useRef<HTMLButtonElement>(null);
  const rejectBtnRef = useRef<HTMLButtonElement>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const aliveRef = useRef(true);
  const contextRef = useRef({
    workspaceId,
    publicationId: pending?.publicationId ?? null,
  });

  useEffect(() => {
    contextRef.current = {
      workspaceId,
      publicationId: pending?.publicationId ?? null,
    };
  }, [workspaceId, pending?.publicationId]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const subject = `${workspaceId}:${pending?.publicationId ?? 'none'}`;
  const [pageState, setPageState] = useState({ subject, page: 1 });
  const page = pageState.subject === subject ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ subject, page: next });

  const trimmedQuery = query.trim().toLocaleLowerCase().replace(/^[@#]/, '');
  const filteredEntries = useMemo(() => {
    const base = pending?.entries ?? [];
    if (!trimmedQuery) return base;
    return base.filter(
      (e) =>
        e.username.toLocaleLowerCase().includes(trimmedQuery) ||
        String(e.rank) === trimmedQuery,
    );
  }, [pending?.entries, trimmedQuery]);

  const total = filteredEntries.length;
  const totalPages = reviewPageCount(total);
  const slice = pending ? reviewPageSlice(filteredEntries, page) : null;
  const busy = decisionStatus === 'pending';

  const formattedMonth = pending
    ? formatResultsMonth(
        pending.periodMonth,
        m['leaderboard.resultsMonthLabel'],
        locale,
      )
    : '';

  async function runDecision(decision: 'approve' | 'reject') {
    if (!pending || busy) return;
    const originWorkspaceId = workspaceId;
    const originWorkspaceName = workspaceName;
    const originPublicationId = pending.publicationId;
    const originMonth = formattedMonth;
    const triggerRef = decision === 'approve' ? approveBtnRef : rejectBtnRef;

    setConfirm(null);
    setActiveDecision(decision);
    setDecisionStatus('pending');
    setDecisionFeedback({
      state: 'loading',
      text:
        decision === 'approve' ? m['s93.lb.approving'] : m['s93.lb.rejecting'],
    });
    queueMicrotask(() => {
      if (aliveRef.current) triggerRef.current?.focus();
    });

    const body = new FormData();
    body.set('publicationId', originPublicationId);
    body.set('decision', decision);
    let next: DecisionActionState;
    try {
      next = await decide({ status: 'idle', decision }, body);
    } catch {
      next = { status: 'unavailable', decision };
    }

    if (
      !aliveRef.current ||
      contextRef.current.workspaceId !== originWorkspaceId ||
      contextRef.current.publicationId !== originPublicationId
    ) {
      return;
    }

    const isConflict =
      next.status === 'conflict' || next.status === 'not_found';
    const notice = decisionNotice(next.status, next.decision, {
      approved: m['leaderboard.publish.approved'],
      rejected: m['leaderboard.publish.rejected'],
      failed: isConflict
        ? m['s93.lb.decisionConflict']
        : m['s93.lb.decisionFailed'],
    });

    if (!notice) {
      setDecisionStatus('idle');
      setActiveDecision(null);
      setDecisionFeedback(null);
      return;
    }

    if (notice.done) {
      const contextual = fillTemplate(m['s93.lb.outcomeContext'], {
        outcome: notice.title,
        workspace: originWorkspaceName,
        month: originMonth,
      });
      setDecisionStatus('success');
      setCommitted(true);
      setDecisionFeedback({ state: 'success', text: contextual });
      queueMicrotask(() => {
        if (aliveRef.current) outcomeRef.current?.focus();
      });
      startTransition(() => router.refresh());
      return;
    }

    setDecisionStatus('error');
    setDecisionFeedback({
      state: 'error',
      text: notice.title,
      stale: isConflict,
    });
    queueMicrotask(() => {
      if (aliveRef.current) triggerRef.current?.focus();
    });
  }

  async function runGenerate(): Promise<'idle' | void> {
    const originWorkspaceId = workspaceId;
    setGenNote(null);
    const body = new FormData();
    body.set('workspaceId', originWorkspaceId);
    let next: GenerateActionState;
    try {
      next = await generate({ status: 'idle' }, body);
    } catch {
      next = { status: 'unavailable' };
    }

    if (
      !aliveRef.current ||
      contextRef.current.workspaceId !== originWorkspaceId
    ) {
      return 'idle';
    }

    const notice = generateNotice(next.status, {
      generated: m['leaderboard.publish.generated'],
      pendingExists: m['leaderboard.publish.pendingExists'],
      noEligible: m['leaderboard.publish.noEligible'],
      failed: m['s93.lb.prepareFailed'],
    });
    setGenNote(notice);

    if (next.status === 'created' || next.status === 'replayed') {
      startTransition(() => router.refresh());
      return;
    }
    if (next.status === 'pending_exists') {
      startTransition(() => router.refresh());
      return 'idle';
    }
    if (next.status === 'no_eligible_clients') {
      return 'idle';
    }
    throw new Error(next.status);
  }

  const allCount = pending?.entries.length ?? 0;
  const countLine =
    allCount === 1
      ? m['s93.lb.rankedCountOne']
      : fillTemplate(m['s93.lb.rankedCount'], {
          count: formatNumber(allCount, locale),
        });

  const rangeStart = slice?.rows[0]?.rank ?? 0;
  const rangeEnd = slice?.rows.at(-1)?.rank ?? 0;
  const rangeText =
    slice && total > 0
      ? fillTemplate(m['s93.lb.rankRange'], {
          start: formatNumber(rangeStart, locale),
          end: formatNumber(rangeEnd, locale),
          total: formatNumber(total, locale),
        })
      : '';
  const pageText =
    slice && totalPages > 1
      ? fillTemplate(m['s93.lb.pageOf'], {
          page: formatNumber(slice.page, locale),
          total: formatNumber(totalPages, locale),
        })
      : '';

  const showPendingList = Boolean(pending && slice && !committed);

  return (
    <main
      dir={dir}
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <PageHeader
        icon={<Trophy />}
        title={m['leaderboard.publish.action']}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <bdi>{workspaceName}</bdi>
            {pending && !committed ? (
              <>
                <span aria-hidden>·</span>
                <span>{formattedMonth}</span>
                <span aria-hidden>·</span>
                <span className="tabular-nums">{countLine}</span>
                <LeaderboardStatusPill tone="warning">
                  {ar ? 'في انتظار المراجعة' : 'Pending approval'}
                </LeaderboardStatusPill>
              </>
            ) : (
              <LeaderboardStatusPill tone="neutral">
                {ar ? 'مفيش مسودة شهرية' : 'No pending candidate'}
              </LeaderboardStatusPill>
            )}
          </span>
        }
        actions={
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            {workspaces.length > 1 ? (
              <WorkspaceSelectNav
                workspaces={workspaces}
                selectedId={workspaceId}
                label={m['registrationApproval.workspace']}
                closeLabel={m['auth.close']}
                searchPlaceholder={m['s93.lb.searchWorkspaces']}
                showingCountTemplate={m['s93.lb.showingWorkspaces']}
                noMatchesLabel={m['s93.lb.noWorkspaceMatch']}
                locale={locale}
                dir={dir}
                disabled={busy}
              />
            ) : null}
            <Link
              href={`/workspace-leaderboard?workspace=${encodeURIComponent(workspaceId)}`}
              className={buttonVariants({ variant: 'gray', size: 'lg' })}
            >
              <BackIcon className="size-4" aria-hidden />
              {m['s93.lb.backToLeaderboard']}
            </Link>
          </div>
        }
      />

      {showPendingList && pending && slice ? (
        <section className="flex min-w-0 flex-col gap-5">
          <Alert tone="info" title={m['s93.lb.reviewIntro']} />

          {!trimmedQuery ? (
            <>
              <LeaderboardPodium
                entries={pending.entries}
                locale={locale}
                messages={m}
                label={ar ? 'منصة الأوائل المرشحة' : 'Candidate Top 3 Podium'}
                variant="review"
              />
              <RunnerUpPair
                entries={pending.entries}
                locale={locale}
                messages={m}
                variant="review"
              />
            </>
          ) : null}

          <RankedEntriesTable
            entries={filteredEntries}
            locale={locale}
            messages={m}
            heading={
              ar ? 'الترتيب الكامل للمرشحين' : 'Complete candidate ranking'
            }
            query={query}
            onQueryChange={(next) => {
              setQuery(next);
              setPage(1);
            }}
            page={slice.page}
            pageSize={REVIEW_PAGE_SIZE}
            onPageChange={setPage}
            statusText={[rangeText, pageText].filter(Boolean).join(' · ')}
            statusTestId="review-page-status"
            disabled={busy}
          />

          <div className="flex min-w-0 flex-col items-start gap-3 rounded-2xl bg-[var(--bg-grouped-secondary)] p-4 ring-1 ring-[var(--separator)]">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <LoadingButton
                buttonRef={approveBtnRef}
                variant="filled"
                externalStatus={
                  activeDecision === 'approve' ? decisionStatus : 'idle'
                }
                disabled={busy && activeDecision !== 'approve'}
                announce={false}
                pendingLabel={m['s93.lb.approving']}
                successLabel={m['s93.lb.ready']}
                errorLabel={m['states.retry']}
                onAction={() => {
                  if (busy) return;
                  setDecisionStatus('idle');
                  setConfirm('approve');
                }}
              >
                {m['leaderboard.publish.action']}
              </LoadingButton>
              <LoadingButton
                buttonRef={rejectBtnRef}
                variant="gray"
                externalStatus={
                  activeDecision === 'reject' ? decisionStatus : 'idle'
                }
                disabled={busy && activeDecision !== 'reject'}
                announce={false}
                pendingLabel={m['s93.lb.rejecting']}
                successLabel={m['s93.lb.ready']}
                errorLabel={m['states.retry']}
                onAction={() => {
                  if (busy) return;
                  setDecisionStatus('idle');
                  setConfirm('reject');
                }}
              >
                {m['leaderboard.publish.rejectAction']}
              </LoadingButton>
            </div>
            {decisionFeedback ? (
              <ToastSave
                data-testid="review-decision-feedback"
                state={decisionFeedback.state}
                loadingText={
                  decisionFeedback.state === 'loading'
                    ? decisionFeedback.text
                    : undefined
                }
                successText={
                  decisionFeedback.state === 'success'
                    ? decisionFeedback.text
                    : undefined
                }
                errorText={
                  decisionFeedback.state === 'error'
                    ? decisionFeedback.text
                    : undefined
                }
                onSave={
                  decisionFeedback.state === 'error' && decisionFeedback.stale
                    ? () => startTransition(() => router.refresh())
                    : undefined
                }
                saveText={
                  decisionFeedback.state === 'error' && decisionFeedback.stale
                    ? m['s93.lb.refreshReview']
                    : undefined
                }
              />
            ) : null}
          </div>

          <AlertDialog
            open={confirm !== null}
            onOpenChange={(open) => {
              if (!open) setConfirm(null);
            }}
            title={
              confirm === 'reject'
                ? m['leaderboard.publish.rejectAction']
                : m['leaderboard.publish.action']
            }
            description={fillTemplate(
              confirm === 'reject'
                ? m['s93.lb.confirmRejectContext']
                : m['s93.lb.confirmApproveContext'],
              {
                workspace: workspaceName,
                month: formattedMonth,
              },
            )}
            confirmLabel={
              confirm === 'reject'
                ? m['leaderboard.publish.rejectAction']
                : m['leaderboard.publish.action']
            }
            cancelLabel={m['dialog.cancel']}
            destructive={confirm === 'reject'}
            onConfirm={() => void runDecision(confirm ?? 'approve')}
          />
        </section>
      ) : (
        <div className="flex min-w-0 flex-col items-start gap-4 rounded-2xl bg-[var(--bg-grouped-secondary)] p-6 ring-1 ring-[var(--separator)]">
          {decisionFeedback?.state === 'success' ? (
            <div
              ref={outcomeRef}
              tabIndex={-1}
              className="w-full min-w-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ToastSave
                data-testid="review-decision-feedback"
                state="success"
                successText={decisionFeedback.text}
              />
            </div>
          ) : (
            <EmptyState
              title={m['leaderboard.empty']}
              headingLevel="h2"
              align="start"
            />
          )}
          {genNote ? <Alert tone={genNote.tone} title={genNote.title} /> : null}
          <LoadingButton
            onAction={runGenerate}
            pendingLabel={m['s93.lb.working']}
            successLabel={m['s93.lb.ready']}
            errorLabel={m['states.retry']}
          >
            {m['leaderboard.publish.generateAction']}
          </LoadingButton>
        </div>
      )}
    </main>
  );
}
