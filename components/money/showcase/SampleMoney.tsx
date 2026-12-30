'use client';

/** The gym's Money page on invented payments, inside the approved shell. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { useDeckContext } from '../../po/deck/context';
import { finishOf, type DeckWorkspace } from '../../po/deck/core';
import { OwnerDeck } from '../../po/deck/OwnerDeck';
import type { OwnerItem } from '../../po/deck/ownerPlan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../po/deck/port';
import type { Answer } from '../../home/day/model';
import { BookProvider, type MoneyPort } from '../book';
import { DeskProvider } from '../draw/Desk';
import { Ledger } from '../draw/Ledger';
import { Length } from '../draw/Length';
import { Blank } from '../draw/States';
import type { Pay } from '../model';
import {
  GYMS,
  lines,
  openPage,
  packName,
  planOf,
  sample,
  upgradeOf,
  type Added,
} from '../sample';
import { useWords } from '../words';
import type { Look, SampleCase } from './cases';

/** Fixed, or the server and the browser would write different times. */
const NOW = Date.parse('2026-12-28T09:10:00+02:00');
const gymsOf = (kind: SampleCase) =>
  kind === 'twin'
    ? [GYMS.helio, GYMS.nile]
    : kind === 'empty'
      ? [GYMS.nour]
      : kind === 'odd'
        ? [GYMS.odd]
        : kind === 'quiet'
          ? [GYMS.quiet]
          : [GYMS.helio];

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
    ...(g.color ? { look: { color: g.color } } : {}),
  }));
  const items = list.flatMap((g) =>
    (['approval', 'payment'] as const).flatMap((k, j) =>
      Array.from({ length: (LOAD[g.id] ?? [0, 0])[j]! }, (_, i): OwnerItem => {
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
const NONE: readonly Added[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function Place({
  kind,
  children,
}: {
  look: Look;
  kind: SampleCase;
  children: ReactNode;
}) {
  const { ws } = useDeckContext()!;
  const w = useWords();
  const path = usePathname();
  const month = useSearchParams().get('month') ?? undefined;
  const gym = ws?.id ?? '';
  const [all, setAll] = useState<Record<string, readonly Added[]>>({});
  const added = all[gym] ?? NONE;
  const [broken, setBroken] = useState(kind === 'failed');
  const money = useMemo(
    () => (gym ? sample(gym, month, added) : null),
    [gym, month, added],
  );
  /* What was asked and answered so far, for as long as the page is open. */
  const [seen] = useState(() => new Set<string>());
  const tries = useRef(new Map<string, Answer>());
  const port = useMemo(
    (): MoneyPort => ({
      ...reader(kind, gym, added, seen),
      record: async (plan, step, on, key) => {
        await wait(620);
        const known = tries.current.get(key);
        const say = (a: Answer) => {
          tries.current.set(key, a);
          return a;
        };
        const others: Answer[] = ['lost', 'changed', 'denied'];
        if (!known && kind === 'answers')
          return say(others[tries.current.size % others.length]!);
        const pay: Pay = {
          id: `new-${plan.id}`,
          who: plan.id,
          day: 28,
          pack: plan.sub,
          packName: plan.packName,
          minor: step.minor,
          fee: step.fee,
          client: plan.client,
          part: [step.n, step.of],
          ...(on === '2026-12-28' ? {} : { received: on }),
        };
        setTimeout(
          () =>
            setAll((s) => ({
              ...s,
              [gym]: [...(s[gym] ?? NONE), { pay, from: { id: plan.id } }],
            })),
          900,
        );
        return say('done');
      },
      upgrade: async (plan, { id: offer, add }) => {
        await wait(620);
        const o = upgradeOf(plan).offers.find((x) => x.id === offer);
        if (o?.add !== add) {
          seen.add(`moved${plan.id}`);
          return 'changed';
        }
        const id = `up-${plan.id}`;
        const pay: Pay = {
          id,
          who: plan.id,
          up: true,
          day: 28,
          pack: offer,
          packName: packName(offer),
          minor: add,
          fee: add / 10,
          client: plan.client,
        };
        const from = { id };
        setAll((s) => ({ ...s, [gym]: [...(s[gym] ?? NONE), { pay, from }] }));
        return 'done';
      },
    }),
    [kind, gym, added, seen],
  );
  if (!money) return children;
  const page = /\/(reports|revenue)$/.test(path)
    ? 'money'
    : /\/payments$/.test(path)
      ? 'payments'
      : null;
  if (!page) return <Elsewhere path={path} />;
  if (broken)
    return (
      <Blank w={w} page={page} kind="failed" again={() => setBroken(false)} />
    );
  if (kind === 'empty') return <Blank w={w} page={page} kind="empty" />;
  return (
    <BookProvider key={gym} money={money} port={port}>
      <DeskProvider>{page === 'money' ? <Length /> : <Ledger />}</DeskProvider>
    </BookProvider>
  );
}

/** Answers after a moment, as a server would. In `part` the first question for each thing gets no answer. */
function reader(
  kind: SampleCase,
  gym: string,
  added: readonly Added[],
  seen: Set<string>,
): Omit<MoneyPort, 'record' | 'upgrade'> {
  const answer = async <T,>(key: string, x: () => T, ms = 180) => {
    await wait(ms);
    if (kind === 'part' && !seen.has(key)) {
      seen.add(key);
      return null;
    }
    return x();
  };
  return {
    records: (month, keep, asked) =>
      answer(JSON.stringify([month, keep]), () =>
        lines(gym, month, keep, '', 6, added, asked),
      ),
    list: (month, keep, q, size) =>
      answer(`list${month}`, () => lines(gym, month, keep, q, size, added)),
    open: (k, q, size) =>
      answer(`open${k}`, () => openPage(gym, k, q, size, added)),
    plan: (id) => answer(`plan${id}`, () => planOf(gym, id, added), 140),
    upgrades: (plan) =>
      answer(`up${plan.id}`, () => {
        const u = upgradeOf(plan);
        /* In `answers` the first price is an old one. */
        return kind === 'answers' &&
          u.why === null &&
          !seen.has(`moved${plan.id}`)
          ? {
              ...u,
              offers: u.offers.map((o) => ({
                ...o,
                price: o.price - 10000,
                add: o.add - 10000,
              })),
            }
          : u;
      }),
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
