import { coachAnswer } from '../../../lib/trainer-portal/coach-answer';
import { summaryFrom } from '../../../lib/trainer-portal/coach-today';
import { ask } from '../../../lib/trainer-portal/coach-today.server';

export const dynamic = 'force-dynamic';

/** The numbers of the coach's frame (R1), for every gym of the caller. A failed read is 503, never zeros. */
export async function GET() {
  return coachAnswer(await ask('coach_work_summary', {}, summaryFrom));
}
