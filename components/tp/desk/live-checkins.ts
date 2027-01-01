/** Check-ins on the coach's own records: the queue, one check-in on a press, and the one "reviewed". */
import { coachReviewedAction } from '../../../app/(app)/coach-file-actions';
import { avatarOf } from '../../../lib/avatars/presets';
import { groundOf } from '../today/read';
import type { Question, Sent } from './answers';
import {
  askFor,
  minutes,
  need,
  num,
  obj,
  once,
  reader,
  seenAt,
  str,
  type Raw,
} from './live';
import type { Band, CheckinPort, Ended, Page, Person, Row } from './port';

const PATH = { list: '/api/coach-queue', one: '/api/coach-checkin' };
const BANDS: Record<string, Band> = {
  late: 'late',
  today: 'today',
  later: 'later',
  undated: 'none',
};
export function personOf(id: string, x: unknown): Omit<Person, 'mine' | 'id'> {
  const c = need(obj(x));
  return {
    client: id,
    name: need(str(c.name) && c.name),
    telegram: str(c.telegram) ? c.telegram : null,
    /* No list carries numbers: it comes with the one that is opened. */
    phone: undefined,
    look: {
      ...avatarOf(str(c.drawing) ? c.drawing : null),
      ground: groundOf(id),
    },
  };
}
/** The number of the last week that was sent, counted back over the weeks before this one; ice is not a week. */
function lastWeek(week: number, before: unknown): number | null {
  if (!Array.isArray(before)) return null;
  let k = week;
  for (const x of [...before].reverse()) {
    if (x === 'frozen') continue;
    k -= 1;
    if (x === 'answered' || x === 'waiting' || x === 'late') return k;
  }
  return null;
}
function rowOf(x: unknown, clients: Raw, at: number): Row {
  const r = need(obj(x)),
    who = need(str(r.client) && r.client),
    client = need(obj(clients[who])),
    week = num(r.week) ? r.week : null,
    mine = r.mine === true,
    refused = obj(r.rejected),
    reason = refused && str(refused.reason) ? refused.reason.trim() : '',
    sent = minutes(r.submitted_at, at),
    began = str(r.window_started_at) ? minutes(r.window_started_at, at) : sent;
  return {
    id: need(str(r.ref) && r.ref),
    ...personOf(who, client),
    mine,
    left: mine && client.own !== true,
    week,
    on: str(r.on) ? r.on : null,
    sent,
    began: str(r.moved_at) ? minutes(r.moved_at, at) : began,
    due: str(r.due_at) ? minutes(r.due_at, at) : null,
    band: need(BANDS[String(r.band)]),
    silent: num(r.missed_before) ? r.missed_before : 0,
    first: r.first === true,
    last: week === null ? null : lastWeek(week, r.weeks),
    cover: r.cover_candidate === true,
    ...(refused
      ? {
          refused: {
            reason: { ar: reason, en: reason },
            mine: refused.mine === true,
          },
        }
      : {}),
  };
}
const FOUR = ['late', 'today', 'later', 'undated'] as const;
/** The pages of one question as one page. The numbers are the last answer's. */
export function pageOf(pages: Raw[], mine: boolean, find: string): Page {
  const last = need(pages.at(-1)),
    totals = need(obj(last.totals)),
    count = (scope: string) => {
      const n = need(obj(totals[scope]));
      return Object.fromEntries(
        FOUR.map((b) => [b, need(num(n[b]) && { n: n[b] as number }).n]),
      ) as Record<(typeof FOUR)[number], number>;
    },
    gym = count('gym'),
    own = count('mine'),
    sum = (n: typeof gym) => FOUR.reduce((a, b) => a + n[b], 0),
    of = mine ? own : gym,
    /* Every page counts from its own moment; they are brought to the last one. */
    at = seenAt(last.as_of),
    rows = once(
      pages.flatMap((p) =>
        need(Array.isArray(p.rows) && p.rows).map((r) =>
          rowOf(r, need(obj(p.clients)), at),
        ),
      ),
    ),
    total = need(num(last.matched) && { n: last.matched }).n;
  const found = (b: Band) =>
    /* While somebody is looked for, only what is all here can be counted. */
    total > rows.length ? null : rows.filter((r) => r.band === b).length;
  return {
    rows,
    total,
    at,
    totals: {
      gym: sum(gym),
      mine: sum(own),
      ...(find
        ? {
            late: found('late'),
            today: found('today'),
            later: found('later'),
            none: found('none'),
          }
        : {
            late: of.late,
            today: of.today,
            later: of.later,
            none: of.undated,
          }),
    },
  };
}
const sentOf = (x: unknown, week: number | null): Sent => {
  const s = need(obj(x));
  return {
    formId: need(str(s.formId) && s.formId),
    v: need(num(s.version) && { v: s.version }).v,
    form: need(Array.isArray(s.questions) && s.questions) as Question[],
    week,
    on: str(s.on) ? s.on : null,
    a: need(obj(s.answers)),
    skipped: need(Array.isArray(s.skipped) && s.skipped) as string[],
  };
};
const ENDED: Record<string, Ended> = {
  done_by_me: 'done',
  taken: 'taken',
  gone: 'gone',
};

