'use server';

import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';
import { readNutritionLabFoods } from './nutrition-lab-reader';
import { unitContextFromEntries } from './model';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';
import { copyForReuse } from '../../../lib/plan-discovery/reuse';
import { validateNutritionDocument } from '../../../lib/plans/nutrition/schema';
import { readClientNames } from '../../../lib/nutrition-lab/server';
import { checkBeforePublish } from './nx/publish-check.server';

export async function writeNutritionLab(input: {
  mode: 'draft' | 'publish' | 'template';
  workspaceId: string;
  id?: string;
  version: number;
  published: number;
  operationKey: string;
  title: string;
  document: unknown;
  /** A template made from this client's plan: nothing about them may stay in it. */
  fromClient?: string;
  /** Needed to publish: what the coach acknowledged, and what they typed about the client. Checked again here. */
  review?: { facts: unknown; agreed: unknown };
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
    !authorize(actor, 'coaching_work', input.workspaceId)
  )
    return { status: 'not_permitted' as const, why: 'access' as const };
  const { id, version, published, operationKey, mode } = input;
  if (
    !isUuid(operationKey) ||
    (id != null && !isUuid(id)) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    !Number.isSafeInteger(published) ||
    published < 0 ||
    (mode !== 'template' && mode !== 'draft' && mode !== 'publish')
  )
    return { status: 'invalid_input' as const };
  if (mode !== 'template') {
    if (!id || version < 1) return { status: 'invalid_input' as const };
    const root = await session
      .from('plan_roots')
      .select('id,client_id')
      .eq('id', id)
      .eq('workspace_id', input.workspaceId)
      .eq('plan_kind', 'nutrition')
      .maybeSingle();
    /* A question that failed is no answer: the page tries again instead of saying the plan is gone. */
    if (root.error) return { status: 'unavailable' as const };
    /* Whoever sees every client of the gym would still see the plan, so it was put away. A coach may have lost the client. */
    if (!root.data)
      return {
        status: 'not_permitted' as const,
        why: actor.role === 'trainer' ? ('either' as const) : ('gone' as const),
      };
    if (mode === 'publish') {
      const answer = await checkBeforePublish(session, {
        workspaceId: input.workspaceId,
        clientId: String(root.data.client_id),
        planId: id,
        version,
        review: input.review,
      }).catch(() => 'unavailable' as const);
      if (answer !== 'ok') return { status: answer };
    }
  } else if (
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.trim().length > 200 ||
    (id && version < 1)
  )
    return { status: 'invalid_input' as const };
  let document;
  try {
    if (mode !== 'publish') {
      const foods = await readNutritionLabFoods(
        input.document as NutritionDocumentV1,
      );
      if (!foods) return { status: 'unavailable' as const };
      document = validateNutritionDocument(
        input.document,
        unitContextFromEntries(foods),
      );
      if (mode === 'template' && input.fromClient !== undefined) {
        /* The browser cleans it too. Here it is made sure of, whatever was sent. */
        if (!isUuid(input.fromClient))
          return { status: 'invalid_input' as const };
        const names = await readClientNames(session, input.workspaceId, [
          input.fromClient,
        ]);
        if (!names?.has(input.fromClient))
          return { status: 'not_permitted' as const };
        const title = input.title.trim();
        document = {
          ...copyForReuse(document, {
            scope: { kind: 'plan' },
            fromClient: true,
            clientName: names.get(input.fromClient),
          }),
          title: { ar: title, en: title },
        };
      }
    }
  } catch {
    return { status: 'invalid_input' as const };
  }
  const common = { p_operation_key: operationKey };
  const result =
    mode === 'draft'
      ? await session.rpc('save_plan_draft', {
          ...common,
          p_plan_id: id,
          p_expected_draft_version: version,
          p_content: document,
        })
      : mode === 'publish'
        ? await session.rpc('publish_nutrition_revision', {
            ...common,
            p_plan_id: id,
            p_expected_draft_version: version,
            p_expected_published_version: published,
          })
        : await session.rpc(
            id
              ? 'version_nutrition_workspace_template'
              : 'create_nutrition_workspace_template',
            {
              ...common,
              p_workspace_id: input.workspaceId,
              p_display_name: input.title.trim(),
              p_document: document,
              p_schema_version: 1,
              ...(id ? { p_template_id: id, p_expected_version: version } : {}),
            },
          );
  if (result.error?.code === '40001' || result.data?.status === 'stale_version')
    return { status: 'stale_version' as const };
  /* Archived since it was opened, or no longer theirs: trying again would never help. */
  if (mode === 'template' && result.error?.code === '42501')
    return { status: 'not_permitted' as const };
  if (result.error) return { status: 'unavailable' as const };
  /* The delivery gate refuses clients without one eligible subscription. */
  if (mode === 'publish' && result.data?.status === 'not_permitted')
    return { status: 'publish_blocked' as const };
  if (mode === 'draft' && Number(result.data) === version + 1)
    return { status: 'ok' as const, version: version + 1 };
  if (
    mode === 'publish' &&
    result.data?.status === 'ok' &&
    Number.isSafeInteger(result.data.revision_number)
  )
    return {
      status: 'ok' as const,
      version: result.data.revision_number as number,
    };
  if (
    mode === 'template' &&
    isUuid(result.data?.template_id) &&
    Number.isSafeInteger(result.data.version)
  )
    return {
      status: 'ok' as const,
      id: result.data.template_id as string,
      version: result.data.version as number,
    };
  return { status: 'unavailable' as const };
}

/** Library search for the picker: the same catalog search the Food Library uses. */
export async function searchNutritionFoods(workspaceId: string, query: string) {
  const actor = await getActor();
  if (
    !actor ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'coaching_work', workspaceId) ||
    typeof query !== 'string' ||
    query.length > 100
  )
    return null;
  return readNutritionLabFoods(undefined, query.trim()).catch(() => null);
}
