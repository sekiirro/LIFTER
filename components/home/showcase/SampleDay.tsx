'use client';

/** The gym's first page on invented people, inside the approved shell with the owner's own gyms only. Nothing reaches a server. */
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { OwnerDeck } from '../../po/deck/OwnerDeck';
import { ownerPlan, type OwnerItem } from '../../po/deck/ownerPlan';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { finishOf, type DeckWorkspace } from '../../po/deck/core';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../po/deck/port';
import { money } from '../day/bits';
import { Newcomer } from '../light/bits';
import { useWords } from '../light/decide';
import type { Answer, Day, Gym, Item } from '../day/model';
import { GYMS, sample, withMoney, type DayCase } from '../day/samples';
import { DayProvider, useDay, without, type DayPort } from '../day/store';
import { Line } from '../light/Line';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const gymsOf = (kind: DayCase): Gym[] =>
  kind === 'twin' || kind === 'story' || kind === 'full'
    ? [GYMS.nile, GYMS.helio, GYMS.nour]
    : ['busy', 'tie', 'answers', 'crowd'].includes(kind)
      ? [GYMS.helio]
      : kind === 'empty' || kind === 'solo'
        ? [GYMS.nour]
        : [GYMS.nile];

/** The bell and the menu count the same things as the page, or one of them would be wrong. */
function waiting(kind: DayCase): PoPriority[] {
  return gymsOf(kind).flatMap((g) => {
    const d = sample(kind, g.id);
    const one = (
      key: string,
      k: OwnerItem['kind'],
      who: OwnerItem['who'],
      person: string,
      days: number,
    ): OwnerItem => {
      const at = new Date(Date.parse(d.asOf) - days * 864e5).toISOString();
      return {
        eventKey: `${g.id}:${key}`,
        kind: k,
        workspaceId: g.id,
        workspaceName: g.name,
        createdAt: at,
        quantity: 1,
        href: '',
        read: days > 0,
        who,
        person,
        facts: { trainer: who === 'you' ? null : who.name, packageName: null },
        source: {
          key: `${g.id}:${key}`,
          workspaceId: g.id,
          kind: k,
          sourceRef: key,
          createdAt: at,
          dueAt: k === 'approval' ? null : at,
          readAt: null,
          readState: days ? 'read' : 'unread',
          workState: 'open',
          activities: [],
          display: { name: person },
        },
      };
    };
    return [
      ...(d.you?.items ?? []).map((i) =>
        one(
          i.id,
          i.kind === 'approval'
            ? 'approval'
            : i.kind === 'payment'
              ? 'payment'
              : 'replacement',
          'you',
          i.name,
          i.days,
        ),
      ),
      /* Those the page only counts. */
      ...(['approval', 'payment'] as const).flatMap((k) => {
        const all = d.you?.[k === 'approval' ? 'approvals' : 'payments'] ?? 0;
        const here = d.you?.items.filter((i) => i.kind === k).length ?? 0;
        return Array.from({ length: Math.max(0, all - here) }, (_, n) =>
          one(`more-${k}-${n}`, k, 'you', `Client ${n + 1}`, 1),
        );
      }),
      ...(d.team?.list ?? []).flatMap((c) =>
        Array.from({ length: c.waiting }, (_, k) =>
          one(
            `${c.id}-${k}`,
            'review',
            { id: c.id, name: c.name },
            (c.work[k] ?? c.work[0])!.name,
            Math.max(0, c.oldest! - k),
          ),
        ),
      ),
    ] as unknown as PoPriority[];
  });
}

