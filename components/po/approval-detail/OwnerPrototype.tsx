'use client';

/** The same pages in the frame of somebody who owns a gym or two, on made-up people. Development only. */
import { useRouter } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { queryFrom } from '../../../lib/platform-owner/registration-approvals';
import { ApprovalsContext } from '../approvals/store';
import { useDeckContext } from '../deck/context';
import { finishOf } from '../deck/core';
import { OwnerDeck } from '../deck/OwnerDeck';
import type { OwnerItem } from '../deck/ownerPlan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { gymsFor, type OwnerCase } from '../deck-showcase/ownerCases';
import { Base } from './place';
import { NAMES, visits } from './Prototype';
import { sampleServer, SCENES, type Log, type Scene } from './sample';
import { visitTo } from './visit';
import './prototype.css';

/** A gym owner decides, and leaves the rest to LIFTER. */
const NONE = { resume: false, seats: false, correct: false };

function stage(kind: OwnerCase, scene: Scene) {
  const gyms = gymsFor(kind).map((w, i) => ({
    ...w,
    finish: w.finish ?? finishOf(w.id),
    ...(scene === 'suspended' && !i ? { status: 'suspended' as const } : {}),
  }));
  const servers = new Map(gyms.map((w, i) => [w.id, sampleServer(scene, !!i, NONE)]));
  const known = new Map([...servers].map(([id, s]) => [id, visitTo(s)]));
  const decisions = () => {
    const items = gyms.flatMap((w) =>
      servers
        .get(w.id)!
        .waiting()
        .map((p): OwnerItem => {
          const key = `approval:${p.id}`;
          return {
            eventKey: key,
            kind: 'approval',
            workspaceId: w.id,
            workspaceName: w.label,
            createdAt: p.signup,
            quantity: 1,
            href: '',
            read: true,
            who: 'you',
            person: p.name,
            facts: { trainer: null, packageName: p.pkg },
            source: {
              key,
              workspaceId: w.id,
              kind: 'approval',
              sourceRef: key,
              createdAt: p.signup,
              dueAt: null,
              readAt: p.signup,
              readState: 'read',
              workState: 'open',
              activities: [],
              display: { name: p.name },
            },
          };
        }),
    );
    return { items: items as unknown as PoPriority[], unread: 0 };
  };
  const boot: DeckBoot = {
    userId: `decide-${kind}`,
    profile: { name: 'Hossam El-Masry', email: 'owner@example.test' },
    workspaces: gyms,
    total: gyms.length,
    home: gyms[0]!.id,
    prefs: parsePrefs(undefined),
    facts: Promise.resolve({ decisions: decisions(), clients: null }),
  };
  const port: DeckPort = {
    decisions: async () => decisions(),
    markRead: async () => true,
    findWorkspaces: async () => gyms,
    resolveWorkspace: async (id) => gyms.find((w) => w.id === id) ?? 'missing',
    findClients: async () => [],
    signOut: async () => false,
  };
  return { boot, port, servers, known };
}

export function OwnerPrototype({
  kind,
  scene,
  children,
}: {
  kind: OwnerCase;
  scene: Scene;
  children: ReactNode;
}) {
  const base = `/showcase/wo-decide/${kind}/${scene}`;
  const router = useRouter();
  const [{ boot, port, servers, known }] = useState(() => stage(kind, scene));
  /* The page below asks here. In development React makes the stage twice and keeps one, so the kept one is named again. */
  if (visits.get(boot.home!) !== known.get(boot.home!)) {
    visits.clear();
    for (const [id, visit] of known) visits.set(id, visit);
  }
  useEffect(() => {
    (
      window as unknown as { __reviews: Record<string, Log> }
    ).__reviews = Object.fromEntries(
      [...servers].map(([id, s]) => [id, s.log]),
    );
  }, [servers]);
  /* Links are written as the product writes them; here they live under the preview's own address. */
  const inside = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.('a');
    const href = a?.getAttribute('href');
    if (!a || !href?.startsWith('/') || href.startsWith('/showcase')) return;
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    router.push(base + href);
  };
  return (
    <div onClick={inside} style={{ display: 'contents' }}>
      <OwnerDeck boot={boot} port={port} base={base}>
        <Gym>
          <Base value={base}>
            <Suspense>{children}</Suspense>
          </Base>
        </Gym>
      </OwnerDeck>
      <nav className="rv-lab" aria-label="Prototype">
        <label>
          <span>Prototype, sample data</span>
          <select
            value={scene}
            onChange={(e) =>
              router.push(
                `/showcase/wo-decide/${kind}/${e.target.value}/registration-approvals`,
              )
            }
          >
            {SCENES.map((s) => (
              <option key={s} value={s}>
                {NAMES[s]}
              </option>
            ))}
          </select>
        </label>
      </nav>
    </div>
  );
}

/** Whatever is open belongs to the gym the frame shows. */
function Gym({ children }: { children: ReactNode }) {
  const deck = useDeckContext()!;
  const ws = deck.ws?.id;
  const { refresh } = deck;
  const value = useMemo(() => {
    const here = ws ? visits.get(ws) : undefined;
    return here
      ? {
          ws: ws!,
          port: here.port,
          stories: here.stories,
          query: queryFrom(() => null),
          first: null,
          old: false,
          tell: () => void refresh(),
        }
      : null;
  }, [ws, refresh]);
  return value ? (
    <ApprovalsContext value={value}>{children}</ApprovalsContext>
  ) : null;
}