export function liveCheckins(
  ws: string,
  /** The frame's numbers of the same moment (COORDINATION 23). */
  onSummary: (summary: unknown, askedAt: number) => void,
): CheckinPort {
  const list = reader((q, after, limit) =>
    askFor(PATH.list, {
      workspace: ws,
      scope: q.mine ? 'mine' : 'gym',
      search: q.find.trim(),
      after,
      limit: String(limit),
    }),
  );
  const stateOf = async (id: string) => {
    const got = await askFor('/api/coach-state', {
      workspace: ws,
      kind: 'checkin',
      ref: id,
    });
    return {
      state: got.state === 'open' ? 'open' : need(ENDED[String(got.state)]),
      client: str(got.client) ? got.client : null,
    } as const;
  };
  return {
    read: async (q) => pageOf(await list(q), q.mine, q.find.trim()),
    async one(id) {
      /* One to a page, the page that holds it: exactly this one, or what became of it. */
      const got = await askFor(PATH.list, {
        workspace: ws,
        scope: 'gym',
        focus: id,
        limit: '1',
      });
      const row = need(Array.isArray(got.rows) && got.rows)
        .map((r) => rowOf(r, need(obj(got.clients)), seenAt(got.as_of)))
        .find((r) => r.id === id);
      if (row) return row;
      const { state, client } = await stateOf(id);
      return { ended: state === 'open' ? 'gone' : state, client };
    },
    async open(r) {
      const got = await askFor(PATH.one, { workspace: ws, ref: r.id }, 'POST');
      need(got.status === 'ok' && got.ref === r.id);
      return {
        ...('phone' in got ? { phone: str(got.phone) ? got.phone : null } : {}),
        ...(ENDED[String(got.state)]
          ? { ended: ENDED[String(got.state)] }
          : {}),
        now: sentOf(got.now, r.week),
        was: got.was ? sentOf(got.was, r.last ?? null) : null,
      };
    },
    async review(r) {
      const askedAt = Date.now(),
        got = await coachReviewedAction({ ws, id: need(r.client) }, r.id);
      if (got.after) onSummary(got.after.summary, askedAt);
      switch (got.result) {
        case 'done':
          return {
            how: 'done',
            ...(r.cover ? { cover: got.coverage ?? null } : {}),
          };
        case 'already_answered':
          return { how: 'taken' };
        case 'not_permitted':
          return { how: 'denied' };
        case 'lost':
          throw new Error('lost');
      }
      /* Turned away before anything was written. */
      if (got.ok) throw new Error('lost');
      return { how: got.why === 'denied' ? 'denied' : 'failed' };
    },
    state: async (id) => (await stateOf(id)).state,
  };
}
