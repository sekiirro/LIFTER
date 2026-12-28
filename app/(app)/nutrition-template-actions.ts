'use server';

import { writeNutritionLab } from '../../components/plans/nutrition/nutrition-lab-actions';
import { isUuid } from '../../lib/client-notes/validation';
import { sourceOf, tagsOf } from '../../lib/plan-discovery/ask';
import { coachOf, readRawPlan } from '../../lib/plan-discovery/library.server';
import { copyForReuse } from '../../lib/plan-discovery/reuse';
import type { Goal, Source } from '../../lib/plan-discovery/types';
import {
  assignNutritionDraft,
  retireNutritionTemplate,
} from './food-library/actions';

/** Why something was not done. `stale`: someone else changed it first. `unreadable`: one of its foods is gone. */
export type Refusal = {
  status: 'stale' | 'denied' | 'invalid' | 'archived' | 'unreadable' | 'failed';
};
type Place = { workspaceId: string; templateId: string };

const GOALS: readonly unknown[] = [
  'cut',
  'bulk',
  'maintain',
  'recomp',
] satisfies Goal[];
const refusal = (code: string | undefined): Refusal => ({
  status:
    code === '40001'
      ? 'stale'
      : code === '42501'
        ? 'denied'
        : code === '22023'
          ? 'invalid'
          : code === '55000'
            ? 'archived'
            : 'failed',
});
/** Name, goal and tags, or null when one of them is not acceptable. */
function detailsOf(input: { name: unknown; goal: unknown; tags: unknown }) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const tags = tagsOf(input.tags);
  return name &&
    name.length <= 200 &&
    tags &&
    (input.goal === null || GOALS.includes(input.goal))
    ? { name, goal: input.goal as Goal | null, tags }
    : null;
}

/** The database checks the person, the workspace and the template again in every one of these. */
export async function saveNutritionTemplateDetails(
  input: Place & {
    revision: number;
    name: string;
    goal: Goal | null;
    tags: string[];
  },
): Promise<{ status: 'ok'; revision: number } | Refusal> {
  const details = input && detailsOf(input);
  if (
    !details ||
    !isUuid(input.templateId) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0
  )
    return { status: 'invalid' };
  const coach = await coachOf(input.workspaceId);
  if (!coach) return { status: 'denied' };
  const { data, error } = await coach.session.rpc(
    'set_nutrition_template_details',
    {
      p_workspace_id: input.workspaceId,
      p_template_id: input.templateId,
      p_expected_revision: input.revision,
      p_name: details.name,
      p_goal: details.goal,
      p_tags: details.tags,
    },
  );
  return error ? refusal(error.code) : { status: 'ok', revision: Number(data) };
}

export async function favouriteNutritionTemplate(
  input: Place & { on: boolean },
): Promise<{ status: 'ok' } | Refusal> {
  if (!input || !isUuid(input.templateId) || typeof input.on !== 'boolean')
    return { status: 'invalid' };
  const coach = await coachOf(input.workspaceId);
  if (!coach) return { status: 'denied' };
  const { error } = await coach.session.rpc(
    'set_nutrition_template_favourite',
    {
      p_workspace_id: input.workspaceId,
      p_template_id: input.templateId,
      p_on: input.on,
    },
  );
  return error ? refusal(error.code) : { status: 'ok' };
}

export async function archiveNutritionTemplate(
  input: Place & { version: number; operationKey: string },
): Promise<{ status: 'ok' } | Refusal> {
  const done = await retireNutritionTemplate({
    workspaceId: input?.workspaceId,
    templateId: input?.templateId,
    expectedVersion: input?.version,
    operationKey: input?.operationKey,
  });
  return done.status === 'ok'
    ? { status: 'ok' }
    : {
        status: (
          {
            stale_version: 'stale',
            not_permitted: 'denied',
            invalid_input: 'invalid',
            unavailable: 'failed',
          } as const
        )[done.status],
      };
}

export async function restoreNutritionTemplate(
  input: Place,
): Promise<{ status: 'ok' } | Refusal> {
  if (!input || !isUuid(input.templateId)) return { status: 'invalid' };
  const coach = await coachOf(input.workspaceId);
  if (!coach) return { status: 'denied' };
  const { error } = await coach.session.rpc(
    'restore_nutrition_workspace_template',
    { p_workspace_id: input.workspaceId, p_template_id: input.templateId },
  );
  return error ? refusal(error.code) : { status: 'ok' };
}

/**
 * A new template from a saved plan: a client's, or another template. The browser says only which one. The plan is read,
 * cleaned and checked here, so notes, targets and the client's name cannot come along by mistake.
 */
export async function copyToNutritionTemplate(input: {
  workspaceId: string;
  source: Source;
  plan: string;
  version: number;
  name: string;
  goal: Goal | null;
  tags: string[];
  operationKey: string;
}): Promise<
  | {
      status: 'ok';
      id: string;
      /** False when the template is there but its goal and tags could not be written. */ complete: boolean;
    }
  | Refusal
> {
  const details = input && detailsOf(input);
  const source = sourceOf(input?.source);
  if (
    !details ||
    !source ||
    !isUuid(input.plan) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1
  )
    return { status: 'invalid' };
  const coach = await coachOf(input.workspaceId);
  if (!coach) return { status: 'denied' };
  const from = await readRawPlan(
    coach,
    input.workspaceId,
    source,
    input.plan,
    input.version,
  );
  if (from === 'denied' || from === 'failed') return { status: from };
  if (!from) return { status: 'stale' };
  const document = copyForReuse(from.document, {
    scope: { kind: 'plan' },
    fromClient: source === 'clients',
    clientName: from.entry.client?.name,
  });
  const made = await writeNutritionLab({
    mode: 'template',
    workspaceId: input.workspaceId,
    version: 0,
    published: 0,
    operationKey: input.operationKey,
    title: details.name,
    document,
  });
  if (made.status === 'invalid_input') return { status: 'unreadable' };
  if (made.status !== 'ok' || !('id' in made) || !made.id)
    return { status: made.status === 'not_permitted' ? 'denied' : 'failed' };
  if (!details.goal && !details.tags.length)
    return { status: 'ok', id: made.id, complete: true };
  const { error } = await coach.session.rpc('set_nutrition_template_details', {
    p_workspace_id: input.workspaceId,
    p_template_id: made.id,
    p_expected_revision: 0,
    p_name: details.name,
    p_goal: details.goal,
    p_tags: details.tags,
  });
  // Sent twice, the second one finds the first already written.
  return {
    status: 'ok',
    id: made.id,
    complete: !error || error.code === '40001',
  };
}

/** A draft of their own for one client. The same request sent twice makes one draft and counts as one use. */
export async function assignNutritionTemplate(
  input: Place & { clientId: string; version: number; operationKey: string },
): Promise<{ status: 'ok'; plan: string } | Refusal> {
  const plan = await assignNutritionDraft({
    workspaceId: input?.workspaceId,
    clientId: input?.clientId,
    templateId: input?.templateId,
    version: input?.version,
    operationKey: input?.operationKey,
  });
  if (!plan) return { status: 'failed' };
  await recordNutritionTemplateUse(input);
  return { status: 'ok', plan };
}
/** Nutrition Lab says so when a template was put into a draft there. A count that could not be written never stops the work. */
export async function recordNutritionTemplateUse(
  input: Place & { operationKey: string },
): Promise<void> {
  if (!input || !isUuid(input.templateId) || !isUuid(input.operationKey))
    return;
  const coach = await coachOf(input.workspaceId);
  await coach?.session.rpc('record_nutrition_template_use', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
    p_operation_key: input.operationKey,
  });
}
