import { CoachCheckins } from '../../../../components/tp/desk/CoachCheckins';
import { requireCachedActor } from '../../../../lib/auth/actor';
import WorkforceCheckinsPage from '../workforce/check-ins/page';

type Search = {
  workspace?: string | string[];
  from?: string | string[];
  to?: string | string[];
  trainer?: string | string[];
  open?: string | string[];
  /** The coach's page: `mine=1`, `q`, and one check-in (`assignment` in links and notices). */
  mine?: string | string[];
  q?: string | string[];
  assignment?: string | string[];
};

/** Coaches get their own queue; every other role keeps the gym's check-ins page unchanged. */
export default async function TrainerCheckinsRoute({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const actor = await requireCachedActor();
  if (actor.role === 'trainer')
    return <CoachCheckins actor={actor} query={await searchParams} />;
  return <WorkforceCheckinsPage searchParams={searchParams} />;
}
