'use client';

/** The gym's Money page on invented payments, inside the approved shell. Nothing reaches a server. */
import { usePathname } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { useDeckContext } from '../../po/deck/context';
import { finishOf, type DeckWorkspace } from '../../po/deck/core';
import { OwnerDeck } from '../../po/deck/OwnerDeck';
import type { OwnerItem } from '../../po/deck/ownerPlan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../po/deck/port';
import { Length } from '../draw/Length';
import { Seam } from '../draw/Seam';
import { Time } from '../draw/Time';
import { GYMS, sample } from '../sample';
import type { Look, SampleCase } from './cases';

/** Fixed, or the server and the browser would write different times. */
const NOW = Date.parse('2026-12-28T09:10:00+02:00');
const gymsOf = (kind: SampleCase) =>
  kind === 'twin' ? [GYMS.nile, GYMS.helio, GYMS.nour] : [GYMS.helio];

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
      resolveWorkspace: async (id) => list.find((w) => w.id === id) ?? 'missing',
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
    <OwnerDeck boot={boot} port={port} base={`/showcase/wo-money/${look}/${kind}`}>
      <Place look={look}>{children}</Place>
    </OwnerDeck>
  );
}
function Place({ look, children }: { look: Look; children: ReactNode }) {
  const { ws } = useDeckContext()!;
  const path = usePathname();
  const money = useMemo(() => (ws ? sample(ws.id) : null), [ws]);
  if (!money || !/\/(reports|revenue)$/.test(path)) return children;
  const Draw = look === 'a' ? Length : look === 'b' ? Time : Seam;
  return <Draw key={money.gym} money={money} />;
}
