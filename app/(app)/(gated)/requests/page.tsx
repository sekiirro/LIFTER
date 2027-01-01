import { notFound } from 'next/navigation';
import { FoodLive } from '../../../../components/tp/desk/FoodLive';
import { TodayUnavailable } from '../../../../components/tp/today/TodayStates';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { readCoachFood } from '../../../../lib/trainer-portal/coach-food';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';
import '../../../../components/tp/desk/desk.css';
import '../../../../components/tp/desk/review.css';
import '../../../../components/tp/desk/food.css';

/** A coach's food requests. Coaches only; the owners keep their own places for them. */
export default async function TrainerRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') notFound();
  if (!actor.activeWorkspaceIds.length)
    return <TodayUnavailable reason="noWorkspace" />;
  const query = await searchParams,
    one = (k: string) => {
      const v = query[k];
      return typeof v === 'string' && v ? v : null;
    },
    ws = await resolveTrainerWorkspace(actor, query.workspace);
  if (!ws)
    return (
      <TodayUnavailable
        reason={typeof query.workspace === 'string' ? 'revoked' : 'error'}
      />
    );
  const mine = one('mine') === '1',
    find = (one('q') ?? '').slice(0, 80),
    raw = await readCoachFood(ws, {
      scope: mine ? 'mine' : 'gym',
      search: find.trim() || null,
      after: null,
      focus: null,
      limit: 16,
    });
  if (raw === 'denied') return <TodayUnavailable reason="revoked" />;
  /* A read that failed arrives as null: the page asks again itself and says so, it is never an empty list. */
  return (
    <FoodLive
      key={ws}
      ws={ws}
      raw={typeof raw === 'string' ? null : raw}
      start={{ open: one('open'), mine, find, item: one('item') }}
    />
  );
}
