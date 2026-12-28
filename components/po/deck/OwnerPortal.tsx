'use client';

import type { ReactNode } from 'react';
import { searchClientsForPaletteAction } from '../../../app/(app)/shell-actions';
import {
  findOwnWorkspacesAction,
  resolveOwnWorkspaceAction,
} from '../../../app/(app)/wo-deck-actions';
import { leave } from './leave';
import { OwnerDeck } from './OwnerDeck';
import { useOwnerNews } from './ownerNews';
import type { DeckBoot, DeckPort } from './port';

/** An owner's frame on the portal's own data. */
const port: DeckPort = {
  useNews: useOwnerNews,
  findWorkspaces: findOwnWorkspacesAction,
  resolveWorkspace: resolveOwnWorkspaceAction,
  findClients: async (workspaceId, term) => {
    const found = await searchClientsForPaletteAction(workspaceId, term);
    return found.status === 'ok' ? found.clients : null;
  },
  signOut: leave,
  /* Both belong to the store that `useNews` reads. */
  decisions: async () => null,
  markRead: async () => false,
};

export function OwnerPortal({
  boot,
  children,
}: {
  boot: DeckBoot;
  children: ReactNode;
}) {
  return (
    <OwnerDeck boot={boot} port={port}>
      {children}
    </OwnerDeck>
  );
}
