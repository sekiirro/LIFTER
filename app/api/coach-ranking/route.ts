import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachRanking } from '../../../lib/trainer-portal/coach-reads.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const month = q.get('month');
  const after = Number(q.get('after') ?? 0);
  if (
    !isUuid(ws) ||
    (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) ||
    !Number.isSafeInteger(after) ||
    after < 0 ||
    after > 1e6
  )
    return badQuestion();
  return coachAnswer(await readCoachRanking(ws, { month, after, limit: 60 }));
}
