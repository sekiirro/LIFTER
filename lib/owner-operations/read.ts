import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Actor } from '../auth/authorize';
import { requireActor } from '../auth/actor';

const UUID_HEX_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { getMessages } from '../i18n';
import { readRegistrationApprovalQueue } from '../registration-approval/read';
import { cachedWorkspaceCheck } from '../route-gate/cached-reads';
import { createSessionClient } from '../supabase/server';

export type OwnerSearch = Record<string, string | string[] | undefined>;

export function ownerUrl(path: string, workspace: string, params = {}) {
  return path + '?' + new URLSearchParams({ workspace, ...params }).toString();
}

export async function ownerContext(
  requested: OwnerSearch['workspace'],
  actor?: Actor,
) {
  const current = actor ?? (await requireActor());
  if (current.role !== 'workspace_owner' && current.role !== 'platform_owner')
    notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  if (requested !== undefined) {
    if (typeof requested !== 'string') notFound();
    if (current.role === 'workspace_owner') {
      if (!current.activeWorkspaceIds.includes(requested)) notFound();
    } else {
      if (!UUID_HEX_RE.test(requested)) notFound();
      const selected = await cachedWorkspaceCheck(requested);
      if (selected.status === 'unavailable')
        throw new Error('workspace_unavailable');
      if (!selected.exists) notFound();
    }
    return { workspace: requested, actor: current, locale, messages };
  }
  // The Platform Owner chooses a workspace; none is ever chosen for them.
  if (current.role === 'platform_owner')
    return { workspace: undefined, actor: current, locale, messages };
  const client = await createSessionClient();
  if (!client) throw new Error('workspace_unavailable');
  const workspaces = client.from('workspaces').select('id');
  const result =
    current.activeWorkspaceIds.length > 0
      ? await workspaces
          .in('id', current.activeWorkspaceIds)
          .order('name')
          .order('id')
          .limit(1)
      : { data: [], error: null };
  if (result.error) throw new Error('workspace_unavailable');
  const authorizedIds = (result.data ?? []).map(({ id }) => id);
  return {
    workspace: authorizedIds[0],
    actor: current,
    locale,
    messages,
  };
}

type Approval = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: string;
};
export const loadApprovals = cache(async (workspace: string) => {
  const items: Approval[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const result = await readRegistrationApprovalQueue({
      workspaceId: workspace,
      cursorId: cursor,
      pageSize: 100,
      status: 'pending-approval',
    });
    if (
      result.status !== 'ok' ||
      !('items' in result) ||
      !Array.isArray(result.items)
    )
      return null;
    for (const row of result.items as Approval[]) {
      if (seen.has(row.client_id)) return null;
      seen.add(row.client_id);
      if (row.approval_state === 'pending-approval') items.push(row);
    }
    cursor =
      'next_cursor' in result && typeof result.next_cursor === 'string'
        ? result.next_cursor
        : null;
  } while (cursor);
  return items;
});
