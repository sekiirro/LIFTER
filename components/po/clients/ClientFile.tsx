'use client';

/** One client, wherever the records come from. Everything it changes is asked of the port, and the page shows it only after it was read again. */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaceInList } from '../../../lib/platform-owner/clients.server';
import { useShellCopy } from '../../shell/wo/hooks';
import type { Said } from './answers';
import { FileProvider, LangProvider, type File } from './kit';
import type { Client } from './model';
import type { Done, Port } from './port';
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
  const port = useMemo<Port>(() => make(() => now.current), [make]);

  const reading = useRef(0);
  const again = useCallback(async () => {
    const mine = ++reading.current,
      fresh = await port.read().catch(() => null);
    if (fresh && mine === reading.current) setC(fresh);
    return !!fresh;
  }, [port]);
  const act = useCallback(
    async (what: () => Promise<Done>): Promise<Done> => {
      const done = await what().catch((): Done => ({
        ok: false,
        why: 'unsure',
      }));
      /* It happened, or somebody else was faster, or nobody knows: either way the page has to show how it is. */
      if (
        done.ok ||
        ['changed', 'taken', 'unsure', 'closed'].includes(done.why)
      ) {
        sessionStorage.setItem('clients:stale', '1');
        await again();
      }
      return done;
    },
    [again],
  );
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
    () => ({ c, port, act, answers, unread, ask, drafts, draft }),
    [act, answers, ask, c, draft, drafts, port, unread],
  );
  return (
    <LangProvider value={locale}>
      <FileProvider value={file}>
        <ClientRecord c={c} tab={tab} list={list} place={place} />
      </FileProvider>
    </LangProvider>
  );
}
