'use server';

import { cookies } from 'next/headers';
import { requireActor } from '../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  findOwnWorkspaces,
  loadOwnFacts,
  resolveOwnWorkspace,
} from '../../lib/workspaces/own.server';

/* Every loader narrows to the caller's own live memberships itself, and the database checks them again. */

const ironGym = async () =>
  getMessages(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value))[
    'wo.ironGym'
  ];

export async function findOwnWorkspacesAction(term: string) {
  return typeof term === 'string'
    ? findOwnWorkspaces(await requireActor(), term, await ironGym())
    : null;
}
export async function resolveOwnWorkspaceAction(id: string) {
  return typeof id === 'string'
    ? resolveOwnWorkspace(await requireActor(), id, await ironGym())
    : null;
}
export async function readOwnTalliesAction(ids: string[]) {
  if (!Array.isArray(ids)) return null;
  const some = ids.filter((id) => typeof id === 'string').slice(0, 24);
  const facts = await loadOwnFacts(
    await requireActor(),
    some.map((id) => ({ id })),
  );
  return facts.tally ?? null;
}
