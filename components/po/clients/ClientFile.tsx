'use client';

/** One client, wherever the records come from. Everything it changes is asked of the port, and the page shows it only after it was read again. */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';
import { useShellCopy } from '../../shell/wo/hooks';
import type { Said } from './answers';
import { FileProvider, LangProvider, sayIn, type File } from './kit';
import type { Client } from './model';
import type { Done, Port } from './port';
import type { Proof } from './proof';
import { Record as ClientRecord, TABS } from './Record';
import type { Tab } from './steps';

const OLD = 5 * 60_000;

/** One client that is open: what was read last, what can be done, and what the page shows once it was done. Where it is read from is the port's. */
export function ClientFile({
  make,
  first,
  said,
  place,
  list,
}: {
  /** Everything this reader may do. `now` is the file as the page shows it. Must stay the same function while one client is open. */
  make: (now: () => Client) => Port;
  first: Client;
  said: Record<string, Said>;
  place: PlaceInList | null;
  list: string;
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
    if (first.now > c.now || first.id !== c.id) setC(first);
  }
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
  const reading = useRef(0),
    open = useRef<(() => Promise<Done>) | null>(null);
  const again = useCallback(async () => {
    const mine = ++reading.current,
      fresh = await port.read().catch(() => null);
    if (fresh && mine === reading.current) setC(fresh);
    return fresh;
  }, [port]);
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
      doubt,
    }),
    [act, again, answers, ask, c, doubt, draft, drafts, port, told, unread],
  );
  return (
    <LangProvider value={locale}>
      <FileProvider value={file}>
        <ClientRecord c={c} tab={tab} list={list} place={place} />
      </FileProvider>
    </LangProvider>
  );
}
