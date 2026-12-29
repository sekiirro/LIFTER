import 'server-only';
import { readCheckinQuestions, type CheckinForm } from './checkin-compare';
import type { Actor } from '../auth/authorize';
import type {
  ClientDirectoryRow,
  DirectorySort,
  SortDirection,
} from '../client-directory/directory-v2';
import {
  loadClientDirectoryV2,
  loadClientDirectory,
} from '../client-directory/service';
import { parseDirectoryQuery } from '../client-directory/query';
import { readListAddress } from '../client-directory/list-address';
import { readListPlace } from '../client-directory/owner-list.server';
import { toRequestFilters } from '../client-directory/table-filters';

type Rpc = Parameters<typeof loadClientDirectory>[0];

export type ClientRecordResult =
  | {
      status: 'ok';
      row: ClientDirectoryRow;
      clientCode: string | null;
      /** Neighbours in the directory order, from the same read. */
      prev: { clientId: string } | null;
      next: { clientId: string } | null;
      /** 1-based index and loaded count for position cue. */
      position: number;
      total: number;
      hasMoreTotal: boolean;
      sort: { field: DirectorySort; direction: SortDirection };
    }
  | { status: 'not_found' | 'denied' | 'unavailable' };

/**
 * Properties for one client. The `clients` table is not readable by staff sessions, so this reuses
 * the same directory RPCs the actor already holds (workspace-scoped, both authorization walls) and
 * walks pages until the client is found. No new read path.
 */
export async function loadClientRecord(
  client: Rpc,
  actor: Actor,
  workspaceId: string,
  clientId: string,
  maxPages = 12,
  sort: { field: DirectorySort; direction: SortDirection } = {
    field: 'status',
    direction: 'asc',
  },
): Promise<ClientRecordResult> {
  let cursor: string | null = null;
  const seen: ClientDirectoryRow[] = [];
  let index = -1;
  let more = false;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await loadClientDirectoryV2(client, actor, {
      workspaceId,
      searchTokens: [],
      filters: {
        status: [],
        packageVersionIds: [],
        trainerIds: [],
        expiryBuckets: [],
        urgency: [],
      },
      sort,
      page: { limit: 100, cursor },
    });
    if (result.status !== 'ok') {
      return {
        status: result.status === 'not_permitted' ? 'denied' : 'unavailable',
      };
    }
    seen.push(...result.rows);
    more = Boolean(result.nextCursor);
    cursor = result.nextCursor;
    if (index < 0) index = seen.findIndex((r) => r.clientId === clientId);
    // Once found, read one further page only when the client is the last row seen (so "next" exists).
    if (index >= 0 && (index < seen.length - 1 || !more)) break;
    if (!more) break;
  }
  if (index < 0) return { status: 'not_found' };
  const row = seen[index]!;
  const prev = index > 0 ? seen[index - 1]! : null;
  const next = index < seen.length - 1 ? seen[index + 1]! : null;
  const clientCode = await findClientCode(client, actor, workspaceId, clientId);
  return {
    status: 'ok',
    row,
    clientCode,
    prev,
    next,
    position: index + 1,
    total: seen.length,
    hasMoreTotal: more,
    sort,
  };
}

/**
 * The same for a gym's owner, in the list they came from: one read finds the client, who stands beside them and where, however
 * many there are. Somebody who left that list meanwhile is found in the whole gym; then nobody stands beside them.
 */
