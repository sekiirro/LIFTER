'use client';

/**
 * The Team page on real data. The first answer is streamed by the page; every change goes through a server action that answers with
 * the team as it is afterwards, so what stands here is always what the database says.
 */
// First: the page's own rules are written to win over these.
import './core.css';
import { MotionConfig } from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createPersonAction,
  grantAction,
  handPointsAction,
  movePointAction,
  readPointsAction,
  readTeamAction,
  removeAction,
  renameAction,
  reviewCheckinAction,
  revokeAction,
  saveLooksAction,
  saveResultsAction,
  sendLinksAction,
  setPointValueAction,
  settleCheckinAction,
} from '../../../app/(app)/(gated)/team/people-actions';
import type { Look } from '../../../lib/platform-owner/look';
import {
  cleanName,
  PAUSE_SECONDS,
  type PointsAnswer,
  type TeamAnswer,
  type TeamModel,
  type TeamReading,
  type Trouble,
} from '../../../lib/platform-owner/people';
import type {
  BookReading,
  Spot,
} from '../../../lib/platform-owner/performance';
import { useShellCopy } from '../../shell/wo/hooks';
import { finishOf } from '../deck/core';
import { count, moneyText, put, wordsFor } from './copy';
import { People } from './People';
import {
  TeamContext,
  type Note,
  type PointsState,
  type Space,
  type Team,
} from './store';
import { LiveWork } from './work/LiveWork';
import { Performance } from './work/Performance';
import { useWork } from './work/store';
import { moreFor, monthName, pts } from './words';

/** Longer than any answer takes. After it nobody can say whether it arrived, so the page looks again and says that. */
const PATIENCE = 25_000;
function inTime<T>(work: Promise<T>): Promise<T> {
  let id = 0;
  return Promise.race([
    work,
    new Promise<never>((_, no) => {
      id = window.setTimeout(() => no(new Error('no_answer')), PATIENCE);
    }),
  ]).finally(() => window.clearTimeout(id));
}
const eventsOf = (x: PointsState | undefined) =>
  x && x !== 'failed' ? x.events : [];
/** Answers this browser has already shown. Going back brings the same one again, from before whatever happened since. */
const shown = new WeakSet<Promise<TeamReading>>();

export function LiveTeam({
  first,
  at,
  book,
}: {
  first: Promise<TeamReading>;
  /** Where the Performance view stands. Null: everyone. */
  at: Spot | null;
  book: Promise<BookReading> | null;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <Provider first={first}>
        <LiveWork at={at} first={book}>
          {(view) => (view === 'work' ? <Performance /> : <Everyone />)}
        </LiveWork>
      </Provider>
    </MotionConfig>
  );
}

function Everyone() {
  return <People onPerformance={useWork().enter} />;
}

