/* S93 P15W WO Leaderboard. New copy for the rebuilt review page; marked pending PO verification (FR-038). */
export const s93LbEn = {
  's93.lb.reviewIntro':
    'Verify the ranking with the clients on WhatsApp first, then approve or reject it.',
  's93.lb.rankedCount': '{count} clients ranked',
  's93.lb.rankedCountOne': '1 client ranked',
  's93.lb.pages': 'Ranking pages',
  's93.lb.pageOf': 'Page {page} of {total}',
  's93.lb.rankRange': 'Showing ranks {start}–{end} of {total}',
  's93.lb.confirmApproveBody':
    'This replaces the ranking everyone in this workspace sees. The decision is recorded.',
  's93.lb.confirmRejectBody':
    'The current ranking stays visible. The decision is recorded.',
  's93.lb.confirmApproveContext':
    'Approve {month} for {workspace}. This replaces the ranking everyone in this workspace sees. The decision is recorded.',
  's93.lb.confirmRejectContext':
    'Reject {month} for {workspace}. The current ranking stays visible. The decision is recorded.',
  's93.lb.outcomeContext': '{outcome} — {workspace} · {month}',
  's93.lb.working': 'Preparing…',
  's93.lb.approving': 'Approving…',
  's93.lb.rejecting': 'Rejecting…',
  's93.lb.ready': 'Ready',
  's93.lb.decisionFailed': "Couldn't save your decision. Try again.",
  's93.lb.prepareFailed':
    "Couldn't prepare the monthly leaderboard. Try again.",
  's93.lb.decisionConflict':
    'This ranking was already updated. Refresh to review the latest status.',
  's93.lb.refreshReview': 'Refresh review',
  's93.lb.searchWorkspaces': 'Filter loaded workspaces…',
  's93.lb.showingWorkspaces': 'Showing {shown} of {total} loaded workspaces',
  's93.lb.noWorkspaceMatch': 'No matching workspace in the loaded list.',
  's93.lb.reviewDeniedTitle': 'Platform owner only',
  's93.lb.reviewDeniedBody':
    'Only the platform owner can review and approve monthly leaderboard results.',
  's93.lb.backToLeaderboard': 'Back to Leaderboard',
  's93.lb.statusPendingApproval': 'Pending approval',
  's93.lb.reviewPendingRanking': 'Review pending ranking',
  's93.lb.statusPendingReview': 'Pending approval',
  's93.lb.noPendingCandidate': 'No pending candidate',
} as const;
