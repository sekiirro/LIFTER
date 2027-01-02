'use client';

/**
 * The shared Clients list as a coach asks for it: every client of one gym, through T02-B's `/api/coach-clients` alone. Nothing here
 * adds, exports or reassigns, and none of the owners' actions is named.
 */
import {
  keepCoachLayoutAction,
  resetCoachLayoutAction,
} from '../../../app/(app)/coach-list-actions';
import { CLIENTS_PAGE_SIZE } from '../../../lib/client-directory/table-columns';
import type { CoachListPlace } from '../../../lib/client-file/coach-read.server';
import type { CoachRowFacts } from '../../../lib/client-file/coach';
import type { ListPort } from '../../clients-table/port';
import { chosen } from './chosen';
import { factsFor, nothingAsked, withPhones } from './rows';
import { ownWords } from './words';

type Question = {
  workspaceId?: string | null;
  searchTokens?: unknown;
  filters?: Record<string, unknown>;
  sort?: unknown;
  ranked?: boolean;
  page?: { limit?: number; cursor?: string | null };
};
/** null: it could not be read. */
async function ask<T>(ws: string, more: Record<string, string>) {
  const answer = await fetch(
    `/api/coach-clients?${new URLSearchParams({ workspace: ws, ...more })}`,
    {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    },
  ).catch(() => null);
  if (!answer) return { status: 'unavailable' as const };
  if (answer.status === 401 || answer.status === 403)
    return { status: 'not_permitted' as const };
  const body = answer.ok
    ? ((await answer.json().catch(() => null)) as T | null)
    : null;
  return body
    ? { status: 'ok' as const, body }
    : { status: 'unavailable' as const };
}

const no = async () => ({ status: 'not_permitted' as const });

/*
 * The shared list turns its pages by where they begin; this door is asked by their number. Every answer says both, and it is kept for
 * the visit, since the list is there again at once on the way back from a client.
 */
const places = new Map<string, number>();

export function coachListPort(
  ws: string,
  me: string,
  locale: 'ar' | 'en',
  /** The page the list opens with: where it begins and where the next one does. */
  first: { page: number; start: string | null; after: string | null } | null,
): ListPort {
  const opening = (from: string) =>
    first && from === first.start
      ? first.page
      : first && from === first.after
        ? first.page + 1
        : undefined;
  const at = (q: Question, from: string) =>
    JSON.stringify([ws, q.searchTokens, q.filters, q.sort, q.ranked, from]);
  const open: ListPort['open'] = async (input, page) => {
    const q = input as Question;
    const got = await ask<CoachListPlace>(ws, {
      q: JSON.stringify({
        search_tokens: q.searchTokens ?? [],
        filters: q.filters ?? {},
        sort: q.sort ?? {},
        page: { limit: q.page?.limit ?? CLIENTS_PAGE_SIZE, cursor: null },
      }),
      page: String(page),
      ...(q.ranked === false ? { ranked: '0' } : {}),
    });
    if (got.status !== 'ok') return { status: got.status };
    const { opened, total } = got.body;
    if (!opened) return { status: 'unavailable' };
    if (opened.start) places.set(at(q, opened.start), opened.page);
    if (opened.after) places.set(at(q, opened.after), opened.page + 1);
    return {
      status: 'ok',
      total,
      page: opened.page,
      start: opened.start,
      after: opened.after,
      rows: withPhones(opened),
    };
  };
  return {
    can: {
      gyms: false,
      reassign: false,
      data: false,
      plans: false,
      add: false,
    },
    own: { id: me, words: ownWords(locale) },
    chosen: chosen(locale),
    airy: true,
    ranks: true,
    blank: nothingAsked,
    open,
    page: async (input) => {
      const q = input as Question;
      const from = q.page?.cursor ?? null;
      const page =
        from === null ? 0 : (places.get(at(q, from)) ?? opening(from));
      if (page === undefined) return { status: 'unavailable' };
      const got = await open(input, page);
      return got.status === 'ok'
        ? { status: 'ok', rows: got.rows, nextCursor: got.after }
        : got;
    },
    facts: async (ids) => {
      const got = await ask<CoachRowFacts>(ws, { ids: ids.join() });
      return got.status === 'ok' ? factsFor(got.body) : null;
    },
    /* The page brings the packages, and no coach but the reader is ever named. */
    packages: no,
    coaches: no,
    reassign: no,
    plans: no,
    count: async () => null,
    csv: async () => ({ ok: false, why: 'denied' }),
    keepLayout: keepCoachLayoutAction,
    resetLayout: resetCoachLayoutAction,
  };
}
