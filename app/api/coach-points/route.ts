import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachPoints } from '../../../lib/trainer-portal/coach-today.server';

export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const from = q.get('from') ?? '';
  const to = q.get('to') ?? '';
  const ws = q.get('workspace');
  const limit = Number(q.get('limit') ?? 50);
  if (
    !MONTH.test(from) ||
    !MONTH.test(to) ||
    from > to ||
    (ws !== null && !isUuid(ws)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    return badQuestion();
  return coachAnswer(
    await readCoachPoints({
      from: `${from}-01`,
      to: `${to}-01`,
      ws,
      after: q.get('after')?.slice(0, 100) ?? null,
      limit,
    }),
  );
}
