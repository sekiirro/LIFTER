'use client';

/*
 * The Workspace Owner's sample pages inside the frame a Workspace Owner really sees. Nothing here calls the server:
 * the frame gets made-up answers, and a page without a sample leads to Home.
 */
import { useMemo, type ReactNode } from 'react';
import type { DeckKey } from '../deck/core';
import { DeckShell } from '../deck/DeckView';
import { ownerPlan } from '../deck/ownerPlan';
import type { DeckPlan } from '../deck/plan';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { useShellCopy } from '../../shell/wo/hooks';
import { TOUR_WORKSPACE_ID } from './portal-tour-fixtures';

const BASE = '/showcase/wo';
const SAMPLES: readonly DeckKey[] = ['home', 'clients', 'payments', 'reports'];

const plan: DeckPlan = {
  ...ownerPlan,
  hrefOf: (to, base) =>
    to.key === 'reports'
      ? `${base}/reports`
      : ownerPlan.hrefOf(
          { key: SAMPLES.includes(to.key) ? to.key : 'home' },
          base,
        ),
};
const port: DeckPort = {
  decisions: async () => ({ items: [], unread: 0 }),
  markRead: async () => true,
  findWorkspaces: async () => [],
  resolveWorkspace: async () => 'missing',
  findClients: async () => [],
  signOut: async () => false,
};

export function OwnerSampleFrame({ children }: { children: ReactNode }) {
  const { locale } = useShellCopy();
  const boot = useMemo((): DeckBoot => {
    const ar = locale === 'ar';
    return {
      userId: 'showcase-owner',
      profile: {
        name: ar ? 'مريم سامي' : 'Mariam Samy',
        email: 'owner@example.test',
      },
      workspaces: [
        {
          id: TOUR_WORKSPACE_ID,
          label: ar ? 'استوديو تجريبي' : 'Demo Studio',
          finish: 0,
          clients: 24,
          since: 2024,
          look: {},
        },
      ],
      total: 1,
      home: TOUR_WORKSPACE_ID,
      prefs: parsePrefs(undefined),
      facts: Promise.resolve({
        decisions: { items: [], unread: 0 },
        clients: null,
      }),
    };
  }, [locale]);
  return (
    <DeckShell boot={boot} port={port} plan={plan} base={BASE}>
      {children}
    </DeckShell>
  );
}
