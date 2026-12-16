'use server';

import { readFoodPage } from '../../../lib/food-library/read';
import { cleanQuery, parseBasis } from '../../../lib/food-library/model';
import { transitionFood } from '../../../lib/catalog/server';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';

export type RetireTemplateResult =
  | { status: 'ok' }
  | {
      status:
        'stale_version' | 'not_permitted' | 'invalid_input' | 'unavailable';
    };

/**
 * Thin wiring to the existing `retire_nutrition_workspace_template` RPC (F18-FR-007). The RPC re-checks
 * authorization, expected version and idempotency; this action only mirrors the `coaching_work` pre-check
 * used by `writeNutritionLab` and never claims an outcome the RPC did not return.
 */
export async function retireNutritionTemplate(input: {
  workspaceId: string;
  templateId: string;
  expectedVersion: number;
  operationKey: string;
}): Promise<RetireTemplateResult> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !input ||
    !actor ||
    !session ||
    !isUuid(input.workspaceId) ||
    !authorize(actor, 'coaching_work', input.workspaceId)
  )
    return { status: 'not_permitted' };
  if (
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1
  )
    return { status: 'invalid_input' };
  const result = await session.rpc('retire_nutrition_workspace_template', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
    p_expected_version: input.expectedVersion,
    p_operation_key: input.operationKey,
  });
  if (result.error?.code === '40001') return { status: 'stale_version' };
  if (result.error?.code === '42501') return { status: 'not_permitted' };
  if (result.error) return { status: 'unavailable' };
  return result.data?.status === 'retired' &&
    result.data?.template_id === input.templateId
    ? { status: 'ok' }
    : { status: 'unavailable' };
}

export async function loadFoodPage(input: {
  q: string;
  basis: string;
  cursor: string;
  locale: 'ar' | 'en';
}) {
  const actor = await getActor();
  if (
    !actor ||
    (actor.role !== 'workspace_owner' &&
      actor.role !== 'platform_owner' &&
      actor.role !== 'trainer') ||
    !input ||
    !isUuid(input.cursor) ||
    (input.locale !== 'ar' && input.locale !== 'en')
  )
    return null;
  const result = await readFoodPage({
    actor,
    q: cleanQuery(input.q),
    basis: parseBasis(input.basis),
    cursor: input.cursor,
    locale: input.locale,
  });
  return 'page' in result ? result.page : null;
}
export async function readNutritionAssignmentContext(input: {
  workspaceId: string;
  clientId: string;
}) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !input ||
    !actor ||
    !session ||
    !isUuid(input.workspaceId) ||
    !isUuid(input.clientId) ||
    !authorize(actor, 'coaching_work', input.workspaceId)
  )
    return null;
  const [roots, delivery] = await Promise.all([
    session
      .from('plan_roots')
      .select('id')
      .eq('workspace_id', input.workspaceId)
      .eq('client_id', input.clientId)
      .eq('plan_kind', 'nutrition'),
    session
      .from('plan_deliveries')
      .select('plan_id,revision_id')
      .eq('workspace_id', input.workspaceId)
      .eq('client_id', input.clientId)
      .eq('plan_kind', 'nutrition')
      .order('delivered_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (roots.error || delivery.error) return null;
  const ids = roots.data.map(({ id }) => id);
  const [active, drafts, revisions] = await Promise.all([
    delivery.data
      ? session
          .from('plan_revisions')
          .select('content')
          .eq('workspace_id', input.workspaceId)
          .eq('id', delivery.data.revision_id)
          .maybeSingle()
      : null,
    ids.length
      ? session
          .from('plan_drafts')
          .select('plan_id,draft_version')
          .eq('workspace_id', input.workspaceId)
          .in('plan_id', ids)
      : null,
    ids.length
      ? session
          .from('plan_revisions')
          .select('plan_id,source_draft_version')
          .eq('workspace_id', input.workspaceId)
          .in('plan_id', ids)
          .order('source_draft_version', { ascending: false })
      : null,
  ]);
  if (active?.error || drafts?.error || revisions?.error) return null;
  const published = new Map<string, number>();
  for (const row of revisions?.data ?? [])
    if (!published.has(row.plan_id))
      published.set(row.plan_id, Number(row.source_draft_version));
  const title = active?.data?.content?.title;
  return {
    active: {
      ar: typeof title?.ar === 'string' ? title.ar : null,
      en: typeof title?.en === 'string' ? title.en : null,
    },
    delivered: Boolean(delivery.data),
    drafts: (drafts?.data ?? []).filter(
      (row) => Number(row.draft_version) > (published.get(row.plan_id) ?? 0),
    ).length,
  };
}

export async function assignNutritionDraft(input: {
  workspaceId: string;
  clientId: string;
  templateId: string;
  version: number;
  operationKey: string;
}) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !input ||
    !actor ||
    !session ||
    !isUuid(input.workspaceId) ||
    !isUuid(input.clientId) ||
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1 ||
    !authorize(actor, 'coaching_work', input.workspaceId)
  )
    return null;
  const result = await session.rpc('create_nutrition_draft_from_template', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
    p_template_id: input.templateId,
    p_version: input.version,
    p_operation_key: input.operationKey,
    p_load_operation_key: input.operationKey,
  });
  return !result.error && isUuid(result.data) ? result.data : null;
}
export async function removeSharedFood(input: {
  id: string;
  expectedRevision: number;
  operationKey: string;
}) {
  const actor = await getActor();
  if (
    !input ||
    actor?.role !== 'platform_owner' ||
    !isUuid(input.id) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  )
    return false;
  const result = await transitionFood({
    id: input.id,
    expectedVersion: input.expectedRevision,
    operationKey: input.operationKey,
    transition: 'remove',
  });
  return result.status === 'ok';
}
