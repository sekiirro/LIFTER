'use client';

/** What the page knows and what it is in the middle of: the list and its question, one person's review, and nothing twice. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Answer } from '../../../app/(app)/po-registration-approvals';
import {
  usualSort,
  type Detail,
  type Item,
  type List,
  type Query,
  type Reading,
  type Receipt,
  type Sum,
  type Tab,
} from '../../../lib/platform-owner/registration-approvals';
import { cairoIso } from '../../approvals/inbox/format';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Approval = {
  id: string;
  key: string;
  minor: string;
  currency: string;
  day: string;
  confirmed: true;
  /** They were rejected before, and this takes that back. */
  again: boolean;
};
/** What this reader can do about something that stands in the way. Whoever can't is told who can. */
export type Ways = {
  /** Start a suspended workspace again. */
  resume: boolean;
  /** Make room for more clients. */
  seats: boolean;
  /** Correct a payment that is on record. */
  correct: boolean;
};
/** Everything the page asks of the server. `null` always means "could not be read", never "nothing there". */
export type ApprovalsPort = {
  readonly ways: Ways;
  list(query: Query): Promise<Reading | null>;
  detail(id: string): Promise<Detail | null>;
  approve(a: Approval): Promise<Answer<Receipt>>;
  reject(id: string, key: string): Promise<Answer<{ id: string }>>;
};

/** A decision on its way. It belongs to the person, not to the card or page it was sent from. */
export type Flight = {
  what: 'approve' | 'reject';
  name: string;
  /** What they were when it was sent. */
  from: Tab;
  day: string | null;
  slot: string;
  answer: Promise<Answer<Receipt | { id: string }>>;
  /** No answer came. It may still have been recorded, so nothing about it can change until it is known. */
  unheard: boolean;
  /** How many places are waiting to hear it, and whether one has. */
  ears: number;
  heard: boolean;
};

/** Every list comes with the story of everyone on it, so opening a person shows everything at once. */
export class Stories {
  private known = new Map<string, { story: Detail; at: number }>();
  private asked = new Map<string, Promise<Detail | null>>();
  /** Which request already went out for a decision. It outlives the card, so coming back sends the same one. */
  readonly sent = new Map<string, string>();
  readonly flights = new Map<string, Flight>();
  constructor(private port: ApprovalsPort) {}
  learn(stories: readonly Detail[]) {
    const at = Date.now();
    for (const story of stories) this.known.set(story.id, { story, at });
  }
  get(id: string) {
    return this.known.get(id)?.story ?? null;
  }
  isOld(id: string) {
    return Date.now() - (this.known.get(id)?.at ?? 0) > 30_000;
  }
  forget(id: string) {
    this.known.delete(id);
    this.asked.delete(id);
  }
  read(id: string): Promise<Detail | null> {
    const was = this.asked.get(id);
    if (was) return was;
    const now = this.port.detail(id).then((d) => {
      if (this.asked.get(id) === now) {
        this.asked.delete(id);
        if (d) this.learn([d]);
      }
      return d;
    });
    this.asked.set(id, now);
    return now;
  }
}

type Approvals = {
  ws: string;
  port: ApprovalsPort;
  stories: Stories;
  /** What the address asked for, and the first answer to it, already on its way. */
  query: Query;
  first: Promise<Reading | null> | null;
  /** That answer was shown before. It is there at once, and a new one follows. */
  old: boolean;
  /** That same answer, ready to be drawn in the first frame. */
  shown?: Reading | null;
  /** The shell counts what waits too. It hears about a decision as soon as it is made. */
  tell: () => void;
};
export const ApprovalsContext = createContext<Approvals | null>(null);
export function useApprovals(): Approvals {
  const approvals = useContext(ApprovalsContext);
  if (!approvals) throw new Error('Registration approvals outside its page');
  return approvals;
}

/* -------------------------------------------------------------- queue */

export type Outcome =
  | { kind: 'approved'; receipt: Receipt }
  | { kind: 'rejected' }
  /** Someone else decided first. */
  | { kind: 'taken'; detail: Detail | null };
