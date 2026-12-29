'use server';

/*
 * Reads and writes the new Nutrition Lab needs beside the existing lab actions. Same rules: the actor comes
 * from the session, every id is checked, the database policies decide, nothing is written outside a draft.
 */
import { getActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { isUuid } from '../../../../lib/client-notes/validation';
import { createSessionClient } from '../../../../lib/supabase/server';
import {
  readClientNutritionProfile,
  readCoachPresets,
  readCoachSettings,
  readFoodsSince,
  readLabMemory,
  readPublishReadiness,
} from '../../../../lib/nutrition-lab/server';
import type { Have } from '../../../../lib/nutrition-lab/food-parts';
import type { NutritionSnapshotEntry } from '../../../../lib/plans/nutrition/macros';
import { validateNutritionDocument } from '../../../../lib/plans/nutrition/schema';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/types';
import { unitContextFromEntries } from '../model';
import { readNutritionTemplateFoods } from '../nutrition-lab-reader';
import type { TemplateFacts } from './store';

export type LoadedDoc = {
  doc: NutritionDocumentV1;
  entries: NutritionSnapshotEntry[];
  version: number;
};

async function coach(workspaceId: unknown) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return typeof workspaceId === 'string' &&
    actor &&
    session &&
    isUuid(workspaceId) &&
    authorize(actor, 'coaching_work', workspaceId)
    ? { actor, session }
    : null;
}

/** Everything that is the same for every client of this coach. Of the foods, what this device does not have. */
export async function loadLabResources(workspaceId: string, have: Have) {
  const ok = await coach(workspaceId);
  if (!ok) return null;
  const [foods, memory, settings, presets] = await Promise.all([
    readFoodsSince(have),
    readLabMemory(workspaceId).catch(() => null),
    readCoachSettings(workspaceId),
    readCoachPresets(),
  ]);
  return { person: ok.actor.userId, foods, memory, settings, presets };
}

/** The next piece of a long list of foods. The database decides who is offered what. */
export async function loadMoreFoods(have: Have) {
  return readFoodsSince(have);
}

/** One recorded read of the client's answers. */
export async function loadClientProfile(workspaceId: string, clientId: string) {
  return readClientNutritionProfile(workspaceId, clientId);
}

export async function loadPublishReadiness(planId: string) {
  return readPublishReadiness(planId);
}

/** The draft as it is saved right now, for catching up after someone else edited it. */
export async function loadDraft(
  workspaceId: string,
  planId: string,
): Promise<LoadedDoc | null> {
  const ok = await coach(workspaceId);
  if (!ok || !isUuid(planId)) return null;
  const row = await ok.session
    .from('plan_drafts')
    .select('content,draft_version,plan_roots!inner(plan_kind)')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', planId)
    .eq('plan_roots.plan_kind', 'nutrition')
    .maybeSingle();
  if (row.error || !row.data) return null;
  const doc = row.data.content as NutritionDocumentV1;
  const entries = await readNutritionTemplateFoods([doc]).catch(() => null);
  return entries
    ? { doc, entries, version: Number(row.data.draft_version) }
    : null;
}

/** One published version, exactly as the client received it. */
export async function loadRevision(
  workspaceId: string,
  planId: string,
  revisionId: string,
): Promise<LoadedDoc | null> {
  const ok = await coach(workspaceId);
  if (!ok || !isUuid(planId) || !isUuid(revisionId)) return null;
  const row = await ok.session
    .from('plan_revisions')
    .select('content,revision_number')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', planId)
    .eq('plan_kind', 'nutrition')
    .eq('id', revisionId)
    .maybeSingle();
  if (row.error || !row.data) return null;
  const doc = row.data.content as NutritionDocumentV1;
  const entries = await readNutritionTemplateFoods([doc]).catch(() => null);
  return entries
    ? { doc, entries, version: Number(row.data.revision_number) }
    : null;
}