function shell(
  kind: DayCase,
  gone: ReadonlySet<string>,
): { boot: DeckBoot; port: DeckPort } {
  const list: DeckWorkspace[] = gymsOf(kind).map((g) => ({
    id: g.id,
    label: g.name,
    finish: finishOf(g.id),
    clients: sample(kind, g.id).total,
    since: 2024,
    ...(g.color ? { look: { color: g.color } } : {}),
  }));
  const items = waiting(kind);
  const decisions = { items, unread: items.filter((i) => !i.read).length };
  return {
    boot: {
      userId: `wo-home-${kind}`,
      profile: { name: 'Mostafa Nabil', email: 'owner@example.test' },
      workspaces: list,
      total: list.length,
      home: list[0]!.id,
      prefs: parsePrefs(undefined),
      facts: Promise.resolve({ decisions, clients: null }),
    },
    port: {
      decisions: async () => {
        const left = items.filter((i) => !gone.has(i.eventKey));
        return { items: left, unread: left.filter((i) => !i.read).length };
      },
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

/** Everything that was sent, so a test can see which command it was and that a repeat is the same wish. */
const sent: { command: 'approve' | 'record'; key: string; answer: Answer }[] =
  [];
if (typeof window !== 'undefined')
  (window as unknown as { __sent: typeof sent }).__sent = sent;

function port(kind: DayCase, ws: string, gone: Set<string>): DayPort {
  const tries = new Map<string, number>();
  const known = new Set<string>();
  /* In `answers` every first press gets another answer than yes, one after the other. */
  const others: Answer[] =
    kind === 'full'
      ? ['full', 'open']
      : ['changed', 'already', 'denied', 'lost'];
  const answer = async (
    command: 'approve' | 'record',
    item: Item,
    key: string,
  ): Promise<Answer> => {
    await wait(620);
    const n = (tries.get(item.id) ?? 0) + 1;
    tries.set(item.id, n);
    const say = (a: Answer) => {
      sent.push({ command, key, answer: a });
      if (a === 'done' || a === 'already') gone.add(`${ws}:${item.id}`);
      return a;
    };
    /* The same wish again is answered with what it did the first time. */
    if (known.has(key)) return say('done');
    if (kind === 'lost' && n === 1) {
      known.add(key);
      return say('lost');
    }
    /* For the recording: the first payment's answer is lost on its way, and asking again finds it. */
    if (kind === 'story' && command === 'record' && n === 1) {
      known.add(key);
      return say('lost');
    }
    if ((kind === 'answers' || kind === 'full') && n === 1) {
      const a = others[(tries.size - 1) % others.length]!;
      if (a === 'lost') known.add(key);
      return say(a);
    }
    known.add(key);
    return say('done');
  };
  /** What came in, so the month answers with it. */
  let came = 0;
  const now = (d: Day) => {
    const ids = new Set(
      [...gone]
        .filter((x) => x.startsWith(`${ws}:`))
        .map((x) => x.slice(ws.length + 1)),
    );
    return withMoney(without(d, ids), came);
  };
  const first = () => sample(kind, ws);
  const take = async (
    command: 'approve' | 'record',
    item: Item,
    key: string,
  ) => {
    const a = await answer(command, item, key);
    if (a === 'done' && item.currency === 'EGP')
      came += Number(item.amountMinor);
    return a;
  };
  return {
    again: async () => {
      await wait(900);
      if (kind === 'failed' || kind === 'partial') return sample('normal');
      if (kind === 'recover') return sample('quiet');
      return now(first());
    },
    look: async (i) => {
      await wait(700);
      return i.amountMinor
        ? { ...i, amountMinor: String(Number(i.amountMinor) + 6000) }
        : i;
    },
    after: async () => {
      await wait(180);
      const { you, team, money } = now(first());
      return { you, team, money };
    },
    approve: (i, _on, key) => take('approve', i, key),
    record: (i, _on, key) => take('record', i, key),
  };
}

export function SampleDay({
  kind,
  children,
}: {
  kind: DayCase;
  children: ReactNode;
}) {
  /* What was settled here is settled for the bell and the menu as well. */
  const [gone] = useState(() => new Set<string>());
  const { boot, port: deck } = useMemo(() => shell(kind, gone), [kind, gone]);
  const base = `/showcase/wo-home/${kind}`;
  const path = usePathname() ?? '';
  const params = useSearchParams();
  const at = ownerPlan.placeFrom(path, params, base);
  const gym = gymsOf(kind).find((g) => g.id === at.ws) ?? gymsOf(kind)[0]!;
  const first = useMemo(() => sample(kind, gym.id), [kind, gym.id]);
  const answers = useMemo(() => port(kind, gym.id, gone), [kind, gym.id, gone]);
  return (
    <OwnerDeck boot={boot} port={deck} base={base} plan={ownerPlan}>
      <DayProvider
        key={gym.id}
        first={first}
        port={answers}
        who={`sample-${kind}`}
      >
        {at.key === 'home' ? (
          <Line />
        ) : (
          <Stand path={at.path} gym={gym}>
            {children}
          </Stand>
        )}
      </DayProvider>
    </OwnerDeck>
  );
}

/** Another brief draws the real page. This one only has to let the journey be finished and come back from. */
function Stand({
  path,
  gym,
  children,
}: {
  path: string;
  gym: Gym;
  children: ReactNode;
}) {
  const { t, to } = useWords();
  const read = useDay().day;
  const id = /^\/(?:registration-approvals|payments|clients)\/([^/?]+)/.exec(
    path,
  )?.[1];
  const item = read.you?.items.find((i) =>
    [i.id, i.client, i.pay?.subscription].includes(id!),
  );
  const name =
    item?.name ??
    read.team?.list.flatMap((c) => c.work).find((x) => x.client === id)?.name ??
    read.ends?.days.flatMap((x) => x.people).find((x) => x.id === id)?.name;
  return (
    <main className="hm">
      <Link href={to(`?workspace=${gym.id}`)} className="hm-link">
        <ArrowLeft size={18} className="dk-flip" aria-hidden />
        {t.home}
      </Link>
      <div className="hm-hello">
        {name ? <Newcomer name={name} /> : null}
        <h1>
          <bdi>{name ?? path}</bdi>
        </h1>
        {item?.amountMinor ? (
          <p>{money(item.amountMinor, item.currency)}</p>
        ) : null}
        <p>{t.sample}</p>
      </div>
      {children}
    </main>
  );
}
