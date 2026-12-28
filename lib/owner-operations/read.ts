import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Actor } from '../auth/authorize';
import { requireActor } from '../auth/actor';

const UUID_HEX_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { loadClientDirectory } from '../client-directory/service';
import { DIRECTORY_MAX_PAGE } from '../client-directory/query';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { getMessages } from '../i18n';
import { getPackageInstallmentReport } from '../packages/reporting';
import { readRegistrationApprovalQueue } from '../registration-approval/read';
import { readStaffDisplayNames } from '../staff/display-names';
import { cachedWorkspaceCheck } from '../route-gate/cached-reads';
import { createSessionClient } from '../supabase/server';
import { addCairoDays, cairoDateAt } from '../time/cairo-calendar';
import { readTrainerCheckins } from '../workforce/checkins';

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

const loadCheckins = cache(async (workspace: string, today: string) => {
  // Covers the existing check-in review window. Older items require a dedicated overdue projection.
  const from = addCairoDays(today, -30);
  const rows = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const result = await readTrainerCheckins({
      workspaceId: workspace,
      from,
      to: today,
      offset,
    });
    if (result.status !== 'ok') return null;
    rows.push(...result.checkins);
    if (result.checkins.length < 100) return rows;
  }
  return null;
});

export const loadInstallments = cache(async (workspace: string) => {
  const result = await getPackageInstallmentReport(workspace);
  return result?.status === 'ok'
    ? result.installments.filter(
        (row) => row.is_installment_client && BigInt(row.remaining_minor) > 0n,
      )
    : null;
});

async function loadClientWork(actor: Actor, workspace: string) {
  const client = await createSessionClient();
  if (!client) return null;
  const rows = [];
  for (let page = 1; page <= DIRECTORY_MAX_PAGE; page += 1) {
    const result = await loadClientDirectory(client, actor, workspace, {
      page,
      search: null,
      approvalState: 'approved',
      subscriptionStatus: null,
      assignment: null,
    });
    if (result.status !== 'ok') return null;
    rows.push(
      ...result.rows.filter(
        (row) => row.pendingFoodReplacements || row.plansWaitingForDelivery,
      ),
    );
    if (!result.hasMore) return rows;
  }
  return null;
}

export type PriorityEvent = {
  key: string;
  kind:
    | 'approval'
    | 'payment'
    | 'clientDelay'
    | 'trainerDelay'
    | 'followup'
    | 'replacement'
    | 'plan';
  name: string | null;
  date: string | null;
  href: string;
};

export async function loadPriority(
  actor: Actor,
  workspace: string,
  approvalsOnly = false,
) {
  const today = cairoDateAt(new Date());
  const [approvals, installments, checkins, clientWork] = await Promise.all([
    loadApprovals(workspace),
    approvalsOnly ? [] : loadInstallments(workspace),
    approvalsOnly ? [] : loadCheckins(workspace, today),
    approvalsOnly ? [] : loadClientWork(actor, workspace),
  ]);
  const events: PriorityEvent[] = [];
  for (const row of approvals ?? []) {
    events.push({
      key: row.client_id,
      kind: 'approval',
      name: row.name,
      date: row.signup_time,
      href: ownerUrl('/registration-approvals/' + row.client_id, workspace),
    });
  }
  for (const row of installments ?? []) {
    if (!row.due_on || row.due_on > today) continue;
    events.push({
      key: row.installment_id,
      kind: 'payment',
      name: row.client_name,
      date: row.due_on,
      href: ownerUrl('/payments/' + row.subscription_id, workspace, {
        client: row.client_id,
      }),
    });
  }
  for (const row of checkins ?? []) {
    const kind =
      row.form_status === 'Client Overdue'
        ? 'clientDelay'
        : row.followup_status === 'Late'
          ? 'trainerDelay'
          : row.form_status === 'Submitted' && row.followup_status === 'Pending'
            ? 'followup'
            : null;
    if (!kind) continue;
    events.push({
      key: row.assignment_id,
      kind,
      name: row.client_name,
      date: kind === 'clientDelay' ? null : row.followup_due_at,
      href: ownerUrl('/workforce/check-ins', workspace, {
        from: addCairoDays(today, -30),
        to: today,
      }),
    });
  }
  for (const row of clientWork ?? []) {
    if (row.pendingFoodReplacements) {
      events.push({
        key: 'replacement-' + row.clientId,
        kind: 'replacement',
        name: row.name,
        date: null,
        href: ownerUrl('/clients/' + row.clientId + '/progress', workspace),
      });
    }
    if (row.plansWaitingForDelivery) {
      events.push({
        key: 'plan-' + row.clientId,
        kind: 'plan',
        name: row.name,
        date: null,
        href: ownerUrl('/clients/' + row.clientId, workspace),
      });
    }
  }
  return {
    events,
    approvalCount: approvals?.length ?? null,
    partial: [approvals, installments, checkins, clientWork].some(
      (source) => source === null,
    ),
  };
}

export async function loadTeam(workspace: string) {
  const client = await createSessionClient();
  if (!client) return null;
  const today = cairoDateAt(new Date());
  const [roster, checkins] = await Promise.all([
    client.rpc('f3_workspace_owner_roster', { p_workspace_id: workspace }),
    loadCheckins(workspace, today),
  ]);
  if (roster.error || !Array.isArray(roster.data)) return null;
  const members = roster.data as { user_id: string; role: string }[];
  const trainers = [
    ...new Set(
      members
        .filter(({ role }) => role === 'trainer')
        .map(({ user_id }) => user_id),
    ),
  ];
  const names = await readStaffDisplayNames(client, trainers);
  const workload = await Promise.all(
    trainers.map(async (id) => {
      const assignments = await client
        .from('client_trainer_assignments')
        .select('client_id', { count: 'exact', head: true })
        .eq('workspace_id', workspace)
        .eq('trainer_user_id', id)
        .is('ended_at', null);
      const open = checkins?.filter(
        (row) =>
          row.responsible_trainer_id === id && row.form_status === 'Submitted',
      );
      return {
        id,
        name: names[id] ?? null,
        assignments: assignments.error ? null : assignments.count,
        pending:
          open?.filter((row) => row.followup_status === 'Pending').length ??
          null,
        overdue:
          open?.filter((row) => row.followup_status === 'Late').length ?? null,
      };
    }),
  );
  return workload.sort(
    (a, b) =>
      (b.overdue ?? -1) - (a.overdue ?? -1) ||
      (a.name ?? a.id).localeCompare(b.name ?? b.id),
  );
}
