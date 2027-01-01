'use client';
/** Today on the coach's own data. Every answer is asked for at one gym, kept nowhere, and checked before it is shown. */
import type { Item } from './model';
import type { Got, TodayPort } from './port';
import {
  askOf,
  dayFrom,
  owedFrom,
  pageFrom,
  readingFrom,
  type FirstScreen,
} from './read';

const ROUTES = {
  today: '/api/coach-today',
  work: '/api/coach-work',
  preview: '/api/coach-preview',
  forms: '/api/coach-forms',
};
/**
 * Reloads once so the server can lead to the sign-in. When the page opens again and the reads are still turned away, a
 * second reload would only repeat that without end, so the list says it could not be read instead.
 */
const TRIED = 'lifter:today:signin';
function signInAgain() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(TRIED) ?? 0) < 60_000)
      return;
    sessionStorage.setItem(TRIED, String(Date.now()));
  } catch {
    /* Nothing can be remembered here, so nothing is reloaded. */
    return;
  }
  location.reload();
}
export async function get(
  path: string,
  q: URLSearchParams,
  /** POST: the asking itself is written down. */
  method: 'GET' | 'POST' = 'GET',
): Promise<Got<unknown>> {
  try {
    const r = await fetch(`${path}?${q}`, {
      method,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    /* The session ran out: the page itself leads to the sign-in. */
    if (r.type === 'opaqueredirect' || r.status === 401) {
      signInAgain();
      return null;
    }
    if (r.status === 403) return 'denied';
    return r.ok || r.status === 404 ? ((await r.json()) as unknown) : null;
  } catch {
    return null;
  }
}
const read = <T>(got: Got<unknown>, from: (x: unknown) => T | null): Got<T> =>
  got === null || got === 'denied' ? got : from(got);
export const refOf = (i: Item) => i.id.slice(i.id.indexOf(':') + 1);

/** Where a task is done and where a client's file is: the pages that exist, at exactly this one. */
export function addressOf(ws: string, who: string, item?: Item) {
  const q = new URLSearchParams({ workspace: ws });
  if (item?.kind === 'checkin') {
    q.set('assignment', refOf(item));
    /* Reviewed or not, the way back leads to this place on Today. */
    q.set('from', 'today');
    return `/trainer-check-ins?${q}`;
  }
  /* The file's way back then says Today and leads to the place that was left. */
  q.set('from', 'today');
  if (item?.kind === 'plan')
    q.set(
      'tab',
      item.halves?.workout && !item.halves.food ? 'nutrition' : 'workout',
    );
  if (item?.kind === 'food') {
    q.set('tab', 'nutrition');
    q.set('plan', item.plan!);
    q.set('request', refOf(item));
  }
  return `/clients/${encodeURIComponent(who)}?${q}`;
}

/** `summary`: the coach's numbers of the same moment, for the frame (COORDINATION 23). */
export const summaryOf = (x: unknown) =>
  (x as { summary?: unknown } | null)?.summary ?? null;

export const livePort = (
  ws: string,
  /** `askedAt`: this device's clock when the question was sent, so an older answer never replaces a newer one. */
  onSummary: (summary: unknown, askedAt: number) => void,
): TodayPort => {
  const at = (more: Record<string, string> = {}) =>
    new URLSearchParams({ workspace: ws, ...more });
  return {
    live: true,
    again: async (day) => {
      const askedAt = Date.now();
      return read(await get(ROUTES.today, at()), (x) => {
        const next = dayFrom(x, day);
        const summary = summaryOf(x);
        if (next && summary) onSummary(summary, askedAt);
        return next;
      });
    },
    preview: async (item) => {
      const got = await get(ROUTES.preview, at({ assignment: refOf(item) }));
      return got === 'denied' ? { status: 'denied' } : readingFrom(got);
    },
    page: async (day, q) => {
      const { stamp } = day as FirstScreen;
      const ask = askOf(q, stamp);
      ask.set('workspace', ws);
      return read(await get(ROUTES.work, ask), (x) => pageFrom(x, stamp));
    },
    owed: async (day, after) =>
      read(
        await get(
          ROUTES.forms,
          at({ limit: '30', ...(after ? { after } : {}) }),
        ),
        (x) => owedFrom(x, (day as FirstScreen).stamp),
      ),
    to: (what, who, item) =>
      addressOf(ws, who, what === 'task' ? item : undefined),
  };
};