export type Row = { item: Item; outcome: Outcome | null };

const ADDRESS = {
  tab: (q: Query) => (q.tab === 'pending' ? '' : q.tab),
  q: (q: Query) => q.q,
  package: (q: Query) => q.pkg,
  currency: (q: Query) => q.currency,
  sort: (q: Query) => (q.sort === usualSort(q.tab) ? '' : q.sort),
  page: (q: Query) => (q.page > 1 ? String(q.page) : ''),
};
/** The address remembers where you were, without a new step in the browser's history. */
export function putAddress(values: Record<string, string>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(values))
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  if (url.href !== window.location.href)
    window.history.replaceState(window.history.state, '', url);
}

/** The list, its question, and the one person who was just decided: they stay where they were until you move on. */
export function useQueue(
  /** What stands in for a name that was deleted with its account. */
  nameless: string,
) {
  const {
    port,
    stories,
    query: asked,
    first,
    old,
    tell,
    shown: before,
  } = useApprovals();
  const [query, setQuery] = useState<Query>(asked);
  const [data, setData] = useState<{ list: List; for: Query } | null>(() =>
    before ? { list: before.list, for: asked } : null,
  );
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(true);
  const [kept, setKept] = useState<(Row & { at: number }) | null>(null);
  /** Decided here, but the list on screen may be older than that. */
  const [gone, setGone] = useState<readonly string[]>([]);
  const [tally, setTally] = useState<{ n: number; sums: Sum[] }>({
    n: 0,
    sums: [],
  });
  const [turn, setTurn] = useState(0);
  const latest = useRef(0);
  const has = useRef(!!before);
  const start = useRef<Promise<Reading | null> | null>(first);
  /** A question that came with its answer. */
  const answered = useRef<Query | null>(null);

  useEffect(() => {
    if (answered.current === query) return;
    const mine = ++latest.current;
    const streamed = start.current;
    start.current = null;
    setBusy(true);
    const read = async () => {
      let got: Reading | null = null;
      try {
        /* Awaited, not chained: a promise streamed by React has no working `catch`. */
        got = await (streamed ?? port.list(query));
      } catch {
        // Unanswered. The last good answer stays.
      }
      /* An older answer never replaces a newer question's. */
      if (mine !== latest.current) return;
      setBusy(false);
      if (!got) {
        if (has.current) setStale(true);
        else setFailed(true);
        return;
      }
      has.current = true;
      setFailed(false);
      setStale(false);
      stories.learn(got.stories);
      const { list } = got;
      /* A link to one person is answered with the list they are in, and a page past the end with the last one. */
      const real =
        list.tab === query.tab
          ? list.page === query.page
            ? query
            : { ...query, page: list.page }
          : {
              tab: list.tab,
              q: '',
              pkg: '',
              currency: '',
              sort: usualSort(list.tab),
              page: list.page,
            };
      if (real !== query) {
        answered.current = real;
        setQuery(real);
      }
      setData({ list, for: real });
      setGone([]);
      if (streamed && old) {
        answered.current = null;
        setTurn((n) => n + 1);
      }
    };
    void read();
  }, [port, stories, query, turn, old]);
  const refresh = useCallback(() => {
    answered.current = null;
    setTurn((n) => n + 1);
  }, []);

  useEffect(() => {
    putAddress(
      Object.fromEntries(
        Object.entries(ADDRESS).map(([k, read]) => [k, read(query)]),
      ),
    );
  }, [query]);

  const release = useCallback(() => setKept(null), []);
  const ask = useCallback((next: Partial<Query>) => {
    setKept(null);
    setQuery((q) => {
      const to = { ...q, page: 1, ...next };
      if (next.tab && next.tab !== q.tab) {
        to.sort = usualSort(next.tab);
        to.pkg = '';
        to.currency = '';
      }
      /* Amounts in different currencies have no order. */
      if (!to.currency && to.sort.startsWith('payment'))
        to.sort = usualSort(to.tab);
      return (Object.keys(to) as (keyof Query)[]).every((k) => to[k] === q[k])
        ? q
        : to;
    });
  }, []);

  const shown = data?.for.tab === query.tab ? data.list : null;
  const rows = useMemo<Row[]>(() => {
    if (!shown) return [];
    const list: Row[] = shown.items
      .filter((i) => i.id === kept?.item.id || !gone.includes(i.id))
      .map((item) => ({
        item: item.name ? item : { ...item, name: nameless },
        outcome: null,
      }));
    if (kept) {
      const at = list.findIndex((r) => r.item.id === kept.item.id);
      const row = { item: kept.item, outcome: kept.outcome };
      if (at >= 0) list[at] = row;
      else list.splice(Math.min(kept.at, list.length), 0, row);
    }
    return list;
  }, [shown, kept, gone, nameless]);

  const settle = useCallback(
    (item: Item, outcome: Outcome) => {
      const at = rows.findIndex((r) => r.item.id === item.id);
      setKept({ item, outcome, at: Math.max(0, at) });
      setGone((g) => [...g, item.id]);
      if (outcome.kind === 'approved')
        setTally((t) => {
          const { currency, minor } = outcome.receipt;
          const was = t.sums.find((s) => s.currency === currency);
          return {
            n: t.n + 1,
            sums: was
              ? t.sums.map((s) =>
                  s === was
                    ? {
                        currency,
                        minor: String(BigInt(s.minor) + BigInt(minor)),
                      }
                    : s,
                )
              : [...t.sums, { currency, minor }],
          };
        });
      refresh();
      tell();
    },
    [rows, refresh, tell],
  );

  return {
    query,
    ask,
    list: shown,
    rows,
    /** Nothing to show yet for this tab. */
    first: !shown && !failed,
    failed: failed && !shown,
    stale,
    busy,
    refresh: () => {
      if (!shown) setFailed(false);
      refresh();
    },
    settle,
    release,
    kept,
    tally,
    filtered: !!(query.q || query.pkg || query.currency),
  };
}
export type Queue = ReturnType<typeof useQueue>;

