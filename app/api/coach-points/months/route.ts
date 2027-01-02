import {
  badQuestion,
  coachAnswer,
} from '../../../../lib/trainer-portal/coach-answer';
import { readPointsMonths } from '../../../../lib/trainer-portal/coach-reads.server';

export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const from = q.get('from') ?? '';
  const to = q.get('to') ?? '';
  if (!MONTH.test(from) || !MONTH.test(to) || from > to) return badQuestion();
  return coachAnswer(await readPointsMonths(`${from}-01`, `${to}-01`));
}
