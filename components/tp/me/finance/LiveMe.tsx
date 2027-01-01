'use client';
/** My work on the coach's own data: the server's first answer, then the page's own reads. */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cairoDateAt } from '../../../../lib/time/cairo-calendar';
import type { SalaryMonth } from '../../../../lib/trainer-portal/coach-reads';
import type { PointsMonth } from '../../../../lib/trainer-portal/points-totals';
import { useDeckPage } from '../../../po/deck/context';
import { useShellCopy } from '../../../shell/wo/hooks';
import { get } from '../../today/live-port';
import { Finance, forget } from './Finance';
import type { Event, LinesPort, Work, WorkRead } from './model';
import { LangCtx } from './parts';
import { pointsOf, salariesOf, unread } from './read';

export type First = {
  /** Whose numbers these are. */
  who: string;
  ws: string;
  /** When the server read them. */
  at: number;
  /** The running Cairo day, and the twelve months that end with it. */
  now: string;
  from: string;
  to: string;
  points: PointsMonth[] | null;
  pay: SalaryMonth[] | null;
  /** null: it could not be read. */
  work: Work | 'none' | null;
};
type Held = Pick<First, 'who' | 'at' | 'now' | 'points' | 'pay'> & {
  work: Map<string, Work | 'none' | 'failed'>;
};
/* The frame starts the page again for every gym. What belongs to the person stays while they stay on the page; another
   account, or a visit after the page was left, begins with the server's answer. */
let held: Held | null = null;
/** The last answer of the server that began a visit. The browser may hand the same one out again on a step back. */
let used = 0;
const begin = (f: First): Held => ({
  who: f.who,
  at: used === f.at ? 0 : f.at,
  now: f.now,
  points: f.points,
  pay: f.pay,
  work: new Map([[f.ws, f.work ?? 'failed']]),
});
/** An answer older than this is read again: the browser may hold a page for long. */
const OLD = 30_000;

export function LiveMe({ first }: { first: First }) {
  const { locale } = useShellCopy();
  const deck = useDeckPage();
  const query = useSearchParams();
  const router = useRouter();
  /* The gym on the screen, not the one the server was asked with. */
  const ws = query.get('workspace') ?? first.ws;
  const [data, setData] = useState<Held>(() => {
    if (typeof window === 'undefined') return begin(first);
    if (held?.who !== first.who) forget();
    const stays =
      held?.who === first.who &&
      deck.arrival === 'switch' &&
      held.at >= first.at;
    if (!stays) {
      held = begin(first);
      used = first.at;
    }
    return held!;
  });
  const keep = useCallback((change: (d: Held) => Partial<Held>) => {
    if (!held) return;
    held = { ...held, ...change(held) };
    setData(held);
  }, []);
  const { who } = first;
  /* The answers of the routes were checked on the server (coach-reads.server.ts); they are not checked twice. */
  /** Money and points of the person, read again. A failure never takes away what is on the screen. */
  const person = useCallback(
    async (what: 'points' | 'pay') => {
      const q = new URLSearchParams({ from: first.from, to: first.to });
      const got = await get(
        what === 'points' ? '/api/coach-points/months' : '/api/coach-salary',
        q,
      );
      if (held?.who !== who || got === null || got === 'denied') return;
      if (what === 'points') {
        const { months } = got as { months: PointsMonth[] };
        keep(() => ({ points: months }));
      } else keep(() => ({ pay: got as SalaryMonth[] }));
    },
    [first.from, first.to, who, keep],
  );
  /** The work of one gym. The answer is put under the gym that was asked for, whichever is open by then. */
  const gym = useCallback(
    async (id: string) => {
      const got = await get(
        '/api/coach-my-work',
        new URLSearchParams({ workspace: id, month: first.to }),
      );
      if (held?.who !== who) return;
      keep((d) => ({
        work: new Map(d.work).set(
          id,
          got === 'denied'
            ? 'none'
            : ((got as Work | null) ?? d.work.get(id) ?? 'failed'),
        ),
      }));
    },
    [first.to, who, keep],
  );
  /* What is missing for this gym, and everything that has grown old: on the way in, and when the person comes back. */
  useEffect(() => {
    const fresh = () => {
      if (document.visibilityState === 'hidden' || !held) return;
      /* A new Cairo day may be a new month: the page is asked for again, whole. */
      if (cairoDateAt(new Date()) !== first.now) return router.refresh();
      const old = Date.now() - held.at > OLD;
      if (old) {
        held = { ...held, at: Date.now() };
        void person('points');
        void person('pay');
      }
      if (old || !held.work.has(ws)) void gym(ws);
    };
    fresh();
    document.addEventListener('visibilitychange', fresh);
    return () => document.removeEventListener('visibilitychange', fresh);
  }, [ws, gym, person, router, first.now]);

  const me = useMemo(
    () => ({
      now: data.now,
      points: data.points ? pointsOf(data.points) : [unread(first.to)],
      pay: salariesOf(data.pay ?? []),
    }),
    [data.now, data.points, data.pay, first.to],
  );
  const port = useCallback<LinesPort>(async (month, f, after) => {
    const q = new URLSearchParams({ month });
    if (f.ws) q.set('workspace', f.ws);
    if (f.why) q.set('reason', f.why);
    if (f.sign) q.set('sign', String(f.sign));
    if (f.day) q.set('day', String(f.day));
    if (after) q.set('after', after);
    const got = await get('/api/coach-points/lines', q);
    return got === 'denied'
      ? null
      : (got as { lines: Event[]; next: string | null } | null);
  }, []);
  const names = useMemo(
    () =>
      Object.fromEntries(
        (data.points ?? []).flatMap((m) => m.gyms.map((g) => [g.ws, g.name])),
      ),
    [data.points],
  );
  return (
    <LangCtx.Provider value={locale === 'ar' ? 'ar' : 'en'}>
      <Finance
        me={me}
        ws={ws}
        goTo={(to) =>
          window.history.pushState(null, '', deck.href(deck.inWorkspace(to)))
        }
        names={names}
        work={(id): WorkRead => data.work.get(id) ?? 'loading'}
        port={port}
        both
        at={query.get('month') ?? undefined}
        lost={{ points: !data.points, pay: !data.pay }}
        retry={(what) => (what === 'work' ? gym(ws) : person(what))}
      />
    </LangCtx.Provider>
  );
}
