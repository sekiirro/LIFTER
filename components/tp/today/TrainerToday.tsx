import 'server-only';
/** A coach's Today: whose gym, then the first screen in one read. The database decides again who may read it. */
import type { Actor } from '../../../lib/auth/authorize';
import { readCoachToday } from '../../../lib/trainer-portal/coach-today.server';
import { resolveTrainerWorkspace } from '../../../lib/trainer-portal/workspace';
import { LiveToday } from './LiveToday';
import { TodayUnavailable } from './TodayStates';

export async function TrainerToday({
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
  const first = await readCoachToday(ws, {
    people: 30,
    marks: 40,
    sources: null,
  });
  if (first === 'denied') return <TodayUnavailable reason="revoked" />;
  /* A read that failed arrives as null and says so; it is never an empty day. */
  return (
    <LiveToday
      key={ws}
      ws={ws}
      first={typeof first === 'string' ? null : first}
    />
  );
}
