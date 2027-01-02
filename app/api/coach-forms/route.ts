import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readOverdueForms } from '../../../lib/trainer-portal/coach-reads.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const limit = Number(q.get('limit') ?? 20);
  if (!isUuid(ws) || !Number.isInteger(limit) || limit < 1 || limit > 30)
    return badQuestion();
  return coachAnswer(
    await readOverdueForms(ws, {
      search: q.get('search')?.trim().slice(0, 80) ?? '',
      after: q.get('after')?.slice(0, 200) ?? null,
      limit,
    }),
  );
}