/* ------------------------------------------------------------- review */

export type Trouble =
  | 'unavailable'
  | 'rejectUnavailable'
  | 'missing_intake'
  | 'invalid_translation'
  | 'not_permitted'
  | 'key_conflict'
  | 'invalid_input'
  | 'switched'
  | 'suspended'
  | 'leaving';
const KNOWN: Record<string, Trouble> = {
  missing_intake: 'missing_intake',
  invalid_translation: 'invalid_translation',
  not_permitted: 'not_permitted',
  key_conflict: 'key_conflict',
  invalid_input: 'invalid_input',
  switched: 'switched',
  workspace_suspended: 'suspended',
};
const same = (a: Detail | null, b: Detail | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * One person's review. Mount it with a key per person: the day, the confirmation and the request belong to that person
 * and are gone with them, so nothing can ever be carried over to the next.
 */
export function useReview(
  item: Item,
  settle: Queue['settle'],
  /** The day already chosen for this same person, before looking at someone else. */
  draft: string | null = null,
  onDraft?: (id: string, day: string | null) => void,
  /** How long the answer stays in sight before the person folds away. */
  linger = 0,
) {
  const { port, stories } = useApprovals();
  const [detail, setDetail] = useState<Detail | null>(() =>
    stories.get(item.id),
  );
  const [lost, setLost] = useState(false);
  const [turn, setTurn] = useState(0);
  /** The amount on the screen, and the only one that is ever sent. It changes when somebody asks to see it again. */
  const [due, setDue] = useState({
    minor: item.minor,
    currency: item.currency,
  });
  /** What it was before that, if it is another one now. */
  const [was, setWas] = useState<{ minor: string; currency: string } | null>(
    null,
  );
  const renew = useRef(false);
  const price = (d: Detail) => {
    const now = { minor: d.parts[0]!.minor, currency: d.currency };
    if (now.minor === due.minor && now.currency === due.currency) return false;
    setWas(due);
    setDue(now);
    return true;
  };
  const [day, put] = useState<string | null>(() => {
    const f = stories.flights.get(item.id);
    return f?.from === item.tab && f.day ? f.day : draft;
  });
  const pick = useCallback(
    (iso: string | null) => {
      put(iso);
      onDraft?.(item.id, iso);
    },
    [item.id, onDraft],
  );
  /* Sent from here or from another page, and not answered yet. */
  const [aloft] = useState(() => {
    const f = stories.flights.get(item.id);
    return f && f.from === item.tab ? f : null;
  });
  const [won, setWon] = useState(false);
  const [asking, setAsking] = useState(aloft?.what === 'reject');
  const [open, setOpen] = useState(item.tab === 'pending' || !!aloft);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(
    aloft && !aloft.unheard ? aloft.what : null,
  );
  const [trouble, setTrouble] = useState<Trouble | null>(
    aloft?.unheard
      ? aloft.what === 'approve'
        ? 'unavailable'
        : 'rejectUnavailable'
      : null,
  );
  /** The same request is out again, to hear what became of it. */
  const [checking, setChecking] = useState(false);
  const live = useRef(true);
  const sending = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    const known = stories.get(item.id);
    if (known && !stories.isOld(item.id)) return;
    let on = true;
    void stories.read(item.id).then((d) => {
      if (!on || sending.current) return;
      /* What was known stays if it can't be read again, and nothing is drawn twice when nothing changed. */
      if (d) setDetail((was) => (same(was, d) ? was : d));
      if (d && renew.current) {
        renew.current = false;
        price(d);
      }
      setLost(!d && !known);
    });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `due` only changes in here
  }, [stories, item.id, turn]);

  /* After an answer that never came, the same request must go again before anything about it may change. */
  const locked =
    !!busy || trouble === 'unavailable' || trouble === 'rejectUnavailable';
  const setDay = useCallback(
    (iso: string | null) => {
      if (locked || (iso && iso > cairoIso(new Date()))) return;
      pick(iso);
      setTrouble(null);
      setAsking(false);
    },
    [locked, pick],
  );
  /** Refused because things are no longer as they were here. Look again, and say what is true now. */
  const taken = useCallback(async () => {
    stories.forget(item.id);
    const now = await stories.read(item.id);
    if (!now || now.tab !== item.tab)
      return settle(item, { kind: 'taken', detail: now });
    if (!live.current) return;
    setBusy(null);
    setChecking(false);
    setDetail(now);
    setTrouble(now.leaving ? 'leaving' : 'invalid_input');
  }, [stories, item, settle]);

  /** One key for one person and one decision. Trying again sends the same key, so it can only be recorded once. */
  const keyFor = useCallback(
    (what: string) => {
      const slot = `${item.id}:${what}`;
      const key = stories.sent.get(slot) ?? crypto.randomUUID();
      stories.sent.set(slot, key);
      return key;
    },
    [stories, item.id],
  );
  /** A definite refusal recorded nothing, so the next try is a new request. */
  const free = useCallback(
    (what: string) => stories.sent.delete(`${item.id}:${what}`),
    [stories, item.id],
  );

  /** Waits for the answer, wherever it was asked for, and only one place acts on it. */
  const hear = useCallback(
    async (f: Flight) => {
      f.ears++;
      const answer = await f.answer;
      f.ears--;
      /* This card is gone and another one is waiting for the same answer: it is theirs. */
      if (f.heard || (!live.current && f.ears > 0)) return;
      f.heard = true;
      sending.current = false;
      if (answer.status === 'ok') {
        stories.forget(item.id);
        if (live.current && linger) {
          setWon(true);
          await pause(linger);
        }
        settle(
          item,
          f.what === 'approve'
            ? { kind: 'approved', receipt: answer.value as Receipt }
            : { kind: 'rejected' },
        );
        return;
      }
      if (answer.status === 'stale_state') return void taken();
      if (!live.current) return;
      setBusy(null);
      setChecking(false);
      setTrouble(
        KNOWN[answer.status] ??
          (f.what === 'approve' ? 'unavailable' : 'rejectUnavailable'),
      );
    },
    [stories, item, settle, taken, linger],
  );
  useEffect(() => {
    /* They were decided since: there is nothing left to send again. */
    const old = stories.flights.get(item.id);
    if (old && old.from !== item.tab) stories.flights.delete(item.id);
    if (aloft && !aloft.unheard) {
      sending.current = true;
      void hear(aloft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for what was on its way when this opened
  }, []);
  const send = useCallback(
    (
      what: Flight['what'],
      slot: string,
      day: string | null,
      ask: (key: string) => Promise<Answer<Receipt | { id: string }>>,
    ) => {
      sending.current = true;
      setChecking(!!stories.flights.get(item.id)?.unheard);
      setBusy(what);
      setTrouble(null);
      const f: Flight = {
        what,
        slot,
        day,
        name: item.name,
        from: item.tab,
        unheard: false,
        ears: 0,
        heard: false,
        answer: ask(keyFor(slot))
          .catch(() => ({ status: 'unavailable' as const }))
          .then((answer) => {
            /* Kept even if nobody is on the page any more: the next one to open it must send the same request. */
            if (answer.status === 'unavailable') f.unheard = true;
            else {
              stories.flights.delete(item.id);
              if (answer.status !== 'ok' && answer.status !== 'stale_state')
                free(slot);
            }
            return answer;
          }),
      };
      stories.flights.set(item.id, f);
      return hear(f);
    },
    [stories, item, keyFor, free, hear],
  );

  const approve = useCallback(async () => {
    if (!detail || !day || sending.current) return;
    await send('approve', `${item.tab}:${day}:${due.minor}`, day, (key) =>
      port.approve({
        id: item.id,
        key,
        /* The amount on the screen. If it is not the one that is due, this is refused. */
        minor: due.minor,
        currency: due.currency,
        day,
        confirmed: true,
        again: item.tab === 'rejected',
      }),
    );
  }, [detail, day, due, port, item, send]);

  const reject = useCallback(async () => {
    if (sending.current) return;
    await send('reject', 'reject', null, (key) => port.reject(item.id, key));
  }, [port, item, send]);

  const unsure =
    trouble === 'unavailable' || (checking && busy === 'approve')
      ? 'approve'
      : trouble === 'rejectUnavailable' || (checking && busy === 'reject')
        ? 'reject'
        : null;
  return {
    detail,
    lost,
    due,
    was,
    /** They were read again elsewhere on the page. Another amount is said, and the day is asked for again. */
    take: (d: Detail) => {
      if (sending.current || locked || !price(d)) return;
      setDetail(d);
      pick(null);
    },
    /** What was sent and never answered. It stays so until an answer comes, however often it is asked for. */
    unsure,
    checking,
    check: unsure === 'reject' ? reject : approve,
    reload: () => {
      setLost(false);
      setTrouble(null);
      pick(null);
      renew.current = true;
      stories.forget(item.id);
      setTurn((n) => n + 1);
    },
    day,
    setDay,
    /** Answered. Nothing can change it any more. */
    won,
    /** Asking whether to reject. */
    asking,
    setAsking: (on: boolean) => {
      if (!locked) {
        setAsking(on);
        setTrouble(null);
      }
    },
    /** Being decided now: a pending person, or a rejected one being reconsidered. */
    open,
    reconsider: () => setOpen(true),
    busy,
    locked,
    trouble,
    startOver: () => {
      stories.flights.delete(item.id);
      for (const k of stories.sent.keys())
        if (k.startsWith(`${item.id}:`)) stories.sent.delete(k);
      setTrouble(null);
      pick(null);
    },
    approve,
    reject,
  };
}
export type Review = ReturnType<typeof useReview>;
