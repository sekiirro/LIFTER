import 'server-only';
/** My work: whose gym, then points, salary and that gym's work in one go. Each may fail alone, and then says so. */
import type { Actor } from '../../../lib/auth/authorize';
import {
  readCoachSalary,
  readMyGymWork,
  readPointsMonths,
} from '../../../lib/trainer-portal/coach-reads.server';
import { cairoDateAt } from '../../../lib/time/cairo-calendar';
import { shiftMonth } from '../../../lib/trainer-portal/me-load';
import { resolveTrainerWorkspace } from '../../../lib/trainer-portal/workspace';
import { TodayUnavailable } from '../today/TodayStates';
import { LiveMe } from './finance/LiveMe';

export async function TrainerMe({
  actor,
  workspace,
}: {
  actor: Actor;
  workspace: string | string[] | undefined;
}) {
  if (!actor.activeWorkspaceIds.length)
    return <TodayUnavailable reason="noWorkspace" />;
  const ws = await resolveTrainerWorkspace(actor, workspace);
  if (!ws)
    return (
      <TodayUnavailable
        reason={typeof workspace === 'string' ? 'revoked' : 'error'}
      />
    );
  const at = new Date().getTime();
  const now = cairoDateAt(new Date(at));
  const to = `${now.slice(0, 7)}-01`;
  const from = shiftMonth(to, -11);
  const [points, pay, work] = await Promise.all([
    readPointsMonths(from, to),
    readCoachSalary(from, to),
    readMyGymWork(ws, to),
  ]);
  const got = <T,>(x: T | 'denied' | 'signed_out' | null) =>
    typeof x === 'string' ? null : x;
  return (
    <LiveMe
      /* Another person, or another Cairo day, is another page. */
      key={`${actor.userId} ${now}`}
      first={{
        who: actor.userId,
        ws,
        at,
        now,
        from: from.slice(0, 7),
        to: to.slice(0, 7),
        points: got(points)?.months ?? null,
        pay: got(pay),
        work: work === 'denied' ? 'none' : got(work),
      }}
    />
  );
}