export async function loadOwnerRecord(
  client: Rpc,
  actor: Actor,
  workspaceId: string,
  clientId: string,
  list: string,
  versions: () => Promise<Record<string, string[]>>,
): Promise<ClientRecordResult> {
  const query: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(list)) (query[k] ??= []).push(v);
  const at = readListAddress(query),
    ask = (whole: boolean) =>
      readListPlace(
        client,
        actor,
        workspaceId,
        {
          searchTokens: whole ? [] : at.tokens,
          filters: whole ? {} : filters,
          sort: at.sort,
        },
        clientId,
        0,
      ),
    filters = {
      ...toRequestFilters(
        at.filters,
        at.filters.packageIds.length ? await versions() : {},
      ),
      ...(at.within ? { expiringHours: at.within } : {}),
    };
  const mine = await ask(false),
    here = mine?.position ? mine : mine && (await ask(true)),
    row = here?.position
      ? here.opened?.rows.find((r) => r.clientId === clientId)
      : undefined;
  if (!here) return { status: 'unavailable' };
  if (!row) return { status: 'not_found' };
  const beside = (x: { id: string } | null | undefined) =>
    mine?.position && x ? { clientId: x.id } : null;
  return {
    status: 'ok',
    row,
    clientCode: here.me?.code ?? null,
    prev: beside(mine?.prev),
    next: beside(mine?.next),
    position: here.position!,
    total: here.total,
    hasMoreTotal: false,
    sort: at.sort,
  };
}

async function findClientCode(
  client: Rpc,
  actor: Actor,
  workspaceId: string,
  clientId: string,
): Promise<string | null> {
  for (let page = 1; page <= 6; page += 1) {
    const query = parseDirectoryQuery({ page: String(page) });
    if (!query) return null;
    const result = await loadClientDirectory(client, actor, workspaceId, query);
    if (result.status !== 'ok') return null;
    const found = result.rows.find((r) => r.clientId === clientId);
    if (found) return found.clientCode ?? null;
    if (!result.hasMore) return null;
  }
  return null;
}

export type ClientCheckinsResult =
  | {
      status: 'ok';
      rows: {
        assignmentId: string;
        scheduledAt: string;
        submittedAt: string | null;
        followupDueAt: string | null;
        reviewedAt: string | null;
        answers: Record<string, unknown> | null;
        formStatus: string;
        followupStatus: string;
      }[];
      capped: boolean;
      from: string;
      to: string;
    }
  | { status: 'denied' | 'error' };

type SessionRpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { code?: string } | null }>;
};

const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
function dayKey(t: number) {
  const parts = CAIRO_DAY.formatToParts(t);
  return ['year', 'month', 'day']
    .map((k) => parts.find((p) => p.type === k)?.value)
    .join('-');
}

/** Last 90 Cairo days of check-ins for one client, from the existing get_trainer_checkins contract. */
export async function loadClientCheckins(
  session: SessionRpc,
  target: { clientId: string; workspaceId: string },
  now = Date.now(),
  scope: 'owner' | 'trainer' = 'owner',
): Promise<ClientCheckinsResult> {
  const from = dayKey(now - 89 * 86_400_000);
  const to = dayKey(now);
  let returned: Record<string, unknown>[] = [];
  let capped = false;
  if (scope === 'trainer') {
    // get_client_checkins is owner-only; trainers read the workspace check-in projection
    // (get_trainer_checkins, gated by read_form_answers) and keep this client's rows.
    const PAGE = 100;
    const MAX_PAGES = 20;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await session.rpc('get_trainer_checkins', {
        p_workspace_id: target.workspaceId,
        p_from: from,
        p_to: to,
        p_limit: PAGE,
        p_offset: page * PAGE,
      });
      if (result.error)
        return { status: result.error.code === '42501' ? 'denied' : 'error' };
      const batch = Array.isArray(result.data)
        ? (result.data as Record<string, unknown>[])
        : [];
      returned.push(
        ...batch.filter((row) => row.client_id === target.clientId),
      );
      if (batch.length < PAGE) break;
      if (page === MAX_PAGES - 1) capped = true;
    }
  } else {
    const result = await session.rpc('get_client_checkins', {
      p_workspace_id: target.workspaceId,
      p_client_id: target.clientId,
      p_from: from,
      p_to: to,
    });
    if (result.error)
      return { status: result.error.code === '42501' ? 'denied' : 'error' };
    returned = Array.isArray(result.data)
      ? (result.data as Record<string, unknown>[])
      : [];
    capped = returned.length === 100;
  }
  const rows = returned
    .filter((row) => row.client_id === target.clientId)
    .map((row) => {
      const history = Array.isArray(row.answer_history)
        ? (row.answer_history as Array<{ answers?: Record<string, unknown> }>)
        : [];
      const latestAnswers =
        history.length > 0 &&
        history[history.length - 1]?.answers &&
        typeof history[history.length - 1]!.answers === 'object'
          ? (history[history.length - 1]!.answers as Record<string, unknown>)
          : null;
      return {
        assignmentId: String(row.assignment_id),
        scheduledAt: String(row.scheduled_at),
        submittedAt:
          typeof row.submitted_at === 'string' ? row.submitted_at : null,
        followupDueAt:
          typeof row.followup_due_at === 'string' ? row.followup_due_at : null,
        reviewedAt:
          typeof row.followup_at === 'string' ? row.followup_at : null,
        answers: latestAnswers,
        formStatus: String(row.form_status),
        followupStatus: String(row.followup_status),
      };
    });
  return { status: 'ok', rows, capped, from, to };
}

