'use client';

/*
 * WO leaderboard review (P15W, PO only: FR-003/FR-028). Flat page on the canonical readable-width rail: header, then
 * either the pending full ranking (C55 rows, C42 zero-based page dots) with C41 Approve / Reject behind a C34 confirm
 * and C42 ToastSave feedback at the decision footer, or an aligned empty state with a C41 "Prepare" button.
 * Outcomes are bound to the originating (workspaceId, publicationId) so stale async completions after a workspace
 * switch are ignored (SOL-P15W-15 / AR-P15W-8).
 */
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { formatNumber } from '../../../lib/i18n/format';
import { formatResultsMonth } from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import {
  fillTemplate,
  reviewPageCount,
  reviewPageSlice,
} from '../../../lib/leaderboard/wo-view';
import { Alert } from '../../ui/Alert';
import { AlertDialog } from '../../ui/AlertDialog';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import MorphingPageDots from '../../ui/MorphingPageDots';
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
import { RankRows } from './RankRows';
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
  // Keyed by workspace: every pending state, notice, and C42 ToastSave belongs strictly to one workspace.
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
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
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

  // Page belongs to one (workspace, candidate) subject: a different subject starts at page 1 (derived, no effect).
  const subject = `${workspaceId}:${pending?.publicationId ?? 'none'}`;
  const [pageState, setPageState] = useState({ subject, page: 1 });
  const page = pageState.subject === subject ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ subject, page: next });

  const total = pending?.entries.length ?? 0;
  const totalPages = reviewPageCount(total);
  const slice = pending ? reviewPageSlice(pending.entries, page) : null;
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
    // Keep keyboard focus on the triggering C41 control while the decision runs.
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

    // SOL-P15W-15 / AR-P15W-8: discard stale completion if unmounted or workspace/candidate changed.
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
    // SOL-P15W-03: neutral/info outcomes return the button to idle rather than flashing a red error face.
    if (next.status === 'pending_exists') {
      startTransition(() => router.refresh());
      return 'idle';
    }
    if (next.status === 'no_eligible_clients') {
      return 'idle';
    }
    throw new Error(next.status);
  }

  const countLine =
    total === 1
      ? m['s93.lb.rankedCountOne']
      : fillTemplate(m['s93.lb.rankedCount'], {
          count: formatNumber(total, locale),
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
      style={{ maxWidth: 'var(--readable-width)' }}
      className="mx-auto flex w-full min-w-0 flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <header className="flex min-w-0 flex-col gap-4">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-title-1 text-label">
            {m['leaderboard.publish.action']}
          </h1>
          <p className="m-0 text-subheadline text-label-secondary">
            <bdi>{workspaceName}</bdi>
            {pending && !committed ? (
              <>
                {' · '}
                {formattedMonth}
                {' · '}
                {countLine}
              </>
            ) : null}
          </p>
          {showPendingList ? (
            <p className="m-0 text-subheadline text-label-secondary">
              {m['s93.lb.reviewIntro']}
            </p>
          ) : null}
        </div>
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
      </header>

      {showPendingList && pending && slice ? (
        <section className="flex min-w-0 flex-col gap-4">
          <RankRows
            entries={slice.rows}
            locale={locale}
            messages={m}
            label={m['leaderboard.publish.action']}
          />
          {totalPages > 1 ? (
            <div className="flex w-full min-w-0 flex-col items-center gap-2">
              <p
                className="m-0 text-center text-footnote text-label-secondary tabular-nums"
                role="status"
                aria-live="polite"
                data-testid="review-page-status"
              >
                {rangeText}
                {' · '}
                {pageText}
              </p>
              <MorphingPageDots
                total={totalPages}
                page={slice.page - 1}
                onPageChange={(index) => setPage(index + 1)}
                label={m['s93.lb.pages']}
                previousLabel={m['staff.clientDirectory.previousPage']}
                nextLabel={m['staff.clientDirectory.nextPage']}
                pageLabel={(n, count) =>
                  fillTemplate(m['s93.lb.pageOf'], {
                    page: formatNumber(n, locale),
                    total: formatNumber(count, locale),
                  })
                }
                dir={dir}
                disabled={busy}
              />
            </div>
          ) : null}
          <div className="flex min-w-0 flex-col items-start gap-3 pt-2">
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
        <div className="flex min-w-0 flex-col items-start gap-4">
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
