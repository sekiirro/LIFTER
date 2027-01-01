'use server';
/** What a coach's food requests page writes or reads beside its routes. The database asks again who may. */
import { getActor } from '../../lib/auth/actor';
import type { Have } from '../../lib/nutrition-lab/food-parts';
import { readFoodsSince } from '../../lib/nutrition-lab/server';
import { isUuid } from '../../lib/registration-links/validation';
import {
  coachDecline,
  type Declined,
} from '../../lib/trainer-portal/coach-queue.server';

export async function declineFoodRequestAction(
  workspaceId: string,
  requestId: string,
): Promise<Declined> {
  return isUuid(workspaceId) && isUuid(requestId)
    ? coachDecline(workspaceId, requestId)
    : { result: 'not_open', after: null };
}
/** The food library, in parts, as the Nutrition Lab reads it. */
export async function readFoodsAction(have: Have) {
  return (await getActor()) ? readFoodsSince(have) : null;
}
