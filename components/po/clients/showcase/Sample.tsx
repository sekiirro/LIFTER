'use client';

/** The shell and the answers of the Clients sample, for the Platform Owner and for a gym owner. Development only; nothing reaches a server. */
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, type MouseEvent, type ReactNode } from 'react';
import { ListPortContext, type ListPort } from '../../../clients-table/port';
import { finishOf, type DeckWorkspace } from '../../deck/core';
import { DeckShell } from '../../deck/DeckView';
import { OwnerDeck } from '../../deck/OwnerDeck';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../deck/port';
import { COACHES, GYMS, type GymKey } from './people';
import { COLOUR, DONE, settledIn, type Reader, type Scene } from './scenes';
import { answer, factsOf, pageOf, placeOf, type Asked } from './server';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const gymsOf = (reader: Reader, scene: Scene): GymKey[] =>
  scene === 'empty'
    ? ['nour']
    : reader === 'po'
      ? ['nile', 'helio']
      : ['helio', 'nile'];
const cookie = () =>
  settledIn(
    document.cookie
      .split('; ')
      .find((c) => c.startsWith(`${DONE}=`))
      ?.slice(DONE.length + 1),
  );
export const settle = (id: string) => {
  document.cookie = `${DONE}=${[...cookie(), id].join('.')}; path=/; max-age=3600`;
};

/** A gym's owner names the gym beside the question, the Platform Owner inside it. The sample answers both the same way. */
const asked = (input: unknown): Asked => {
  const q = input as Asked & { workspaceId?: string | null };
  return q.workspaceId
    ? { ...q, filters: { ...q.filters, workspaceIds: [q.workspaceId] } }
    : q;
};
/** What was asked, for the checks. */
const log: { what: string; at: number; q?: unknown }[] = [];
export function samplePort(reader: Reader, scene: Scene): ListPort {
  const gyms = gymsOf(reader, scene);
  let fails = scene === 'flaky' ? 1 : 0;
  const late = async (what: string, q?: unknown) => {
    log.push({ what, at: performance.now(), q });
    (window as unknown as { __asked: typeof log }).__asked = log;
    await wait(scene === 'slow' ? 2500 : 140);
  };
  return {
    can: {
      gyms: reader === 'po',
      reassign: reader === 'po',
      data: reader === 'po',
    },
    page: async (input) => {
      const q = asked(input);
      await late('page', q);
      if (fails > 0) {
        fails -= 1;
        return { status: 'unavailable' };
      }
      return pageOf(answer(gyms, q, cookie()), q);
    },
    open: async (input, wanted) => {
      const q = asked(input);
      await late('open', q);
      if (fails > 0) {
        fails -= 1;
        return { status: 'unavailable' };
      }
      const all = answer(gyms, q, cookie()),
        { total, cursors } = placeOf(all, q.sort.field, null, () => undefined),
        page = Math.min(wanted, cursors.length);
      return {
        status: 'ok',
        total,
        page,
        start: page ? cursors[page - 1]! : null,
        after: cursors[page] ?? null,
        rows: pageOf(all, {
          ...q,
          page: {
            limit: q.page?.limit ?? 15,
            cursor: [null, ...cursors][page]!,
          },
        }).rows,
      };
    },
    facts: async (ids) => {
      await late('facts', ids);
      return factsOf(gyms, ids, cookie());
    },
    packages: async () => ({ status: 'ok', packages: [], trainers: [] }),
    coaches: async () => ({
      status: 'ok',
      trainers: COACHES.map((c) => ({ id: c.id, displayName: c.name })),
      unassignedCount: 3,
    }),
    count: async (input) => {
      await late('count');
      return answer(gyms, input as Asked, cookie()).length;
    },
    csv: async () => {
      await late('csv');
      return { ok: false, why: 'failed' };
    },
    plans: async (input) => {
      await late('plans', input);
      const ids = (input as { clientIds: string[] }).clientIds;
      return {
        status: 'ok',
        pdfTabs: [],
        downloads: [],
        skipped: { noPublishedRevision: ids, denied: [] },
      } as never;
    },
    reassign: async () => {
      await late('reassign');
      return { status: 'ok', assignmentId: COACHES[0]!.id };
    },
    keepLayout: async () => ({ status: 'ok', preferences: null }) as never,
    resetLayout: async () => ({ status: 'ok', preferences: null }) as never,
  };
}

function shell(
  reader: Reader,
  scene: Scene,
): { boot: DeckBoot; port: DeckPort } {
  const list: DeckWorkspace[] = gymsOf(reader, scene).map((k) => ({
    id: GYMS[k].id,
    label: GYMS[k].name,
    finish: finishOf(GYMS[k].id),
    clients: GYMS[k].many,
    since: 2024,
    ...(reader === 'po'
      ? {}
      : /* The second gym is the other brand, so changing gym shows whether a colour stays behind. */
        {
          look: {
            color:
              (reader === 'ember') === (GYMS[k].id === GYMS.nile.id)
                ? COLOUR[reader]
                : '#0071E3',
          },
        }),
  }));
  const none = { items: [], unread: 0 };
  return {
    boot: {
      userId: `clients-${reader}`,
      profile: {
        name: reader === 'po' ? 'Mariam Samy' : 'Hossam El-Masry',
        email: 'owner@example.test',
      },
      workspaces: list,
      total: list.length,
      ...(reader === 'po' ? {} : { home: list[0]!.id }),
      prefs: { ...parsePrefs(undefined), pins: [] },
      facts: Promise.resolve({ decisions: none, clients: null }),
    },
    port: {
      decisions: async () => none,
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

export function Sample({
  reader,
  scene,
  children,
}: {
  reader: Reader;
  scene: Scene;
  children: ReactNode;
}) {
  const base = `/showcase/clients-list/${reader}/${scene}`,
    real = useRouter(),
    path = usePathname();
  const { boot, port } = useMemo(() => shell(reader, scene), [reader, scene]),
    asks = useMemo(() => samplePort(reader, scene), [reader, scene]);
  /* Pages write their links as the product does; here they live under the sample's own address. */
  const router = useMemo(() => {
    const to = (href: string) =>
      href.startsWith('/') && !href.startsWith('/showcase')
        ? base + href
        : href;
    return {
      ...real,
      push: (href: string, o?: Parameters<typeof real.push>[1]) =>
        real.push(to(href), o),
      replace: (href: string, o?: Parameters<typeof real.replace>[1]) =>
        real.replace(to(href), o),
      prefetch: () => {},
    } as typeof real;
  }, [base, real]);
  const inside = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.('a'),
      href = a?.getAttribute('href');
    if (!href?.startsWith('/') || href.startsWith('/showcase')) return;
    /* Adding opens over the list. */
    if (a!.closest('[data-add]')) return;
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    /* Next's own link would leave the sample; a link that does more than lead somewhere pushes for itself. */
    e.preventDefault();
    if (!a!.closest('.ct-po .ct-name, .cx-back')) router.push(href);
  };
  const Shell = reader === 'po' ? DeckShell : OwnerDeck;
  return (
    <AppRouterContext.Provider value={router}>
      <div onClickCapture={inside} className="contents">
        <Shell boot={boot} port={port} base={base}>
          <ListPortContext value={asks}>
            <div className="contents" data-sample-path={path}>
              {children}
            </div>
          </ListPortContext>
        </Shell>
      </div>
    </AppRouterContext.Provider>
  );
}
