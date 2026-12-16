'use server';

import { createHash } from 'node:crypto';
import { getActor } from '../../lib/auth/actor';
import { authorize } from '../../lib/auth/authorize';
import { isUuid } from '../../lib/client-notes/validation';
import { parseDirectoryQuery } from '../../lib/client-directory/query';
import {
  loadClientDirectory,
  loadClientDirectoryV2,
} from '../../lib/client-directory/service';
import { createSessionClient } from '../../lib/supabase/server';

type Failure = { status: 'not_permitted' | 'invalid' | 'unavailable' };

async function context(workspaceId: string) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !session ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'coaching_work', workspaceId)
  )
    return null;
  return { actor, session };
}

/** Distinct, stable operation keys for the steps of one confirmed assignment. */
function stepKey(operationKey: string, step: string) {
  const hex = createHash('sha256')
    .update(`${operationKey}:${step}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function retireTemplateAction(input: {
  workspaceId: string;
  templateId: string;
  version: number;
  operationKey: string;
}): Promise<{ status: 'ok' | 'stale_version' } | Failure> {
  const ctx = await context(input.workspaceId);
  if (!ctx) return { status: 'not_permitted' };
  if (
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1
  )
    return { status: 'invalid' };
  const { error } = await ctx.session.rpc('retire_workout_workspace_template', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
    p_expected_version: input.version,
    p_operation_key: input.operationKey,
  });
  if (error?.code === '40001') return { status: 'stale_version' };
  return error ? { status: 'unavailable' } : { status: 'ok' };
}

export type AssignClient = {
  clientId: string;
  name: string;
  code: string | null;
};

export async function searchAssignClientsAction(input: {
  workspaceId: string;
  query: string;
  page: number;
}): Promise<
  { status: 'ok'; clients: AssignClient[]; hasMore: boolean } | Failure
> {
  const ctx = await context(input.workspaceId);
  if (!ctx) return { status: 'not_permitted' };
  const query = parseDirectoryQuery({
    q: String(input.query).slice(0, 100),
    page: String(input.page),
  });
  if (!query) return { status: 'invalid' };
  const result = await loadClientDirectory(
    ctx.session,
    ctx.actor,
    input.workspaceId,
    query,
  );
  if (result.status !== 'ok') return { status: 'unavailable' };
  return {
    status: 'ok',
    clients: result.rows.map((row) => ({
      clientId: row.clientId,
      name: row.name,
      code: row.clientCode ?? null,
    })),
    hasMore: result.hasMore,
  };
}

export type AssignContext = {
  trainer: string | null;
  /** Title of the delivered (live) workout plan, '' when it is unnamed. */
  activePlan: string | null;
  /** Unpublished workout plans already on the client, by title. */
  drafts: string[];
};

export async function readAssignContextAction(input: {
  workspaceId: string;
  clientId: string;
  name: string;
}): Promise<({ status: 'ok' } & AssignContext) | Failure> {
  const ctx = await context(input.workspaceId);
  if (!ctx) return { status: 'not_permitted' };
  if (!isUuid(input.clientId)) return { status: 'invalid' };
  const roots = await ctx.session
    .from('plan_roots')
    .select('id,created_at')
    .eq('workspace_id', input.workspaceId)
    .eq('client_id', input.clientId)
    .eq('plan_kind', 'workout')
    .order('created_at', { ascending: false });
  if (roots.error) return { status: 'unavailable' };
  const ids = roots.data.map((row) => row.id);
  const [labels, deliveries, directory] = await Promise.all([
    ids.length
      ? ctx.session
          .from('workout_plan_labels')
          .select('plan_id,title,archived_at,removed_at')
          .eq('workspace_id', input.workspaceId)
          .in('plan_id', ids)
      : Promise.resolve({ data: [], error: null }),
    ctx.session
      .from('plan_deliveries')
      .select('plan_id,delivered_at')
      .eq('workspace_id', input.workspaceId)
      .eq('client_id', input.clientId)
      .eq('plan_kind', 'workout')
      .order('delivered_at', { ascending: false })
      .limit(1),
    loadClientDirectoryV2(ctx.session, ctx.actor, {
      workspaceId: input.workspaceId,
      searchTokens: String(input.name)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 10),
      filters: {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 100, cursor: null },
    }),
  ]);
  if (labels.error || deliveries.error) return { status: 'unavailable' };
  const label = new Map(labels.data.map((row) => [row.plan_id, row]));
  const activeId = deliveries.data[0]?.plan_id as string | undefined;
  return {
    status: 'ok',
    trainer:
      directory.status === 'ok'
        ? (directory.rows.find((row) => row.clientId === input.clientId)
            ?.responsibleTrainerName ?? null)
        : null,
    activePlan: activeId ? (label.get(activeId)?.title ?? '') : null,
    drafts: ids
      .filter((id) => {
        const row = label.get(id);
        return id !== activeId && !row?.archived_at && !row?.removed_at;
      })
      .map((id) => label.get(id)?.title ?? ''),
  };
}

/**
 * Creates an independent, unpublished draft on the client from one exact
 * template version. Never publishes, never touches another plan or the template.
 * A retry with the same operation key resumes the same draft.
 */
export async function assignTemplateAction(input: {
  workspaceId: string;
  clientId: string;
  templateId: string;
  version: number;
  title: string;
  operationKey: string;
}): Promise<{ status: 'ok'; planId: string } | Failure> {
  const ctx = await context(input.workspaceId);
  if (!ctx) return { status: 'not_permitted' };
  if (
    !isUuid(input.clientId) ||
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1
  )
    return { status: 'invalid' };
  const created = await ctx.session.rpc('create_plan_draft', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
    p_plan_kind: 'workout',
    p_content: { schema_version: 1, days: [] },
    p_operation_key: stepKey(input.operationKey, 'draft'),
  });
  if (created.error || !isUuid(created.data))
    return {
      status: created.error?.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const planId = created.data as string;
  const loaded = await ctx.session.rpc('load_workout_template_version', {
    p_plan_id: planId,
    p_template_kind: 'workspace',
    p_template_id: input.templateId,
    p_version: input.version,
    p_operation_key: stepKey(input.operationKey, 'load'),
  });
  const label = (removed: boolean) =>
    ctx.session.rpc('set_workout_plan_label', {
      p_workspace_id: input.workspaceId,
      p_plan_id: planId,
      p_title: String(input.title).trim().slice(0, 120),
      p_position: null,
      p_archived: false,
      p_removed: removed,
    });
  if (loaded.error) {
    // Hide the empty draft so a failed assignment leaves nothing to clean up.
    await label(true);
    return { status: 'unavailable' };
  }
  await label(false);
  return { status: 'ok', planId };
}
