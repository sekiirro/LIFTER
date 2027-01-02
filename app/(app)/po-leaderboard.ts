'use server';

/** What the Platform Owner's leaderboard reads again and changes. Every answer carries the state it left behind. */
import { cookies } from 'next/headers';
import type { Out } from '../../components/po/leaderboard/model';
import type { Answer } from '../../components/po/leaderboard/Board';
import { getActor } from '../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n/index';
import type { LeftOut } from '../../lib/leaderboard/candidate';
import {
  decideLeaderboardCandidate,
  generateLeaderboardCandidateFromSpec023,
  type CandidateStatus,
  type DecisionStatus,
} from '../../lib/leaderboard/service';
import type { LedgerRead } from '../../lib/platform-owner/leaderboard';
import {
  namesOf,
  readLeaderboards,
  readLedger,
  type LeaderboardFirst,
} from '../../lib/platform-owner/leaderboard.server';
import { isUuid } from '../../lib/registration-links/validation';

export type Changed = {
  answer: Answer;
  read: LedgerRead | null;
  /** Nobody could be ranked: everybody, and why. */
  out?: Out[];
};

const again = async (ws: string) => {
  const read = await readLedger(ws);
  return read === 'missing' ? null : read;
};
export async function readLedgerAction(ws: string): Promise<LedgerRead | null> {
  return typeof ws === 'string' ? again(ws) : null;
}
export async function readLeaderboardsAction(): Promise<LeaderboardFirst | null> {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return readLeaderboards(getMessages(locale)['wo.ironGym']);
}

const PREPARED: Partial<Record<CandidateStatus, Answer>> = {
  created: 'done',
  replayed: 'done',
  pending_exists: 'taken',
  no_eligible_clients: 'nobody',
  feature_disabled: 'off',
  /* The database was asked and did not answer: it may have done it. */
  unavailable: 'lost',
};
export async function prepareMonthAction(ws: string): Promise<Changed> {
  if (!isUuid(ws)) return { answer: 'failed', read: null };
  let left: LeftOut[] = [];
  const status = await generateLeaderboardCandidateFromSpec023(
    await getActor(),
    ws,
    (all) => (left = all),
  );
  const answer = PREPARED[status] ?? 'failed';
  return answer === 'nobody'
    ? { answer, read: null, out: await namesOf(ws, left) }
    : { answer, read: await again(ws) };
}

const DECIDED: Partial<Record<DecisionStatus, Answer>> = {
  approved: 'done',
  rejected: 'done',
  already_decided: 'taken',
  conflict: 'conflict',
  names_changed: 'changed',
  feature_disabled: 'off',
  unavailable: 'lost',
};
/** `shown`: the public names on the screen of whoever approves. The database refuses if they are not the real ones. */
export async function decideMonthAction(
  ws: string,
  publication: string,
  decision: 'approve' | 'reject',
  shown: string[],
): Promise<Changed> {
  if (
    !isUuid(ws) ||
    !isUuid(publication) ||
    (decision !== 'approve' && decision !== 'reject') ||
    !Array.isArray(shown) ||
    shown.length > 5 ||
    !shown.every((s) => typeof s === 'string' && s.length <= 20)
  )
    return { answer: 'failed', read: null };
  const status = await decideLeaderboardCandidate(
    await getActor(),
    publication,
    decision,
    decision === 'approve' ? shown : undefined,
  );
  return { answer: DECIDED[status] ?? 'failed', read: await again(ws) };
}
