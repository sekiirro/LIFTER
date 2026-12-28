'use client';

/** The gym's Money page on invented payments, inside the approved shell. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { useDeckContext } from '../../po/deck/context';
import { finishOf, type DeckWorkspace } from '../../po/deck/core';
import { OwnerDeck } from '../../po/deck/OwnerDeck';
import type { OwnerItem } from '../../po/deck/ownerPlan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../po/deck/port';
import type { ReadRecords } from '../draw/Below';
import { Length } from '../draw/Length';
import { Seam } from '../draw/Seam';
import { Time } from '../draw/Time';
import { GYMS, records, sample } from '../sample';
import { useWords } from '../words';
import type { Look, SampleCase } from './cases';

/** Fixed, or the server and the browser would write different times. */
const NOW = Date.parse('2026-12-28T09:10:00+02:00');
const gymsOf = (kind: SampleCase) =>
  kind === 'twin' ? [GYMS.helio, GYMS.nile] : [GYMS.helio];

/** The same work as on the sample of the first page, or the menu would count differently. */
const LOAD: Record<string, [approvals: number, payments: number]> = {
  'ws-helio': [5, 4],
  'ws-nile': [1, 2],
  'ws-nour': [0, 0],
};
function shell(kind: SampleCase): { boot: DeckBoot; port: DeckPort } {
  const list: DeckWorkspace[] = gymsOf(kind).map((g) => ({
    id: g.id,
    label: g.name,
    finish: finishOf(g.id),
    clients: g.id === 'ws-helio' ? 1200 : g.id === 'ws-nile' ? 48 : 0,
    since: 2024,
    look: { color: g.color },
  }));
  const items = list.flatMap((g) =>
    (['approval', 'payment'] as const).flatMap((k, j) =>
      Array.from({ length: LOAD[g.id]![j]! }, (_, i): OwnerItem => {
        const key = `${g.id}:${k}:${i}`;
        const iso = new Date(NOW - (i + 1) * 864e5).toISOString();
        return {
          eventKey: key,
          kind: k,
          workspaceId: g.id,
          workspaceName: g.label,
          createdAt: iso,
          quantity: 1,
          href: '',
          read: i > 0,
          who: 'you',
          person: `Client ${i + 1}`,
          facts: { trainer: null, packageName: null },
          source: {
            key,
            workspaceId: g.id,
            kind: k,
            sourceRef: key,
            createdAt: iso,
            dueAt: k === 'approval' ? null : iso,
            readAt: null,
            readState: 'unread',
            workState: 'open',
            activities: [],
            display: { name: `Client ${i + 1}` },
          },
        };
      }),
    ),
  ) as unknown as PoPriority[];
  const decisions = { items, unread: items.filter((i) => !i.read).length };
  return {
    boot: {
      userId: `wo-money-${kind}`,
      profile: { name: 'Mostafa Nabil', email: 'owner@example.test' },
      workspaces: list,
      total: list.length,
      home: list[0]!.id,
      prefs: parsePrefs(undefined),
      facts: Promise.resolve({ decisions, clients: null }),
    },
    port: {
      decisions: async () => decisions,
      markRead: async () => true,
      findWorkspaces: async (t) =>
        list.filter((w) => w.label.toLowerCase().includes(t.toLowerCase())),
      resolveWorkspace: async (id) =>
        list.find((w) => w.id === id) ?? 'missing',
      findClients: async () => [],
      signOut: async () => false,
    },
  };
}

export function SampleMoney({
  look,
  kind,
  children,
}: {
  look: Look;
  kind: SampleCase;
  children: ReactNode;
}) {
  const { boot, port } = useMemo(() => shell(kind), [kind]);
  return (
    <OwnerDeck
      boot={boot}
      port={port}
      base={`/showcase/wo-money/${look}/${kind}`}
    >
      <Place look={look} kind={kind}>
        {children}
      </Place>
    </OwnerDeck>
  );
}
function Place({
  look,
  kind,
  children,
}: {
  look: Look;
  kind: SampleCase;
  children: ReactNode;
}) {
  const { ws } = useDeckContext()!;
  const path = usePathname();
  const month = useSearchParams().get('month') ?? undefined;
  const money = useMemo(() => (ws ? sample(ws.id, month) : null), [ws, month]);
  const read = useMemo(() => reader(kind), [kind]);
  if (!money) return children;
  if (!/\/(reports|revenue)$/.test(path)) return <Elsewhere path={path} />;
  const Draw = look === 'a' ? Length : look === 'b' ? Time : Seam;
  return <Draw key={money.gym} money={money} read={read} />;
}

/** Answers after a moment, as a server would. In `part` the first question for each piece gets no answer. */
function reader(kind: SampleCase): ReadRecords {
  const asked = new Set<string>();
  return async (gym, month, keep) => {
    const key = JSON.stringify([gym, month, keep]);
    await new Promise((r) => setTimeout(r, 180));
    if (kind === 'part' && !asked.has(key)) {
      asked.add(key);
      return null;
    }
    return records(gym, month, keep);
  };
}
/** Another round draws the page behind a link. This one only has to be come back from. */
function Elsewhere({ path }: { path: string }) {
  const { t } = useWords();
  const router = useRouter();
  return (
    <main className="mn">
      <div className="mn-else">
        <h1 tabIndex={-1} dir="ltr">
          {path.split('/').slice(5).join(' / ')}
        </h1>
        <p>{t.sampleOnly}</p>
        <button type="button" className="mn-chip" onClick={() => router.back()}>
          {t.backTo}
        </button>
      </div>
    </main>
  );
}
