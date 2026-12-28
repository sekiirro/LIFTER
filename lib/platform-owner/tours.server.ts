import 'server-only';

/*
 * What the Product Tours studio keeps on the server. A tour that a published release opens is in people's hands, so
 * its changes are kept as a draft beside it until the owner sends them to everyone. Every write says which revision it
 * was made from: a window that is behind is told so, instead of overwriting what somebody saved after it.
 */
import { poClient, validTourPayload } from './releases.server';
import { PORTALS, type StoredTour, type Tour } from './releases';

export type TourWrite =
  | { ok: true; revision: number; updatedAt: string }
  | {
      ok: false;
      /** `conflict`: a newer one was saved elsewhere. `gone`: deleted elsewhere. `live`: people have it now. */
      code:
        | 'conflict'
        | 'gone'
        | 'live'
        | 'invalid'
        | 'not_permitted'
        | 'unavailable';
    };
export type TourRead =
  | { ok: true; tour: StoredTour; live: boolean }
  | { ok: false; code: 'gone' | 'not_permitted' | 'unavailable' };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PATH = /^\/[a-z0-9/_-]{0,200}$/i;

/**
 * What may be kept while the owner is still working. Unlike what goes to people, a step may stand on a page that a
 * redesign took away: otherwise nothing of that tour could be saved until the step is repaired.
 */
export function keepable(tour: Tour): boolean {
  if (!tour || !PORTALS.includes(tour.portal) || !Array.isArray(tour.steps))
    return false;
  const paths = tour.steps.map((s) => s?.path);
  if (!paths.every((p) => typeof p === 'string' && PATH.test(p))) return false;
  // Everything but the page is checked the same way, so the page is the only thing swapped for one that exists.
  return validTourPayload({
    ...tour,
    steps: tour.steps.map((s) => ({ ...s, path: SOME_PAGE[tour.portal] })),
  });
}
const SOME_PAGE = {
  trainer: '/',
  workspace_owner: '/',
  sales: '/',
  client: '/home',
} as const;

type Answer = {
  status?: string;
  revision?: number;
  updatedAt?: string;
} | null;

const REFUSED = new Set(['conflict', 'gone', 'live', 'invalid']);

async function write(
  fn: 'po_save_tour' | 'po_save_tour_draft' | 'po_discard_tour_draft',
  args: Record<string, unknown>,
): Promise<TourWrite> {
  const auth = await poClient();
  if ('error' in auth)
    return {
      ok: false,
      code: auth.error === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  const { data, error } = await auth.client.rpc(fn, args);
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const answer = data as Answer;
  if (answer?.status === 'ok' && answer.revision && answer.updatedAt)
    return {
      ok: true,
      revision: answer.revision,
      updatedAt: answer.updatedAt,
    };
  const code = answer?.status ?? '';
  return {
    ok: false,
    code: (REFUSED.has(code) ? code : 'unavailable') as 'unavailable',
  };
}

/** `live`: the owner pressed "Update for everyone". Then it has to be complete, on pages that exist. */
export async function storeTour(
  tour: Tour,
  revision: number,
  live: boolean,
): Promise<TourWrite> {
  if (!Number.isInteger(revision) || revision < 0)
    return { ok: false, code: 'invalid' };
  if (live ? !validTourPayload(tour, true) : !keepable(tour))
    return { ok: false, code: 'invalid' };
  return write('po_save_tour', {
    p_tour: tour,
    p_revision: revision,
    p_live: live,
  });
}

export async function storeTourDraft(
  tour: Tour,
  revision: number,
): Promise<TourWrite> {
  if (!Number.isInteger(revision) || revision < 1 || !keepable(tour))
    return { ok: false, code: 'invalid' };
  return write('po_save_tour_draft', { p_tour: tour, p_revision: revision });
}

export async function discardTourDraft(
  id: string,
  revision: number,
): Promise<TourWrite> {
  if (!UUID.test(id) || !Number.isInteger(revision))
    return { ok: false, code: 'invalid' };
  return write('po_discard_tour_draft', { p_id: id, p_revision: revision });
}

export async function readTour(id: string): Promise<TourRead> {
  const auth = await poClient();
  if ('error' in auth)
    return {
      ok: false,
      code: auth.error === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  if (!UUID.test(id)) return { ok: false, code: 'gone' };
  const { data, error } = await auth.client.rpc('po_read_tour', { p_id: id });
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const answer = data as {
    status?: string;
    tour?: StoredTour;
    live?: boolean;
  } | null;
  if (answer?.status === 'ok' && answer.tour)
    return { ok: true, tour: answer.tour, live: answer.live === true };
  return {
    ok: false,
    code: answer?.status === 'gone' ? 'gone' : 'unavailable',
  };
}
