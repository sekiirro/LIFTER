import 'server-only';
/** The coach's Today, its lists, the preview and the one "reviewed" request. The database checks who asks and for which gym. */
import { cookies } from 'next/headers';
import { getActor } from '../auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { createSessionClient } from '../supabase/server';
import { confirmTrainerCheckinFollowup } from '../workforce/checkins';
import {
  afterFrom,
  checkinItems,
  coverOf,
  pointsFrom,
  previewFrom,
  summaryFrom,
  todayFrom,
  weeksOf,
  workListFrom,
  type AfterTask,
  type Cover,
} from './coach-today';

/** null: it could not be read, which is never the same as nothing there. */
export async function ask<T>(
  name: string,
  args: Record<string, unknown>,
  from: (x: unknown) => T | null,
): Promise<T | 'denied' | 'signed_out' | 'invalid_input' | null> {
  try {
    if (!(await getActor())) return 'signed_out';
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc(name, args);
    if (error)
      return error.code === '42501'
        ? 'denied'
        : error.code === '22023'
          ? 'invalid_input'
          : null;
    return from(data);
  } catch {
    return null;
  }
}

/**
 * Fills `week` with the number the client's file shows, by the same function and never a second time in SQL. It stays null,
 * and the page shows the date, when it cannot be read.
 */
export async function numbered<T>(
  ws: string,
  answer: T,
  client = '',
  strip = false,
): Promise<T> {
  const items = checkinItems(answer, client);
  const ids = [...new Set(items.map((i) => i.client))];
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 50) }, (_, n) =>
      ask(
        'coach_client_rows',
        { p_workspace_id: ws, p_ids: ids.slice(n * 50, n * 50 + 50) },
        weeksOf,
      ),
    ),
  );
  const weeks = new Map(
    parts.flatMap((p) => (p && typeof p !== 'string' ? [...p] : [])),
  );
  for (const { item } of items) {
    const week = weeks.get(String(item.ref));
    item.week = week?.k ?? null;
    /* Absent, never an empty rhythm, when the week is not known. */
    if (strip && week)
      Object.assign(item, {
        weeks: week.weeks,
        first: week.first,
        missed_before: week.missed_before,
      });
  }
  return answer;
}

/** The first screen with the counts of every gym; `summary` is null, never zeros, when it could not be read. */
export async function readCoachToday(
  ws: string,
  q: { people: number; marks: number; sources: string[] | null },
) {
  const [today, summary] = await Promise.all([
    ask(
      'coach_today',
      {
        p_workspace_id: ws,
        p_people: q.people,
        p_marks: q.marks,
        p_sources: q.sources,
      },
      todayFrom,
    ),
    ask('coach_work_summary', {}, summaryFrom),
  ]);
  if (!today || typeof today === 'string') return today;
  return {
    ...(await numbered(ws, today)),
    summary: summary && typeof summary !== 'string' ? summary : null,
  };
}

export type WorkQuery = {
  bands: string[];
  by: string;
  kinds: string[] | null;
  day: string | null;
  from: string | null;
  to: string | null;
  search: string | null;
  after: string | null;
  focus: string | null;
  limit: number;
};
export async function readCoachWork(ws: string, q: WorkQuery) {
  const got = await ask(
    'coach_work_list',
    {
      p_workspace_id: ws,
      p_bands: q.bands,
      p_by: q.by,
      p_kinds: q.kinds,
      p_day: q.day,
      p_search: q.search,
      p_after: q.after,
      p_limit: q.limit,
      p_focus: q.focus,
      p_from: q.from,
      p_to: q.to,
    },
    workListFrom,
  );
  return !got || typeof got === 'string' ? got : numbered(ws, got);
}

export async function readCoachPreview(ws: string, assignment: string) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return ask(
    'coach_checkin_preview',
    { p_workspace_id: ws, p_assignment_id: assignment },
    (x) => previewFrom(x, locale),
  );
}

/** `from` and `to` are the first days of months. */
export const readCoachPoints = (q: {
  from: string;
  to: string;
  ws: string | null;
  after: string | null;
  limit: number;
}) =>
  ask(
    'coach_my_points',
    {
      p_from: q.from,
      p_to: q.to,
      p_workspace_id: q.ws,
      p_after: q.after,
      p_limit: q.limit,
    },
    pointsFrom,
  );

export type Reviewed = {
  result: 'done' | 'already_answered' | 'not_permitted' | 'lost';
  /** Null after a write that stands whose counts could not be read again: the page never works them out itself. */
  after: AfterTask | null;
  /** Only when this review was of a colleague's check-in; a repeated press says what is recorded. */
  coverage?: Cover;
};

/**
 * "Reviewed", for every page that offers it: the one existing write, then the counts in the same request. The caller has
 * checked that the check-in is this client's.
 */
export async function coachReviewed(
  ws: string,
  clientId: string,
  assignment: string,
): Promise<Reviewed> {
  let result: Reviewed['result'] = 'lost';
  let coverage: Cover | undefined;
  try {
    const said = await confirmTrainerCheckinFollowup({
      workspaceId: ws,
      assignmentId: assignment,
    });
    if (said.status === 'ok') {
      result = 'done';
      coverage = coverOf(said.coverage, said.replayed === true);
    } else if (said.status === 'already_answered') result = 'already_answered';
    else if (said.status === 'denied') result = 'not_permitted';
  } catch {
    return { result, after: null };
  }
  if (result !== 'done' && result !== 'already_answered')
    return { result, after: null };
  const after = await ask(
    'coach_after_task',
    { p_workspace_id: ws, p_client_id: clientId },
    afterFrom,
  );
  return {
    result,
    ...(coverage ? { coverage } : {}),
    after:
      after && typeof after !== 'string'
        ? await numbered(ws, after, clientId)
        : null,
  };
}
