import 'server-only';
/** A coach's check-ins: whose gym, then the head of the queue. No answer is read here, not even for a link to one. */
import type { Actor } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/registration-links/validation';
import { readCoachCheckins } from '../../../lib/trainer-portal/coach-queue.server';
import { resolveTrainerWorkspace } from '../../../lib/trainer-portal/workspace';
import { TodayUnavailable } from '../today/TodayStates';
import { CheckinsLive } from './CheckinsLive';
import './desk.css';
import './review.css';

export async function CoachCheckins({
  actor,
  query,
}: {
  actor: Actor;
  query: Record<string, string | string[] | undefined>;
}) {
  if (!actor.activeWorkspaceIds.length)
    return <TodayUnavailable reason="noWorkspace" />;
  const ws = await resolveTrainerWorkspace(actor, query.workspace);
  if (!ws)
    return (
      <TodayUnavailable
        reason={typeof query.workspace === 'string' ? 'revoked' : 'error'}
      />
    );
  const one = (k: string) => {
      const v = query[k];
      return typeof v === 'string' && v ? v : null;
    },
    mine = one('mine') === '1',
    find = (one('q') ?? '').slice(0, 80),
    open = one('open') ?? one('assignment'),
    raw = await readCoachCheckins(ws, {
      scope: mine ? 'mine' : 'gym',
      bands: null,
      search: find.trim() || null,
      after: null,
      focus: null,
      limit: 16,
    });
  if (raw === 'denied') return <TodayUnavailable reason="revoked" />;
  /* A read that failed arrives as null: the page asks again itself and says so, it is never an empty list. */
  return (
    <CheckinsLive
      key={ws}
      ws={ws}
      raw={typeof raw === 'string' ? null : raw}
      start={{
        open: isUuid(open) ? open : null,
        mine,
        find,
        from: one('from'),
      }}
    />
  );
}
