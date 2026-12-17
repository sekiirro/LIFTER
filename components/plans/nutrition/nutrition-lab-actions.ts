'use server';

import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';
import { readNutritionLabFoods } from './nutrition-lab-reader';
import {
  daySlots,
  snapshotMapFromEntries,
  unitContextFromEntries,
} from './model';
import { computeDocumentValues } from '../../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';
import { validateNutritionDocument } from '../../../lib/plans/nutrition/schema';

export async function writeNutritionLab(input: {
  mode: 'draft' | 'publish' | 'template';
  workspaceId: string;
  id?: string;
  version: number;
  published: number;
  operationKey: string;
  title: string;
  document: unknown;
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
    return { status: 'not_permitted' as const };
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
      .select('id')
      .eq('id', id)
      .eq('workspace_id', input.workspaceId)
      .eq('plan_kind', 'nutrition')
      .maybeSingle();
    if (!root.data || root.error) return { status: 'not_permitted' as const };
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

/** Read-only summary of one immutable published revision. */
export async function previewNutritionRevision(
  planId: string,
  revisionId: string,
) {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !client || !isUuid(planId) || !isUuid(revisionId)) return null;
  const root = await client
    .from('plan_roots')
    .select('workspace_id')
    .eq('id', planId)
    .eq('plan_kind', 'nutrition')
    .maybeSingle();
  const workspaceId = root.data?.workspace_id;
  if (!isUuid(workspaceId) || !authorize(actor, 'coaching_work', workspaceId))
    return null;
  const revision = await client
    .from('plan_revisions')
    .select('content')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', planId)
    .eq('id', revisionId)
    .maybeSingle();
  if (!revision.data || revision.error) return null;
  const document = revision.data.content as NutritionDocumentV1;
  const foods = await readNutritionLabFoods(document).catch(() => null);
  if (!foods) return null;
  const values = computeDocumentValues(document, snapshotMapFromEntries(foods));
  return daySlots(document).map((day) => ({
    name: day.dayType?.name ?? { ar: '', en: '' },
    kcal: values.days[String(day.dayIndex)]?.kcal ?? '0',
    meals: day.meals.map((meal) => ({
      name: meal.name,
      kcal: values.meals[meal.id]?.kcal ?? '0',
      items: meal.items.length,
    })),
  }));
}

export type NutritionTemplateSummary = {
  kind: 'workspace' | 'global';
  id: string;
  version: number;
  name: { ar?: string; en?: string };
  structure: string;
  cycles: number;
  meals: number;
  items: number;
};

function summarise(document: NutritionDocumentV1) {
  const slots = daySlots(document);
  const meals = slots.flatMap((slot) => slot.meals);
  return {
    structure: document.structure,
    cycles: slots.length,
    meals: meals.length,
    items: meals.reduce((sum, meal) => sum + meal.items.length, 0),
  };
}

/** Active templates the signed-in coach may load: this workspace's, plus global ones for platform owners (RLS). */
export async function listNutritionTemplates(
  workspaceId: string,
): Promise<NutritionTemplateSummary[] | null> {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !client ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'coaching_work', workspaceId)
  )
    return null;
  const [workspace, global] = await Promise.all([
    client
      .from('nutrition_workspace_templates')
      .select('id,display_name,current_version')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('display_name')
      .limit(100),
    client
      .from('nutrition_global_templates')
      .select('id,current_version')
      .eq('status', 'active')
      .limit(100),
  ]);
  if (workspace.error) return null;
  const out: NutritionTemplateSummary[] = [];
  const wsRows = workspace.data ?? [];
  if (wsRows.length) {
    const versions = await client
      .from('nutrition_workspace_template_versions')
      .select('template_id,version,document')
      .eq('workspace_id', workspaceId)
      .in(
        'template_id',
        wsRows.map((row) => row.id),
      );
    if (versions.error) return null;
    for (const row of wsRows) {
      const found = versions.data?.find(
        (v) =>
          v.template_id === row.id &&
          Number(v.version) === Number(row.current_version),
      );
      if (!found) continue;
      out.push({
        kind: 'workspace',
        id: row.id,
        version: Number(row.current_version),
        name: { ar: row.display_name, en: row.display_name },
        ...summarise(found.document as NutritionDocumentV1),
      });
    }
  }
  const globalRows = global.error ? [] : (global.data ?? []);
  if (globalRows.length) {
    const versions = await client
      .from('nutrition_global_template_versions')
      .select('template_id,version,document')
      .in(
        'template_id',
        globalRows.map((row) => row.id),
      );
    for (const row of globalRows) {
      const found = versions.data?.find(
        (v) =>
          v.template_id === row.id &&
          Number(v.version) === Number(row.current_version),
      );
      if (!found) continue;
      const document = found.document as NutritionDocumentV1;
      out.push({
        kind: 'global',
        id: row.id,
        version: Number(row.current_version),
        name: document.title ?? { ar: '', en: '' },
        ...summarise(document),
      });
    }
  }
  return out;
}

/** Per-day nutrition of one template version, computed with the same engine as plans. */
export async function previewNutritionTemplate(
  workspaceId: string,
  kind: 'workspace' | 'global',
  id: string,
  version: number,
) {
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !client ||
    !isUuid(workspaceId) ||
    !isUuid(id) ||
    !Number.isSafeInteger(version) ||
    !authorize(actor, 'coaching_work', workspaceId)
  )
    return null;
  const row =
    kind === 'workspace'
      ? await client
          .from('nutrition_workspace_template_versions')
          .select('document')
          .eq('workspace_id', workspaceId)
          .eq('template_id', id)
          .eq('version', version)
          .maybeSingle()
      : await client
          .from('nutrition_global_template_versions')
          .select('document')
          .eq('template_id', id)
          .eq('version', version)
          .maybeSingle();
  if (!row.data || row.error) return null;
  const document = row.data.document as NutritionDocumentV1;
  const foods = await readNutritionLabFoods(document).catch(() => null);
  if (!foods) return null;
  const values = computeDocumentValues(document, snapshotMapFromEntries(foods));
  return daySlots(document).map((day) => ({
    name: day.dayType?.name ?? { ar: '', en: '' },
    kcal: values.days[String(day.dayIndex)]?.kcal ?? '0',
    protein: values.days[String(day.dayIndex)]?.protein ?? '0',
    carbs: values.days[String(day.dayIndex)]?.carbs ?? '0',
    fat: values.days[String(day.dayIndex)]?.fat ?? '0',
    meals: day.meals.length,
  }));
}
