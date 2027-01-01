import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachFoodRequest } from '../../../lib/trainer-portal/coach-food';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const id = q.get('request');
  if (!isUuid(ws) || !isUuid(id)) return badQuestion();
  return coachAnswer(await readCoachFoodRequest(ws, id));
}
