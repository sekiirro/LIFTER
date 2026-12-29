'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here */

/** The real client file on an invented client, so the list can be left and come back to. Only the review of a check-in is kept. */
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useShellCopy } from '../../../shell/wo/hooks';
import type { PlaceInList } from '../../../../lib/client-directory/owner-list.server';
import { FileProvider, LangProvider, type File } from '../kit';
import type { Client } from '../model';
import type { Done, Port } from '../port';
import { Record as ClientRecord, TABS } from '../Record';
import type { Tab } from '../steps';
import { settle, wait } from './Sample';

export function SampleFile({
  first,
  place,
  list,
}: {
  first: Client;
  place: PlaceInList;
  list: string;
}) {
  const { locale } = useShellCopy(),
    raw = useSearchParams().get('tab');
  const [c, setC] = useState(first),
    [drafts, setDrafts] = useState<Record<string, string>>({});
  const tab = (TABS.includes(raw as Tab) ? raw : 'overview') as Tab;
  const file = useMemo<File>(() => {
    const no = async (): Promise<Done> => ({ ok: false, why: 'failed' }),
      port = new Proxy(
        {
          read: async () => c,
          answers: async () => ({}),
          searchNotes: async () => [],
          olderNotes: async () => null,
          smaller: async () => null,
          reviewed: async () => {
            await wait(300);
            settle(c.id);
            sessionStorage.setItem('clients:stale', '1');
            const now = new Date().toISOString(),
              seen = <T extends { sent: string | null; seen: string | null }>(
                x: T,
              ): T => (x.sent && !x.seen ? { ...x, seen: now } : x);
            setC((o) => ({
              ...o,
              weeks: o.weeks.map(seen),
              terms: o.terms.map((t) => ({
                ...t,
                checkins: t.checkins.map(seen),
                cells: t.cells.map((k) =>
                  k.type === 'week' && k.x && k.x.sent && !k.x.seen
                    ? { ...k, state: 'answered', x: seen(k.x) }
                    : k,
                ),
              })),
            }));
            return { ok: true };
          },
        } as Partial<Port>,
        { get: (o, k) => o[k as keyof Port] ?? no },
      ) as Port;
    return {
      c,
      port,
      act: (what) => what(),
      answers: {},
      unread: new Set(),
      ask: () => {},
      drafts,
      draft: (k, text) => setDrafts((d) => ({ ...d, [k]: text })),
    };
  }, [c, drafts]);
  return (
    <LangProvider value={locale}>
      <FileProvider value={file}>
        <ClientRecord c={c} tab={tab} list={list} place={place} />
      </FileProvider>
    </LangProvider>
  );
}
