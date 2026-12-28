'use client';

import type { ReactNode } from 'react';
import { signOut } from '../../../app/(app)/actions';
import {
  findDeckWorkspacesAction,
  readDeckDecisionsAction,
  resolveDeckWorkspaceAction,
} from '../../../app/(app)/po-deck-actions';
import { markPoPriorityReadAction } from '../../../app/(app)/po-priorities-actions';
import { searchClientsForPaletteAction } from '../../../app/(app)/shell-actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';
import { DeckShell } from './DeckView';
import type { DeckBoot, DeckPort } from './port';

/** The shell on the portal's own data. */
const port: DeckPort = {
  decisions: readDeckDecisionsAction,
  markRead: async (eventKey) =>
    (await markPoPriorityReadAction({ eventKey, read: true })).ok,
  findWorkspaces: findDeckWorkspacesAction,
  resolveWorkspace: resolveDeckWorkspaceAction,
  findClients: async (workspaceId, term) => {
    const found = await searchClientsForPaletteAction(workspaceId, term);
    return found.status === 'ok' ? found.clients : null;
  },
  signOut: async () => {
    if (!(await signOut())) return false;
    clearPendingClientNotes();
    clearAllPaletteRecents();
    return true;
  },
};

export function PlatformDeck({
  boot,
  children,
}: {
  boot: DeckBoot;
  children: ReactNode;
}) {
  return (
    <DeckShell boot={boot} port={port}>
      {children}
    </DeckShell>
  );
}
