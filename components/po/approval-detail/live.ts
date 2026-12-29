'use client';

import {
  approveRegistrationForAction,
  readClientRoomAction,
  readRegistrationAction,
  readRegistrationsAction,
  readReviewAboutAction,
  rejectRegistrationForAction,
} from '../../../app/(app)/po-registration-approvals';
import type { Ways } from '../../../lib/platform-owner/registration-approvals';
import { KeptKeys } from './keys';
import { clearTrail } from './place';
import { visitTo, type ReviewPort, type Visit } from './visit';

/** Longer than any answer takes. After it, nobody can say whether it arrived, and the page says exactly that. */
const PATIENCE = 25_000;
function inTime<T>(answer: Promise<T>): Promise<T> {
  let id = 0;
  return Promise.race([
    answer,
    new Promise<never>((_, no) => {
      id = window.setTimeout(() => no(new Error('no_answer')), PATIENCE);
    }),
  ]).finally(() => window.clearTimeout(id));
}
const portOf = (who: string, ws: string, ways: Ways): ReviewPort => ({
  ways,
  list: (query) => inTime(readRegistrationsAction(ws, query)).catch(() => null),
  detail: (id) => inTime(readRegistrationAction(ws, id)).catch(() => null),
  approve: (a) => inTime(approveRegistrationForAction(who, ws, a)),
  reject: (id, key) => inTime(rejectRegistrationForAction(who, ws, id, key)),
  about: (id) => inTime(readReviewAboutAction(ws, id)).catch(() => null),
  room: () => inTime(readClientRoomAction(ws)).catch(() => null),
});

let visits = new Map<string, Visit>();
let owner = '';
/**
 * Only in the browser is anything kept: on the server every request gets its own. `who` is the account the server made the
 * page for. When that changes, everything the last one had opened, chosen or sent is gone.
 */
export function liveVisit(who: string, ws: string, ways: Ways): Visit {
  if (typeof window === 'undefined') return visitTo(portOf(who, ws, ways));
  if (owner !== who) {
    owner = who;
    visits = new Map();
    clearTrail();
  }
  let visit = visits.get(ws);
  if (!visit)
    visits.set(
      ws,
      (visit = visitTo(portOf(who, ws, ways), new KeptKeys(who, ws))),
    );
  return visit;
}
/** Someone this visit has already read, while their page is on its way. */
export const knownStory = (ws: string, id: string) =>
  visits.get(ws)?.stories.get(id) ?? null;
