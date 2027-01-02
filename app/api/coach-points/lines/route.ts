import { isUuid } from '../../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../../lib/trainer-portal/coach-answer';
import { readPointLines } from '../../../../lib/trainer-portal/coach-reads.server';
import {
  POINT_REASONS,
  type PointReason,
} from '../../../../lib/trainer-portal/points-totals';

export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^([1-9]|[12]\d|3[01])$/;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const month = q.get('month') ?? '';
  const [ws, reason, sign, day] = ['workspace', 'reason', 'sign', 'day'].map(
    (k) => q.get(k),
  ) as [string | null, string | null, string | null, string | null];
  const limit = Number(q.get('limit') ?? 50);
  // A filter that cannot be read is refused: it must never fall away and answer with every line.
  if (
    !MONTH.test(month) ||
    (ws !== null && !isUuid(ws)) ||
    (reason !== null &&
      !(POINT_REASONS as readonly string[]).includes(reason)) ||
    (sign !== null && sign !== '1' && sign !== '-1') ||
    (day !== null && !DAY.test(day)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    return badQuestion();
  return coachAnswer(
    await readPointLines({
      month: `${month}-01`,
      ws,
      reason: reason as PointReason | null,
      sign: sign === null ? null : sign === '1' ? 1 : -1,
      day: day === null ? null : Number(day),
      after: q.get('after')?.slice(0, 100) ?? null,
      limit,
    }),
  );
}
