import {
  readCoachPlace,
  readCoachRows,
} from '../../../lib/client-file/coach-read.server';
import { isUuid } from '../../../lib/registration-links/validation';
import {
  badQuestion,
  coachAnswer,
} from '../../../lib/trainer-portal/coach-answer';

export const dynamic = 'force-dynamic';

/** `?ids=` gives the rows' own drawing; `?q=` (the list's question, as JSON) gives a page of the list or one person's place in it; `&ranked=0` when its order was chosen by hand. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const ws = q.get('workspace');
  if (!isUuid(ws)) return badQuestion();
  const ids = q.get('ids');
  if (ids !== null) {
    const list = ids.split(',');
    return list.length <= 50 && list.every(isUuid)
      ? coachAnswer(await readCoachRows(ws, list))
      : badQuestion();
  }
  const client = q.get('client');
  const page = q.get('page') === null ? null : Number(q.get('page'));
  const asked = q.get('q') ?? '';
  let query: unknown = null;
  try {
    if (asked.length <= 2000) query = JSON.parse(asked);
  } catch {
    query = null;
  }
  if (
    !query ||
    typeof query !== 'object' ||
    Array.isArray(query) ||
    (client !== null && !isUuid(client)) ||
    (page !== null && (!Number.isSafeInteger(page) || page < 0 || page > 1e5))
  )
    return badQuestion();
  return coachAnswer(
    await readCoachPlace(
      ws,
      query as Record<string, unknown>,
      client,
      page,
      q.get('ranked') !== '0',
    ),
  );
}