export type RevisionRow = {
  id: string;
  number: number;
  at: string;
  fromDraft: number;
};

/** The newest first, twenty at a time. `before` asks for the ones older than a version. */
export async function loadRevisions(
  workspaceId: string,
  planId: string,
  before?: number,
): Promise<RevisionRow[] | null> {
  const ok = await coach(workspaceId);
  if (!ok || !isUuid(planId)) return null;
  const older = Number.isSafeInteger(before) && before! > 0 ? before! : null;
  let ask = ok.session
    .from('plan_revisions')
    .select('id,revision_number,published_at,source_draft_version')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', planId);
  if (older !== null) ask = ask.lt('revision_number', older);
  const rows = await ask
    .order('revision_number', { ascending: false })
    .limit(20);
  if (rows.error) return null;
  return (rows.data ?? []).map((row) => ({
    id: row.id as string,
    number: Number(row.revision_number),
    at: String(row.published_at),
    fromDraft: Number(row.source_draft_version),
  }));
}

/* ---- Templates ------------------------------------------------------------------------------------ */

/**
 * A template's food as the lab opens it: under the name it has in the library, and without a target. A target is written for
 * one body, and the owner decided that a template never carries one (2026-12-25).
 */
const templateDoc = (
  document: NutritionDocumentV1,
  name: string,
): NutritionDocumentV1 => ({
  ...document,
  title: { ar: name, en: name },
  dayTypes: document.dayTypes.map((type) => ({ ...type, targets: null })),
});

export type LoadedTemplate = LoadedDoc & { facts: TemplateFacts };
/** The template as it is saved right now, with what is said about it. */
export async function loadTemplate(
  workspaceId: string,
  templateId: string,
): Promise<LoadedTemplate | null> {
  const ok = await coach(workspaceId);
  if (!ok || !isUuid(templateId)) return null;
  const { session, actor } = ok;
  const [row, details, star, uses] = await Promise.all([
    session
      .from('nutrition_workspace_templates')
      .select('display_name,current_version')
      .eq('workspace_id', workspaceId)
      .eq('id', templateId)
      .eq('status', 'active')
      .maybeSingle(),
    session
      .from('nutrition_template_details')
      .select('goal,tags,revision')
      .eq('workspace_id', workspaceId)
      .eq('template_id', templateId)
      .maybeSingle(),
    session
      .from('nutrition_template_favourites')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('template_id', templateId)
      .eq('user_id', actor.userId)
      .maybeSingle(),
    session
      .from('nutrition_template_uses')
      .select('used_at', { count: 'exact' })
      .eq('workspace_id', workspaceId)
      .eq('template_id', templateId)
      .order('used_at', { ascending: false })
      .limit(1),
  ]);
  if (row.error || !row.data || details.error) return null;
  const version = Number(row.data.current_version);
  const food = await readTemplateVersion(session, workspaceId, {
    templateId,
    version,
    name: String(row.data.display_name),
  });
  return (
    food && {
      ...food,
      facts: {
        goal: (details.data?.goal ?? null) as TemplateFacts['goal'],
        tags: (details.data?.tags ?? []) as string[],
        rev: Number(details.data?.revision ?? 0),
        favourite: Boolean(star.data),
        uses: uses.count ?? 0,
        usedAt: (uses.data?.[0]?.used_at as string | undefined) ?? null,
      },
    }
  );
}

async function readTemplateVersion(
  session: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  workspaceId: string,
  ask: { templateId: string; version: number; name: string },
): Promise<LoadedDoc | null> {
  const row = await session
    .from('nutrition_workspace_template_versions')
    .select('document')
    .eq('workspace_id', workspaceId)
    .eq('template_id', ask.templateId)
    .eq('version', ask.version)
    .maybeSingle();
  if (row.error || !row.data) return null;
  const doc = templateDoc(row.data.document as NutritionDocumentV1, ask.name);
  const entries = await readNutritionTemplateFoods([doc], {
    contains: true,
  }).catch(() => null);
  return entries ? { doc, entries, version: ask.version } : null;
}

