'use server';

import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  findDeckWorkspaces,
  loadDeckDecisions,
  resolveDeckWorkspace,
} from '../../lib/platform-owner/deck.server';

/* Every loader checks for a Platform Owner itself and reads under that person's session. */

const ironGym = async () =>
  getMessages(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value))[
    'wo.ironGym'
  ];

export async function readDeckDecisionsAction() {
  return loadDeckDecisions();
}
export async function findDeckWorkspacesAction(term: string) {
  return typeof term === 'string'
    ? findDeckWorkspaces(term, await ironGym())
    : null;
}
export async function resolveDeckWorkspaceAction(id: string) {
  return typeof id === 'string'
    ? resolveDeckWorkspace(id, await ironGym())
    : null;
}
