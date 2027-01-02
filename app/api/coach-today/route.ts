import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachToday } from '../../../lib/trainer-portal/coach-today.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const people = Number(q.get('people') ?? 30);
  const marks = Number(q.get('marks') ?? 40);
  if (
    !isUuid(ws) ||
    !Number.isInteger(people) ||
    people < 1 ||
    people > 60 ||
    !Number.isInteger(marks) ||
    marks < 1 ||
    marks > 120
  )
    return badQuestion();
  return coachAnswer(
    await readCoachToday(ws, {
      people,
      marks,
      sources: q.get('sources')?.split(',') ?? null,
    }),
  );
}