/** One saved version of a template, exactly as it was. */
export async function loadTemplateVersion(
  workspaceId: string,
  templateId: string,
  version: number,
): Promise<LoadedDoc | null> {
  const ok = await coach(workspaceId);
  if (
    !ok ||
    !isUuid(templateId) ||
    !Number.isSafeInteger(version) ||
    version < 1
  )
    return null;
  return readTemplateVersion(ok.session, workspaceId, {
    templateId,
    version,
    name: '',
  });
}

/** The saves of a template, the newest first, twenty at a time. */
export async function loadTemplateVersions(
  workspaceId: string,
  templateId: string,
  before?: number,
): Promise<RevisionRow[] | null> {
  const ok = await coach(workspaceId);
  if (!ok || !isUuid(templateId)) return null;
  let ask = ok.session
    .from('nutrition_workspace_template_versions')
    .select('version,created_at')
    .eq('workspace_id', workspaceId)
    .eq('template_id', templateId);
  if (Number.isSafeInteger(before) && before! > 0)
    ask = ask.lt('version', before!);
  const rows = await ask.order('version', { ascending: false }).limit(20);
  if (rows.error) return null;
  return (rows.data ?? []).map((row) => ({
    id: String(row.version),
    number: Number(row.version),
    at: String(row.created_at),
    fromDraft: Number(row.version),
  }));
}

/**
 * Puts away a plan the client never got. Nothing is deleted: it is hidden, takes no more writing, and `restoreDraft`
 * brings it back. `version` is the draft as this coach last saw it, so newer work of somebody else is never put away.
 */
export async function discardDraft(input: {
  workspaceId: string;
  planId: string;
  version: number;
}): Promise<{ status: 'ok' | 'stale_version' | 'published' | 'failed' }> {
  const ok = await coach(input?.workspaceId);
  if (!ok || !isUuid(input.planId) || !Number.isSafeInteger(input.version))
    return { status: 'failed' };
  const done = await ok.session.rpc('discard_plan_draft', {
    p_plan_id: input.planId,
    p_expected_draft_version: input.version,
  });
  const status = done.error ? null : (done.data as { status?: string })?.status;
  return status === 'ok' || status === 'stale_version' || status === 'published'
    ? { status }
    : { status: 'failed' };
}
export async function restoreDraft(input: {
  workspaceId: string;
  planId: string;
}): Promise<{ status: 'ok' | 'failed' }> {
  const ok = await coach(input?.workspaceId);
  if (!ok || !isUuid(input.planId)) return { status: 'failed' };
  const done = await ok.session.rpc('restore_plan_draft', {
    p_plan_id: input.planId,
  });
  return !done.error && (done.data as { status?: string })?.status === 'ok'
    ? { status: 'ok' }
    : { status: 'failed' };
}

/** A new draft for this client. The document is checked first; nothing reaches the client. */
export async function createPlan(input: {
  workspaceId: string;
  clientId: string;
  document: unknown;
  operationKey: string;
}): Promise<{ status: 'ok'; id: string } | { status: 'failed' }> {
  const ok = await coach(input?.workspaceId);
  if (!ok || !isUuid(input.clientId) || !isUuid(input.operationKey))
    return { status: 'failed' };
  let document: NutritionDocumentV1;
  try {
    const entries = await readNutritionTemplateFoods([
      input.document as NutritionDocumentV1,
    ]);
    if (!entries) return { status: 'failed' };
    document = validateNutritionDocument(
      input.document,
      unitContextFromEntries(entries),
    );
  } catch {
    return { status: 'failed' };
  }
  const created = await ok.session.rpc('create_plan_draft', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
    p_plan_kind: 'nutrition',
    p_content: document,
    p_operation_key: input.operationKey,
  });
  return !created.error && isUuid(created.data)
    ? { status: 'ok', id: created.data as string }
    : { status: 'failed' };
}
