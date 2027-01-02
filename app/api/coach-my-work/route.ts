import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readMyGymWork } from '../../../lib/trainer-portal/coach-reads.server';

export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** What waits for the coach in one gym, and how the month's check-ins went there. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const month = q.get('month') ?? '';
  if (!isUuid(ws) || !MONTH.test(month)) return badQuestion();
  return coachAnswer(await readMyGymWork(ws, `${month}-01`));
}
