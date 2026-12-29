'use client';

/** Holds the made-up workspace while you move between the list and a review. Development only. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { queryFrom } from '../../../lib/platform-owner/registration-approvals';
import { Arrival } from '../approvals/Arrival';
import { ApprovalsContext, useApprovals } from '../approvals/store';
import { useDeckContext } from '../deck/context';
import { DeckShell } from '../deck/DeckView';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { ApprovalDetail } from './ApprovalDetail';
import { Base } from './place';
import { Returning, Sure } from './Return';
import {
  sampleServer,
  SCENES,
  WORKSPACE,
  WS,
  type Log,
  type Scene,
} from './sample';
import { visitTo, type Visit } from './visit';
import './prototype.css';

/** By workspace: what one knows, another never sees. */
export const visits = new Map<string, Visit>();

export const NAMES: Record<Scene, string> = {
  day: 'Usual day',
  full: 'Workspace full',
  taken: 'Decided elsewhere first',
  unsure: 'No answer after sending',
  changed: 'Amount changed meanwhile',
  suspended: 'Workspace suspended',
  failed: 'Doesn’t load',
  slow: 'Slow',
  one: 'One person',
  dense: '43 people',
  long: 'Long names and plans',
  clear: 'Nobody waiting',
};

function shell(scene: Scene): { boot: DeckBoot; port: DeckPort } {
  const ws = WORKSPACE(scene);
  const none = { items: [], unread: 0 };
  return {
    boot: {
      userId: `review-${scene}`,
      profile: { name: 'Mariam Samy', email: 'owner@example.test' },
      workspaces: [ws],
      total: 1,
      prefs: { ...parsePrefs(undefined), pins: [] },
      facts: Promise.resolve({ decisions: none, clients: null }),
    },
    port: {
      decisions: async () => none,
      markRead: async () => true,
      findWorkspaces: async () => [ws],
      resolveWorkspace: async (id) => (id === WS ? ws : 'missing'),
      findClients: async () => [],
      signOut: async () => false,
    },
  };
}

export function Prototype({
  scene,
  children,
}: {
  scene: Scene;
  children: ReactNode;
}) {
  const base = `/showcase/po-approval-detail/${scene}`;
  const router = useRouter();
  const { boot, port } = useMemo(() => shell(scene), [scene]);
  const [{ log, here }] = useState(() => {
    const server = sampleServer(scene);
    const visit = visitTo(server);
    visits.set(WS, visit);
    return { log: server.log, here: visit };
  });
  /* For the checks: what was asked, and what was recorded. */
  useEffect(() => {
    (window as unknown as { __review: Log }).__review = log;
  }, [log]);
  /* Links are written as the product writes them; here they live under the preview's own address. */
  const inside = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.('a');
    const href = a?.getAttribute('href');
    if (!a || !href?.startsWith('/') || href.startsWith('/showcase')) return;
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    router.push(base + href);
  };
  const value = useMemo(
    () => ({
      ws: WS,
      port: here.port,
      stories: here.stories,
      query: queryFrom(() => null),
      first: null,
      old: false,
      tell: () => {},
    }),
    [here],
  );
  return (
    <div onClick={inside} style={{ display: 'contents' }}>
      <DeckShell boot={boot} port={port} base={base}>
        <ApprovalsContext value={value}>
          <Base value={base}>
            <Suspense>{children}</Suspense>
          </Base>
        </ApprovalsContext>
      </DeckShell>
      <nav className="rv-lab" aria-label="Prototype">
        <label>
          <span>Prototype, sample data</span>
          <select
            value={scene}
            onChange={(e) => {
              router.push(
                `/showcase/po-approval-detail/${e.target.value}/registration-approvals?workspace=${WS}`,
              );
            }}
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

export function PrototypePage() {
  /* One person may follow another without the page being loaded again, so the address says who. */
  const base = useContext(Base);
  const rest = (usePathname() ?? '').slice(base.length + 1).split('/');
  const params = useSearchParams();
  const value = useList();
  const [area, id] = rest;
  if (area === 'registration-approvals' && id)
    return (
      <>
        <Sure key={`s${id}`} here={id} />
        <ApprovalDetail key={id} id={id} />
      </>
    );
  if (area === 'registration-approvals')
    return (
      <ApprovalsContext value={value}>
        <Returning />
        <Sure />
        <Arrival find={params.get('review')} />
      </ApprovalsContext>
    );
  return <Elsewhere area={area ?? ''} id={id} />;
}

/** The list reads its own address when it opens, as the real page does. */
function useList() {
  const params = useSearchParams();
  const all = useApprovals();
  const [query] = useState(() => queryFrom((k) => params.get(k)));
  /* The list this browser has already shown is there at once, and a fresh one follows. */
  const [shown] = useState(() => visits.get(all.ws)?.list(query) ?? null);
  const [first] = useState(() => (shown ? Promise.resolve(shown) : null));
  return { ...all, query, first, shown, old: !!first };
}

/** Stands in for the pages around this one. */
function Elsewhere({ area, id }: { area: string; id?: string }) {
  const ar = useDeckContext()?.locale === 'ar';
  const { ws } = useApprovals();
  return (
    <main className="ap rv">
      <p className="rv-proof">
        {ar
          ? 'صفحة تانية من المنتج، مش جزء من النموذج ده.'
          : 'Another page of the product, not part of this prototype.'}
      </p>
      {area === 'clients' && id ? (
        <p>
          <a
            className="ap-go"
            href={`/registration-approvals/${id}?workspace=${ws}&from=client`}
          >
            {ar ? 'راجع التسجيل' : 'Review registration'}
          </a>
        </p>
      ) : null}
      <p>
        <a
          className="ap-quiet"
          href={`/registration-approvals?workspace=${ws}`}
        >
          {ar ? 'موافقات التسجيل' : 'Registration approvals'}
        </a>
      </p>
    </main>
  );
}
