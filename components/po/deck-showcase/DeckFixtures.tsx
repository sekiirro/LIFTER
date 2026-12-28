'use client';

/**
 * The integrated Platform Owner shell on isolated synthetic data, for states real data should never be bent into:
 * no workspaces, hundreds, worst-case names, failures, slowness. Development only; nothing here reaches the server.
 */
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DeckCase } from './cases';
import { DeckShell } from '../deck/DeckView';
import { finishOf, type DeckWorkspace } from '../deck/core';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { DECISIONS, NOW, workspacesFor } from './samples';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fixtures(kind: DeckCase): { boot: DeckBoot; port: DeckPort } {
  const everyone: DeckWorkspace[] = workspacesFor(
    kind === 'fifty'
      ? '50'
      : kind === 'many' || kind === 'far'
        ? '200'
        : kind === 'worst'
          ? 'worst'
          : null,
  );
  const here =
    kind === 'zero'
      ? []
      : kind === 'one'
        ? everyone.slice(0, 1)
        : kind === 'far'
          ? everyone.slice(0, 40)
          : everyone;
  if (kind === 'worst') {
    everyone[4] = { ...everyone[4]!, status: 'suspended', since: null };
    everyone[5] = { ...everyone[5]!, clients: null };
  }
  const quiet = kind === 'zero' || kind === 'quiet';
  const late = Date.now() - NOW;
  const hrefs: Record<string, string> = {
    payroll: '/payroll',
    registration: '/registration-approvals',
    release: '/studio/releases',
  };
  let items = quiet
    ? []
    : DECISIONS.filter(
        (d) =>
          kind === 'far' ||
          !d.workspaceId ||
          here.some((w) => w.id === d.workspaceId),
      ).map((d) => ({
        ...d,
        createdAt: new Date(Date.parse(d.createdAt) + late).toISOString(),
        href: hrefs[d.kind] ?? '',
      }));
  const answer = async <T,>(value: T, ms = 60): Promise<T | null> => {
    await wait(kind === 'slow' ? 4000 : ms);
    return kind === 'failed' ? null : value;
  };
  const decisions = () => ({
    items,
    unread: items.filter((d) => !d.read).length,
  });
  const matches = (term: string) =>
    everyone
      .filter((w) => w.label.toLowerCase().includes(term.toLowerCase()))
      .slice(0, 12);
  return {
    boot: {
      userId: `showcase-${kind}`,
      profile:
        kind === 'worst'
          ? {
              name: 'Mariam Abdelrahman Mostafa El-Shenawy Samy',
              email: 'mariam.abdelrahman.elshenawy.platform.owner@example.test',
            }
          : { name: 'Mariam Samy', email: 'owner@example.test' },
      workspaces: kind === 'failed' ? null : here,
      total: kind === 'failed' ? 0 : kind === 'far' ? 200 : here.length,
      prefs: {
        ...parsePrefs(undefined),
        pins: here.length > 1 ? [here[0]!.id] : [],
      },
      facts: (async () => ({
        decisions: kind === 'failed' ? null : decisions(),
        clients: null,
      }))(),
    },
    port: {
      decisions: () => answer(decisions()),
      markRead: async (key) => {
        await wait(60);
        if (kind === 'failed') return false;
        items = items.map((d) =>
          d.eventKey === key ? { ...d, read: true } : d,
        );
        return true;
      },
      findWorkspaces: (term) => answer(matches(term), 200),
      resolveWorkspace: async (id) => {
        const found = everyone.find((w) => w.id === id);
        if (id === 'ws-archived')
          return answer({
            id,
            label: 'Old Harbour Gym',
            finish: finishOf(id),
            clients: 0,
            since: 2020,
            status: 'archived' as const,
          });
        return answer(found ?? ('missing' as const));
      },
      findClients: (_, term) =>
        answer(
          ['Salma Adel', 'Omar Khaled', 'سلمى عادل']
            .filter((n) => n.toLowerCase().includes(term.toLowerCase()))
            .map((name, i) => ({
              clientId: `00000000-0000-4000-8000-00000000000${i}`,
              name,
            })),
          200,
        ),
      signOut: async () => {
        await wait(400);
        return false;
      },
    },
  };
}

export function DeckFixtures({
  kind,
  base,
  children,
}: {
  kind: DeckCase;
  /** Where a page prototype lives, when it borrows this shell. */
  base?: string;
  children: ReactNode;
}) {
  const { boot, port } = useMemo(() => fixtures(kind), [kind]);
  return (
    <DeckShell
      boot={boot}
      port={port}
      base={base ?? `/showcase/po-deck/${kind}`}
    >
      {children}
    </DeckShell>
  );
}

/** Stands in for a page, with something to lose. */
export function FixturePage({ title }: { title: string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!text) return;
    const ask = (e: Event) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [text]);
  return (
    <main className="grid content-start gap-3 px-8 py-10 max-lg:px-4 max-lg:py-6">
      <h1 className="m-0 text-title-1 text-label">{title}</h1>
      <p className="m-0 text-label-secondary">
        Synthetic page. Typed text counts as unsaved work.
      </p>
      <textarea
        aria-label="Draft"
        rows={3}
        className="max-w-xl rounded-xl p-3"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Link href="/showcase/po-deck/demo/reports">A link inside the page</Link>
      <div style={{ blockSize: 1400 }} aria-hidden />
    </main>
  );
}
