import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachCheckins } from '../../../lib/trainer-portal/coach-queue.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const limit = Number(q.get('limit') ?? 30);
  const focus = q.get('focus');
  if (
    !isUuid(ws) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 30 ||
    (focus !== null && !isUuid(focus))
  )
    return badQuestion();
  return coachAnswer(
    await readCoachCheckins(ws, {
      scope: q.get('scope') ?? 'gym',
      bands: q.get('bands')?.split(',') ?? null,
      search: q.get('search')?.trim().slice(0, 80) || null,
      after: q.get('after')?.slice(0, 200) ?? null,
      focus,
      limit,
    }),
  );
}
