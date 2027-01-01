'use client';

/** The Deck of a workspace owner: the shared drawing, the owner's plan, and What's New, which only readers have. */
import type { ReactNode } from 'react';
import { ReleaseHost } from '../../releases/ReleaseHost';
import { NewsEntry } from '../../releases/whats-new/Entry';
import { useDeckContext } from './context';
import { DeckShell } from './DeckView';
import { ownerPlan } from './ownerPlan';
import type { DeckPlan } from './plan';
import type { DeckBoot, DeckPort } from './port';

function News({ portal }: { portal: 'workspace_owner' | 'trainer' }) {
  const { ws, locale } = useDeckContext()!;
  return (
    <ReleaseHost
      portal={portal}
      workspaceId={ws?.id ?? null}
      locale={locale === 'ar' ? 'ar' : 'en'}
    />
  );
}

export function OwnerDeck({
  boot,
  port,
  base,
  plan = ownerPlan,
  portal = 'workspace_owner',
  children,
}: {
  boot: DeckBoot;
  port: DeckPort;
  base?: string;
  plan?: DeckPlan;
  /** Whose updates What's New shows. A coach stands in the same Deck. */
  portal?: 'workspace_owner' | 'trainer';
  children: ReactNode;
}) {
  return (
    <DeckShell
      boot={boot}
      port={port}
      base={base}
      plan={plan}
      accountExtra={(close) => (
        <NewsEntry
          onOpen={close}
          from={() => {
            /* Both headers are in the page; focus returns to the one that can be seen. */
            const all = document.querySelectorAll<HTMLElement>('.dk-me');
            return [...all].find((el) => el.checkVisibility()) ?? null;
          }}
        />
      )}
    >
      {/* Priorities puts its heading here. */}
      <div id="pr-head-slot" className="dk-head-slot" />
      {children}
      <News portal={portal} />
    </DeckShell>
  );
}
