import {
  readCoachAnswers,
  readCoachFile,
  readCoachReadings,
  readCoachTerms,
} from '../../../lib/client-file/coach-read.server';
import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';

export const dynamic = 'force-dynamic';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One client's file (`part` absent), or what is asked for later: `terms`, `readings`, `answers`. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  const id = q.get('client');
  const part = q.get('part') ?? 'file';
  if (!isUuid(ws) || !isUuid(id)) return badQuestion();
  if (part === 'file') {
    const got = await readCoachFile(ws, id);
    return coachAnswer(
      got.status === 'ok'
        ? got.client
        : got.status === 'failed'
          ? null
          : got.status,
    );
  }
  const before = q.get('before') ?? '';
  if (part === 'terms') {
    const at = q.get('at');
    return isUuid(before) && (at === null || isUuid(at))
      ? coachAnswer(await readCoachTerms(ws, id, before, at))
      : badQuestion();
  }
  if (part === 'readings') {
    const from = q.get('from');
    return DAY.test(before) && (from === null || DAY.test(from))
      ? coachAnswer(await readCoachReadings(ws, id, before, from))
      : badQuestion();
  }
  const ids = (q.get('ids') ?? '').split(',');
  return part === 'answers' && ids.length <= 60 && ids.every(isUuid)
    ? coachAnswer(await readCoachAnswers(ws, id, ids))
    : badQuestion();
}
