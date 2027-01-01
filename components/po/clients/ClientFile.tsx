'use client';

/** One client, wherever the records come from. Everything it changes is asked of the port, and the page shows it only after it was read again. */
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import type { Said } from './answers';
import {
  FileProvider,
  LangProvider,
  sayIn,
  type File,
  type Older as Past,
} from './kit';
import { joined, withReadings, withTerms, type Client } from './model';
import type { Place, Done, Port } from './port';
import type { Proof } from './proof';
import { useKeyboard } from './reach';
import { Record as ClientRecord, TABS, type From } from './Record';
import type { Tab } from './steps';

const OLD = 5 * 60_000;

/** A client whose file was read on the server, and how they were reached. */
export type Opened = {
  first: Client;
  said: Record<string, Said>;
  place: Place | null;
  list: string;
  from?: From;
};
/** One client that is open: what was read last, what can be done, and what the page shows once it was done. Where it is read from is the port's. */
export function ClientFile({
  make,
  first,
  said,
  place,
  list,
  from: origin = null,
  contact,
  news = null,
  children,
}: Opened & {
  /** What happened on the way here, said where the page says what a press came to. */
  news?: string | null;
  /** Ways to reach this client, beside their name. */
  contact?: ReactNode;
  /** Everything this reader may do. `now` is the file as the page shows it. Must stay the same function while one client is open. */
  make: (now: () => Client) => Port;
  /** A window of its own over the file. */
  children?: ReactNode;
}) {
  const { locale } = useShellCopy(),
    q = useSearchParams(),
    raw = q.get('tab');
  const tab = (
    raw === 'forms' ? 'checkins' : TABS.includes(raw as Tab) ? raw : 'overview'
  ) as Tab;
  /* What the server sent last, or what was read here since. */
  const [from, setFrom] = useState(first),
    [c, setC] = useState(first),
    [answers, setAnswers] = useState(said),
    [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  if (from !== first) {
    setFrom(first);
    if (first.now > c.now || first.id !== c.id) setC(joined(first, c));
  }
  useKeyboard();
  const now = useRef(c);
  useEffect(() => {
    now.current = c;
  });
  // eslint-disable-next-line react-hooks/refs -- read when something is pressed, never while drawing
  const port = useMemo<Port>(() => make(() => now.current), [make]);

  const [told, setTold] = useState<string | null>(null),
    [doubt, setDoubt] = useState<(() => Promise<Done>) | null>(null),
    { t } = sayIn(locale),
    LATE = t(
      'It was recorded. Only the answer got lost on the way.',
      'اتسجّل. الرد بس هو اللي ضاع في السكة.',
    ),
    FIRST = t(
      'Somebody changed this first. You see it as it is now.',
      'حد غيّر ده قبلك. اللي قدامك هو الوضع دلوقتي.',
    );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows it
    if (news) setTold(news);
  }, [news]);
  const reading = useRef(0),
    open = useRef<(() => Promise<Done>) | null>(null);
  const again = useCallback(async () => {
    const mine = ++reading.current,
      fresh = await port.read().catch(() => null);
    if (fresh && mine === reading.current) setC((was) => joined(fresh, was));
    return fresh;
  }, [port]);
  /* What is older than the file brings, read when somebody looks for it. One question at a time, and never asked again by itself. */
  const [past, setPast] = useState<Past>({ terms: '', readings: '' }),
    asking = useRef({ terms: false, readings: false });
  const olderTerms = useCallback(
    async (at?: string) => {
      const before = now.current.terms[0]?.id;
      if (!before || !now.current.past.terms || asking.current.terms)
        return null;
      asking.current.terms = true;
      setPast((p) => ({ ...p, terms: 'busy' }));
      const page = await port.olderTerms(before, at).catch(() => null);
      asking.current.terms = false;
      setPast((p) => ({ ...p, terms: page ? '' : 'failed' }));
      /* Read again meanwhile, and it begins with another subscription now: that piece would not fit. */
      if (page && now.current.terms[0]?.id === before)
        setC((was) =>
          was.terms[0]?.id === before ? withTerms(was, page) : was,
        );
      return page;
    },
    [port],
  );
  const olderReadings = useCallback(
    async (since: string | null) => {
      const have = now.current.past.readings;
      if (!have || (since && since >= have) || asking.current.readings) return;
      asking.current.readings = true;
      setPast((p) => ({ ...p, readings: 'busy' }));
      const page = await port.olderReadings(have, since).catch(() => null);
      asking.current.readings = false;
      setPast((p) => ({ ...p, readings: page ? '' : 'failed' }));
      if (page)
        setC((was) =>
          was.past.readings === have ? withReadings(was, page) : was,
        );
    },
    [port],
  );
  /* A link can name a subscription, a payment or a check-in from long ago. Then the file is read back to it, once. */
  const named = q.get('term') ?? q.get('pay') ?? q.get('checkin'),
    looked = useRef(new Set<string>());
  useEffect(() => {
    if (
      !named ||
      !c.past.terms ||
      looked.current.has(named) ||
      c.terms.some(
        (x) =>
          x.id === named ||
          x.payments?.some((p) => p.id === named) ||
          x.checkins.some((y) => y.id === named),
      )
    )
      return;
    looked.current.add(named);
    void olderTerms(named);
  }, [c, named, olderTerms]);
  const act = useCallback(
    async (what: () => Promise<Done>, did?: Proof): Promise<Done> => {
      /* An earlier press may still be on its way in. It is settled first; nothing new is written on top of it. */
      const before = open.current;
      if (before) {
        const settled = async (): Promise<Done> => {
          const known = await before();
          return known.ok
            ? { ok: false, why: 'changed' }
            : known.again
              ? { ...known, again: settled }
              : known;
        };
        return settled();
      }
      const was = now.current;
      setTold(null);
      sessionStorage.setItem(`clients:pressed:${was.id}`, `${was.now}`);
      const done = await what().catch((): Done => ({
        ok: false,
        why: 'unsure',
      }));
      if (!done.ok && done.why === 'unsure') {
        /* No answer. The file knows what happened, so it is asked, and the press is never repeated on a guess. */
        const look = async (): Promise<Done> => {
          sessionStorage.setItem('clients:stale', '1');
          const fresh = await again();
          /* Without a way to tell it stays unknown, but looking again would not help. */
          if (!did) return { ok: false, why: 'unsure' };
          if (!fresh) return { ok: false, why: 'unsure', again: look };
          return did(fresh, was)
            ? { ok: true, late: true }
            : { ok: false, why: 'lost' };
        };
        const settle = async (): Promise<Done> => {
          const known = await look();
          if (known.ok) setTold(LATE);
          const still = !known.ok && !!known.again;
          open.current = still ? settle : null;
          setDoubt(() => open.current);
          return still ? { ...known, again: settle } : known;
        };
        return settle();
      }
      if (!done.ok && (done.why === 'changed' || done.why === 'taken'))
        setTold(FIRST);
      if (done.ok || ['changed', 'taken', 'closed'].includes(done.why)) {
        sessionStorage.setItem('clients:stale', '1');
        await again();
      }
      return done;
    },
    [again, LATE, FIRST],
  );
  /* The browser's Back can bring the page as it was before something was pressed here. Then it is read again at once. Both times are the server's. */
  useEffect(() => {
    const pressed = Number(
      sessionStorage.getItem(`clients:pressed:${first.id}`),
    );
    if (pressed && first.now <= pressed) void again();
  }, [again, first.id, first.now]);
  const seen = useRef(0);
  /* Time goes on while the page is open: a review clock that stood still would lie. */
  useEffect(() => {
    const look = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - seen.current > OLD &&
        !document.querySelector('[role=dialog][data-state=open]')
      ) {
        seen.current = Date.now();
        void again();
      }
    };
    const x = window.setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(x);
      document.removeEventListener('visibilitychange', look);
    };
  }, [again]);
  useEffect(() => {
    seen.current = Date.now();
  }, [c]);

  const asked = useRef(new Set(Object.keys(said)));
  const ask = useCallback(
    (ids: string[]) => {
      const want = ids.filter((x) => !asked.current.has(x));
      if (!want.length) return;
      want.forEach((x) => asked.current.add(x));
      void port
        .answers(want)
        .catch(() => null)
        .then((got) => {
          const lost = want.filter((x) => !got?.[x]);
          lost.forEach((x) => asked.current.delete(x));
          setUnread((u) => {
            const next = new Set(u);
            want.forEach((x) => next.delete(x));
            lost.forEach((x) => next.add(x));
            return next;
          });
          if (got) setAnswers((a) => ({ ...a, ...got }));
        });
    },
    [port],
  );

  /* What was typed and not saved stays for this visit, for this person only. */
  const shelf = `clients:drafts:${first.me}`,
    [drafts, setDrafts] = useState<Record<string, string>>({});
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows it
      setDrafts(
        JSON.parse(sessionStorage.getItem(shelf) ?? '{}') as Record<
          string,
          string
        >,
      );
    } catch {
      /* Nothing kept. */
    }
  }, [shelf]);
  const draft = useCallback(
    (k: string, text: string) =>
      setDrafts((d) => {
        const next = { ...d, [k]: text };
        if (!text) delete next[k];
        sessionStorage.setItem(shelf, JSON.stringify(next));
        return next;
      }),
    [shelf],
  );
  const file = useMemo<File>(
    () => ({
      c,
      port,
      act,
      answers,
      unread,
      ask,
      drafts,
      draft,
      told,
      tell: setTold,
      look: again,
      past,
      olderTerms,
      olderReadings,
      doubt,
    }),
    [
      act,
      again,
      answers,
      ask,
      c,
      doubt,
      draft,
      drafts,
      olderReadings,
      olderTerms,
      past,
      port,
      told,
      unread,
    ],
  );
  return (
    <LangProvider value={locale}>
      <FileProvider value={file}>
        <ClientRecord
          c={c}
          tab={tab}
          list={list}
          from={origin}
          place={place}
          contact={contact}
        />
        {children}
      </FileProvider>
    </LangProvider>
  );
}
