import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachWork } from '../../../lib/trainer-portal/coach-today.server';

export const dynamic = 'force-dynamic';

const moment = (x: string | null) =>
  x === null || (x.length <= 40 && !Number.isNaN(Date.parse(x)));

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const limit = Number(q.get('limit') ?? 30);
  const day = q.get('day');
  const from = q.get('from');
  const to = q.get('to');
  if (
    !isUuid(ws) ||
    !q.get('bands') ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 30 ||
    (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) ||
    !moment(from) ||
    !moment(to)
  )
    return badQuestion();
  /* Unknown words are refused by the database, not dropped here. */
  return coachAnswer(
    await readCoachWork(ws, {
      bands: q.get('bands')!.split(','),
      by: q.get('by') ?? 'item',
      kinds: q.get('kinds')?.split(',') ?? null,
      day,
      from,
      to,
      search: q.get('search')?.trim().slice(0, 80) || null,
      after: q.get('after')?.slice(0, 200) ?? null,
      focus: q.get('focus')?.slice(0, 60) ?? null,
      limit,
    }),
  );
}