export type ClientPlanSummary = {
  kind: 'nutrition' | 'workout';
  id: string;
  title: { ar?: string; en?: string } | null;
  updatedAt: string;
  /** Latest published revision number, null when never published. */
  revision: number | null;
  /** The draft differs from what was last published. */
  draftAhead: boolean;
};

/** Newest plan of each kind, read with the same RLS-scoped tables the Labs use. */
export async function loadClientPlanSummaries(
  session: NonNullable<
    Awaited<ReturnType<typeof import('../supabase/server').createSessionClient>>
  >,
  target: { workspaceId: string; clientId: string },
): Promise<ClientPlanSummary[] | null> {
  const roots = await session
    .from('plan_roots')
    .select('id,plan_kind,created_at')
    .eq('workspace_id', target.workspaceId)
    .eq('client_id', target.clientId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (roots.error) return null;
  const newest = (['nutrition', 'workout'] as const).flatMap((kind) => {
    const root = roots.data.find((row) => row.plan_kind === kind);
    return root ? [{ kind, id: String(root.id) }] : [];
  });
  if (!newest.length) return [];
  const ids = newest.map((plan) => plan.id);
  const [drafts, revisions] = await Promise.all([
    session
      .from('plan_drafts')
      .select('plan_id,draft_version,updated_at,title:content->title')
      .eq('workspace_id', target.workspaceId)
      .in('plan_id', ids),
    session
      .from('plan_revisions')
      .select('plan_id,revision_number,source_draft_version')
      .eq('workspace_id', target.workspaceId)
      .in('plan_id', ids)
      .order('revision_number', { ascending: false }),
  ]);
  if (drafts.error || revisions.error) return null;
  return newest.map((plan) => {
    const draft = (
      drafts.data as unknown as {
        plan_id: string;
        draft_version: number;
        updated_at: string;
        title: ClientPlanSummary['title'];
      }[]
    ).find((row) => row.plan_id === plan.id);
    const latest = revisions.data.find((row) => row.plan_id === plan.id);
    return {
      ...plan,
      title: draft?.title ?? null,
      updatedAt: draft?.updated_at ?? '',
      revision: latest ? Number(latest.revision_number) : null,
      draftAhead:
        !!latest &&
        Number(latest.source_draft_version) !== Number(draft?.draft_version),
    };
  });
}

/** Form id, version and question definitions behind each check-in, from the assignment's immutable snapshot. */
export async function loadCheckinForms(
  session: NonNullable<Parameters<typeof loadClientPlanSummaries>[0]>,
  workspaceId: string,
  assignmentIds: readonly string[],
  locale: 'en' | 'ar',
): Promise<Record<string, CheckinForm>> {
  if (assignmentIds.length === 0) return {};
  const result = await session
    .from('form_assignments')
    .select('id,form_id,version_number,version_snapshot')
    .eq('workspace_id', workspaceId)
    .in('id', [...assignmentIds]);
  if (result.error || !result.data) return {};
  const forms: Record<string, CheckinForm> = {};
  for (const row of result.data as Record<string, unknown>[])
    forms[String(row.id)] = {
      formId: typeof row.form_id === 'string' ? row.form_id : null,
      version:
        typeof row.version_number === 'number' ? row.version_number : null,
      questions: readCheckinQuestions(row.version_snapshot, locale),
    };
  return forms;
}
