import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachItemState } from '../../../lib/trainer-portal/coach-queue.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const kind = q.get('kind');
  const ref = q.get('ref');
  if (!isUuid(ws) || !isUuid(ref) || (kind !== 'checkin' && kind !== 'food'))
    return badQuestion();
  return coachAnswer(await readCoachItemState(ws, kind, ref));
}