function Provider({
  first,
  children,
}: {
  first: Promise<TeamReading>;
  children: ReactNode;
}) {
  const { locale: l, dir } = useShellCopy();
  const locale = l === 'ar' ? 'ar' : 'en';
  const t = wordsFor(locale);
  const m = moreFor(locale);
  const [model, setModel] = useState<TeamModel | null>(null);
  const [status, setStatus] = useState<Team['status']>('loading');
  const [note, setNote] = useState<Note | null>(null);
  const [arrived, setArrived] = useState<string | null>(null);
  const [points, setPoints] = useState<Record<string, PointsState>>({});
  /** The server's clock against this one: minutes on a link are counted on the server's. */
  const skew = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const noteId = useRef(0);
  /** Changes on the road. A reading that started before one of them ended is out of date, and is dropped. */
  const busy = useRef(0);
  const turn = useRef(0);

  const say = useCallback(
    (n: Omit<Note, 'id'>) => setNote({ ...n, id: ++noteId.current }),
    [],
  );
  const hush = useCallback(() => setNote(null), []);
  useEffect(() => {
    if (!note) return;
    const x = setTimeout(
      () => setNote((n) => (n?.id === note.id ? null : n)),
      note.bad ? 7000 : 5200,
    );
    return () => clearTimeout(x);
  }, [note]);

  const last = useRef<TeamModel | null>(null);
  const take = useCallback(
    (team: TeamModel) => {
      const before = last.current;
      last.current = team;
      skew.current = team.now - Date.now();
      setNow(team.now);
      setModel(team);
      setStatus('ready');
      const came = before?.people
        .filter((p) => p.invite)
        .map((p) => team.people.find((x) => x.id === p.id))
        .find((p) => p && !p.invite);
      if (!came) return;
      setArrived(came.id);
      setTimeout(() => setArrived(null), 1500);
      say({ text: put(m.joined, { name: came.name }) });
    },
    [m, say],
  );
  const read = useCallback(
    async (quiet: boolean, from?: Promise<TeamReading>) => {
      const mine = ++turn.current;
      const got = await inTime(from ?? readTeamAction()).catch(
        () => ({ status: 'failed' }) as TeamReading,
      );
      if (mine !== turn.current || busy.current) return;
      if (got.status === 'ok') take(got.team);
      else if (!quiet || got.status === 'denied') setStatus(got.status);
    },
    [take],
  );
  useEffect(() => {
    const old = shown.has(first);
    shown.add(first);
    void Promise.resolve()
      .then(() => read(false, first))
      .then(() => {
        if (old) void read(true);
      });
  }, [first, read]);
  /* Minutes left on a link are read off a clock, so the clock has to move. */
  useEffect(() => {
    const x = setInterval(() => setNow(Date.now() + skew.current), 15_000);
    return () => clearInterval(x);
  }, []);
  /* Somebody opens their link, or another window changes something: the page notices when it is looked at, and once a minute while anybody is awaited. */
  const awaited = !!model?.people.some((p) => p.invite);
  useEffect(() => {
    if (status !== 'ready') return;
    let at = Date.now();
    const look = () => {
      if (document.hidden || busy.current || Date.now() - at < 20_000) return;
      at = Date.now();
      void read(true);
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    const x = awaited ? setInterval(look, 60_000) : 0;
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
      clearInterval(x);
    };
  }, [status, awaited, read]);

  const people = useMemo(() => model?.people ?? [], [model]);
  const spaces = useMemo<Space[]>(
    () =>
      (model?.workspaces ?? []).map((w) => ({ ...w, finish: finishOf(w.id) })),
    [model],
  );
  const wsOf = useCallback(
    (id: string) =>
      spaces.find((w) => w.id === id) ?? {
        id,
        name: '—',
        open: false,
        finish: finishOf(id),
      },
    [spaces],
  );
  const personOf = useCallback(
    (id: string) => people.find((p) => p.id === id),
    [people],
  );

  /* ---------------------------------------------------------- changes */
  const tell = useCallback(
    (why: Trouble, more: { name?: string; ws?: string } = {}) => {
      const text = {
        denied: t.denied,
        failed: t.failed,
        invalid: t.failed,
        stale: m.stale,
        email_taken: t.takenEmail,
        no_seat: more.ws ? put(m.noSeat, { ws: more.ws }) : m.noSeats,
        last_owner: t.onlyOwnerHelp,
        gone: m.alreadyGone,
        too_soon: m.tooSoon,
        too_many: m.tooMany,
        not_sent: put(t.sendFailed, { name: more.name ?? '' }),
        half_made: put(m.halfMade, { name: more.name ?? '' }),
        closed: m.closedNow,
        ws_closed: m.wsClosed,
        already_paid: m.alreadyPaid,
        currency: m.otherCurrency,
      }[why];
      say({ text, bad: true });
    },
    [t, m, say],
  );
  /** One change: on the road, then the team as it is afterwards. Null means nobody can say, and the page has looked again. */
  const change = useCallback(
    async <A extends TeamAnswer>(work: Promise<A>): Promise<A | null> => {
      busy.current++;
      turn.current++;
      let got: A | null = null;
      try {
        got = await inTime(work);
        if (got.team) take(got.team);
      } catch {
        say({ text: m.unsure, bad: true });
      }
      busy.current--;
      if (!got) void read(true);
      return got;
    },
    [take, say, m, read],
  );
  /** The same press sent twice is one change: its key stays until it is answered with yes. */
  const keys = useRef(new Map<string, string>());
  const keyFor = useCallback((...what: unknown[]) => {
    const id = JSON.stringify(what);
    const key = keys.current.get(id) ?? crypto.randomUUID();
    keys.current.set(id, key);
    return { key, spent: () => keys.current.delete(id) };
  }, []);

  /* ----------------------------------------------------------- points */
  const loading = useRef(new Set<string>());
  const have = useRef(points);
  useEffect(() => {
    have.current = points;
  }, [points]);
  const load = useCallback((id: string, again?: boolean) => {
    const now = have.current[id];
    if (loading.current.has(id) || (now && now !== 'failed' && !again)) return;
    loading.current.add(id);
    if (now === 'failed') setPoints((x) => ({ ...x, [id]: null }));
    void inTime(readPointsAction(id))
      .catch(() => null)
      .then((r) => {
        loading.current.delete(id);
        setPoints((x) => ({
          ...x,
          [id]: r?.ok ? r.points : (x[id] ?? 'failed'),
        }));
      });
  }, []);
  const change2 = useCallback(
    async (id: string, work: Promise<PointsAnswer>, more?: { ws?: string }) => {
      try {
        const got = await inTime(work);
        if (got.points) setPoints((x) => ({ ...x, [id]: got.points! }));
        if (!got.ok) tell(got.why, more);
        return got.ok;
      } catch {
        say({ text: m.unsure, bad: true });
        load(id, true);
        return false;
      }
    },
    [tell, say, m, load],
  );

  /* ------------------------------------------------------------ looks */
  const pending = useRef(new Map<string, { look: Look; timer: number }>());
  const keep = useCallback(
    (id: string) => {
      const x = pending.current.get(id);
      if (!x) return;
      window.clearTimeout(x.timer);
      pending.current.delete(id);
      void inTime(saveLooksAction({ [id]: x.look }, false))
        .catch(() => false)
        .then((ok) => {
          if (!ok) say({ text: m.lookFailed, bad: true });
        });
    },
    [say, m],
  );
  /* A look that was pressed a moment ago is still kept when the page is left. */
  useEffect(() => {
    const all = pending.current;
    const flush = () => [...all.keys()].forEach(keep);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [keep]);

  const value: Team = {
    t,
    locale,
    rtl: dir === 'rtl',
    now,
    me: model?.me ?? '',
    status,
    people,
    workspaces: spaces,
    gone: model?.gone ?? [],
    wsOf,
    personOf,
    arrived,
    note,
    say,
    hush,
    retry: () => {
      setStatus('loading');
      void read(false);
    },
    total: model?.total ?? 0,
    waitFor: (id) => {
      const sent = personOf(id)?.invite?.sentAt ?? 0;
      return Math.max(
        0,
        Math.ceil(PAUSE_SECONDS - (Date.now() + skew.current - sent) / 1000),
      );
    },
    send: async (ids) => {
      const name = personOf(ids[0]!)?.name ?? '';
      const r = await change(sendLinksAction(ids));
      if (!r) return false;
      if (!r.ok) {
        tell(r.why, { name });
        return false;
      }
      say({ text: put(t.sentTo, { name }) });
      return true;
    },
    grant: async (id, ws) => {
      const p = personOf(id)!;
      const { key, spent } = keyFor('grant', id, ws, p.left.length);
      const r = await change(grantAction(id, ws, key));
      if (!r) return false;
      spent();
      if (!r.ok) {
        tell(r.why, { ws: wsOf(ws).name });
        return false;
      }
      say({ text: put(t.granted, { name: p.name, ws: wsOf(ws).name }) });
      return true;
    },
    revoke: async (id, ws) => {
      const name = personOf(id)?.name ?? '';
      const r = await change(revokeAction(id, ws));
      if (!r) return false;
      if (!r.ok) {
        tell(r.why);
        return false;
      }
      say({ text: put(t.revoked, { name, ws: wsOf(ws).name }) });
      return true;
    },
    rename: async (id, name) => {
      const version = personOf(id)?.version ?? 0;
      const { key, spent } = keyFor('name', id, name, version);
      const r = await change(renameAction(id, name, version, key));
      if (!r) return false;
      spent();
      if (!r.ok) {
        tell(r.why);
        return false;
      }
      say({ text: t.renamed });
      return true;
    },
    create: async (d, look) => {
      const pay =
        d.role === 'owner' ? null : Math.round(Number(d.amount) * 100);
      const asked = {
        name: cleanName(d.name),
        email: d.email.trim().toLowerCase(),
        role: d.role!,
        places: d.places,
        market: d.market,
        currency: d.currency,
        pay,
      };
      const { key, spent } = keyFor('new', d.key, asked);
      const r = await change(createPersonAction({ ...asked, key, look }));
      if (!r) return null;
      const made = r.id ? r.team?.people.find((p) => p.id === r.id) : undefined;
      if (made) spent();
      if (!r.ok) tell(r.why, { name: asked.name });
      else say({ text: put(t.created, { name: asked.name }) });
      return made ?? null;
    },
    remove: async (id, all) => {
      const name = personOf(id)?.name ?? '';
      const had = personOf(id)?.places.some((x) => x.clients) ?? false;
      const r = await change(removeAction(id, all));
      if (!r) return false;
      if (!r.ok) {
        tell(r.why);
        return false;
      }
      const to = r.to ?? {};
      const n = Object.values(to).reduce((a, b) => a + b, 0);
      say({
        text: all
          ? put(t.closed, { name })
          : n
            ? put(t.removedMoved, {
                name,
                n: count(locale, n, 'client'),
                m: count(locale, Object.keys(to).length, 'coach'),
              })
            : had && !r.done
              ? put(m.removedSoon, { name })
              : put(t.removed, { name }),
      });
      return to;
    },
    saveLook: (id, look) => {
      const x = pending.current.get(id);
      if (x) window.clearTimeout(x.timer);
      pending.current.set(id, {
        look,
        timer: window.setTimeout(() => keep(id), 700),
      });
    },
    keepLooks: (looks) => {
      void saveLooksAction(looks, true).catch(() => false);
    },
    points: {
      of: (id) => points[id] ?? null,
      load,
      hand: async (p, x) => {
        const { key, spent } = keyFor(
          'points',
          p.id,
          x,
          // A second press for the same points and the same words is a new decision once the first one stands.
          eventsOf(points[p.id]).length,
        );
        const ok = await change2(
          p.id,
          x.ends?.dispute
            ? settleCheckinAction({
                person: p.id,
                ws: x.ws,
                dispute: x.ends.dispute.id,
                how: 'additionalPenalty',
                more: Math.abs(x.c),
                why: x.why,
                key,
              })
            : handPointsAction({ person: p.id, ...x, key }),
        );
        if (!ok) return false;
        spent();
        say({
          text: put(x.c > 0 ? m.savedAdd : m.savedTake, {
            n: pts(Math.abs(x.c), locale),
            name: p.name,
          }),
        });
        return true;
      },
      results: async (p, x) => {
        const seen = eventsOf(points[p.id]);
        const parts = (['transformation', 'feedback'] as const).flatMap(
          (of) => {
            const was = seen.find(
              (e) =>
                e.kind === 'results' &&
                e.ws === x.ws &&
                e.month === x.month &&
                e.results?.of === of,
            )?.results;
            const good = of === 'transformation' ? x.changes : x.good;
            const bad = of === 'transformation' ? 0 : x.bad;
            return (was?.good ?? 0) === good && (was?.bad ?? 0) === bad
              ? []
              : [{ of, good, bad, revision: was?.revision ?? 0 }];
          },
        );
        if (!parts.length) return true;
        const { key, spent } = keyFor('results', p.id, x.ws, x.month, parts);
        const ok = await change2(
          p.id,
          saveResultsAction({
            person: p.id,
            ws: x.ws,
            month: x.month,
            parts,
            key,
          }),
        );
        if (!ok) return false;
        spent();
        say({ text: put(m.savedResults, { m: monthName(x.month, locale) }) });
        return true;
      },
      review: async (p, e, why) => {
        const { key, spent } = keyFor('review', e.id, why);
        const ok = await change2(
          p.id,
          reviewCheckinAction({
            person: p.id,
            ws: e.ws,
            assignment: e.assignment ?? '',
            why,
            key,
          }),
        );
        if (!ok) return false;
        spent();
        say({ text: m.reviewOn });
        return true;
      },
      settle: async (p, e, how) => {
        const { key, spent } = keyFor('settle', e.id, how);
        const ok = await change2(
          p.id,
          settleCheckinAction({
            person: p.id,
            ws: e.ws,
            dispute: e.dispute?.id ?? '',
            how,
            more: null,
            why: null,
            key,
          }),
        );
        if (!ok) return false;
        spent();
        say({
          text:
            how === 'valid'
              ? put(m.gaveBack, { n: pts(-e.c, locale), name: p.name })
              : m.leftIt,
        });
        return true;
      },
      move: async (p, e, to, why) => {
        const { key, spent } = keyFor('move', e.id, to.id, why);
        const ok = await change2(
          p.id,
          movePointAction({
            person: p.id,
            ws: e.ws,
            source: e.source === 'earned' ? 'earned' : 'adjustment',
            entry: e.id,
            to: to.id,
            why,
            key,
          }),
        );
        if (!ok) return false;
        spent();
        /* The other person's points changed as well, so they are read again when somebody looks. */
        setPoints((all) => {
          const rest = { ...all };
          delete rest[to.id];
          return rest;
        });
        say({ text: put(m.moved, { name: to.name }) });
        return true;
      },
      value: async (p, x) => {
        const mine = points[p.id];
        const revision =
          (mine && mine !== 'failed'
            ? mine.values.find((v) => v.month === x.month)?.revision
            : 0) ?? 0;
        const { key, spent } = keyFor('value', p.id, x, revision);
        const ok = await change2(
          p.id,
          setPointValueAction({ person: p.id, ...x, revision, key }),
        );
        if (!ok) return false;
        spent();
        const sum = moneyText(x.minor, x.currency, locale);
        say({
          text: x.minor
            ? put(m.valueSaved, {
                name: p.name,
                amount: `\u2068${sum.n} ${sum.currency}\u2069`,
              })
            : put(m.valueOff, { name: p.name }),
        });
        return true;
      },
    },
  };
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}
