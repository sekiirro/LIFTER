import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';
import { readCoachPreview } from '../../../lib/trainer-portal/coach-today.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const assignment = q.get('assignment');
  if (!isUuid(ws) || !isUuid(assignment)) return badQuestion();
  return coachAnswer(await readCoachPreview(ws, assignment));
}
