'use client';

/** The Deck of a workspace owner on invented data (W02-A-frame). Development only; nothing here reaches a server. */
import { useEffect, useMemo, type ReactNode } from 'react';
import type { PriorityKind } from '../../../lib/priorities/contract';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { finishOf, type DeckWorkspace } from '../deck/core';
import { OwnerDeck } from '../deck/OwnerDeck';
import { ownerPlan, type OwnerItem } from '../deck/ownerPlan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { rowsFor, TOURS } from '../releases-desk/samples';
import { gymsFor, NILE, HELIO, type OwnerCase } from './ownerCases';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HOUR = 36e5;

const PEOPLE = [
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Mariam Adel',
  'م',
  'Omar Khaled',
  'سلمى عادل',
  'Mariam Adel',
  'Youssef Nabil',
];
const COACHES = [
  'Nadine Farouk',
  'كريم سمير',
  'Hana Mostafa',
  'Tarek Aziz',
] as const;
/** [kind, how many, hours since the oldest, is it the owner's own] */
type Load = readonly (readonly [PriorityKind, number, number, boolean])[];
const LOAD: Record<string, Load> = {
  [NILE]: [
    ['approval', 1, 20, true],
    ['payment', 2, 50, true],
    ['review', 3, 30, false],
    ['plan', 1, 26, false],
  ],
  [HELIO]: [
    ['approval', 4, 60, true],
    ['payment', 3, 140, true],
    ['notice', 2, 30, true],
    ['review', 49, 288, false],
    ['plan', 16, 96, false],
  ],
};
function itemsOf(ws: DeckWorkspace): OwnerItem[] {
  let n = 0;
  return (LOAD[ws.id] ?? []).flatMap(([kind, count, oldest, own]) =>
    Array.from({ length: count }, (_, i): OwnerItem => {
      const at = Date.now() - (oldest * HOUR * (count - i)) / count;
      const person = PEOPLE[n++ % PEOPLE.length]!;
      const coach = COACHES[i % COACHES.length]!;
      const key = `${kind}:${ws.id}:${i}`;
      const iso = new Date(at).toISOString();
      const due = kind === 'approval' ? null : iso;
      return {
        eventKey: key,
        kind,
        workspaceId: ws.id,
        workspaceName: ws.label,
        createdAt: iso,
        quantity: 1,
        href: '',
        read: i > 1,
        who: own ? 'you' : { id: `c${i % 4}`, name: coach },
        person,
        facts: { trainer: own ? null : coach, packageName: null },
        source: {
          key,
          workspaceId: ws.id,
          kind,
          sourceRef: key,
          createdAt: iso,
          dueAt: due,
          readAt: i > 1 ? iso : null,
          readState: i > 1 ? 'read' : 'unread',
          workState: 'open',
          activities: [],
          display: { name: person },
        },
      };
    }),
  );
}

/** What's New reads its own address. In the sample it is answered here, so the real panel runs on made-up updates. */
const seen = new Set<string>();
function answerNews() {
  const real = window.fetch;
  if ((real as { sample?: true }).sample) return;
  const sample = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('/api/whats-new')) return real(input, init);
      if (init?.method === 'POST') {
        seen.add((JSON.parse(String(init.body)) as { id: string }).id);
        return Response.json({ ok: true });
      }
      const releases = rowsFor('day')
        .filter(
          (r) =>
            r.status === 'published' && r.portals.includes('workspace_owner'),
        )
        .map((r, i) => ({
          ...r,
          presentation: 'panel',
          delivery: 'quiet',
          dismissal: 'anytime',
          viewerState:
            seen.has(r.id) || i > 1
              ? {
                  seenAt: r.updatedAt,
                  dismissedAt: r.updatedAt,
                  finishedAt: r.updatedAt,
                  tourCompletedAt: null,
                  lastStep: null,
                }
              : null,
        }));
      return Response.json({
        state: 'ready',
        viewer: 'sample',
        releases,
        tours: TOURS,
      });
    },
    { sample: true as const },
  );
  window.fetch = sample as typeof window.fetch;
}

function fixtures(kind: OwnerCase): { boot: DeckBoot; port: DeckPort } {
  const all = gymsFor(kind).map((w) => ({
    ...w,
    finish: w.finish ?? finishOf(w.id),
  }));
  const failed = kind === 'failed' || kind === 'trap';
  let items = kind === 'empty' ? [] : all.flatMap(itemsOf);
  const decisions = () => ({
    items: items as unknown as PoPriority[],
    unread: items.filter((d) => !d.read).length,
  });
  return {
    boot: {
      userId: `wo-${kind}`,
      profile: { name: 'Hossam El-Masry', email: 'owner@example.test' },
      workspaces: all,
      total: all.length,
      home: all[0]!.id,
      prefs: parsePrefs(undefined),
      facts: (async () => {
        await wait(kind === 'slow' ? 3000 : 60);
        return { decisions: failed ? null : decisions(), clients: null };
      })(),
    },
    port: {
      decisions: async () => {
        await wait(60);
        return failed ? null : decisions();
      },
      markRead: async (key) => {
        await wait(60);
        items = items.map((d) =>
          d.eventKey === key ? { ...d, read: true } : d,
        );
        return true;
      },
      findWorkspaces: async (term) =>
        all.filter((w) => w.label.toLowerCase().includes(term.toLowerCase())),
      resolveWorkspace: async (id) => {
        await wait(60);
        return all.find((w) => w.id === id) ?? 'missing';
      },
      findClients: async (_, term) => {
        await wait(200);
        return [...new Set(PEOPLE)]
          .filter((n) => n.toLowerCase().includes(term.toLowerCase()))
          .map((name, i) => ({
            clientId: `00000000-0000-4000-8000-00000000000${i}`,
            name,
          }));
      },
      signOut: async () => {
        await wait(400);
        return false;
      },
    },
  };
}

export function OwnerFixtures({
  kind,
  card,
  base,
  children,
}: {
  kind: OwnerCase;
  /** The other phone opening: the approved card above the tabs. */
  card: boolean;
  base: string;
  children: ReactNode;
}) {
  const { boot, port } = useMemo(() => fixtures(kind), [kind]);
  const plan = useMemo(
    () => (card ? { ...ownerPlan, phone: 'card' as const } : ownerPlan),
    [card],
  );
  if (typeof window !== 'undefined') answerNews();
  useEffect(() => {
    const root = document.documentElement;
    if (base.endsWith('-stripe')) root.dataset.try = 'stripe';
    return () => void delete root.dataset.try;
  }, [base]);
  return (
    <OwnerDeck boot={boot} port={port} base={base} plan={plan}>
      {children}
    </OwnerDeck>
  );
}
