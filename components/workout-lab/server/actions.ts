'use server';

import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
} from '../../../lib/workout-planner/document';
import type { WorkoutExportPayload } from '../../../lib/workout-planner/export-payload';
import { loadAuthorizedWorkoutExportPayload } from '../../../lib/workout-planner/export-reader';
import { own, type Own, type OwnReply } from '../../../lib/workout-lab/account';
import { parsed, rows } from './load';

async function coach(workspaceId: string) {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return actor &&
    session &&
    isUuid(workspaceId) &&
    authorize(actor, 'coaching_work', workspaceId)
    ? { actor, session }
    : null;
}

/** What a plan is called, where it stands among the client's others, and whether it is put away. */
export async function setLabPlanLabel(input: {
  workspaceId: string;
  planId: string;
  title: string;
  position: number | null;
  archived: boolean;
  removed: boolean;
}): Promise<{ status: string }> {
  const who = await coach(input?.workspaceId);
  if (!who) return { status: 'not_permitted' };
  if (
    !isUuid(input.planId) ||
    typeof input.title !== 'string' ||
    input.title.trim().length > 120
  )
    return { status: 'invalid' };
  const { error } = await who.session.rpc('set_workout_plan_label', {
    p_workspace_id: input.workspaceId,
    p_plan_id: input.planId,
    p_title: input.title,
    p_position: input.position,
    p_archived: input.archived,
    p_removed: input.removed,
  });
  return { status: error ? 'unavailable' : 'ok' };
}

/** A plan's place on the server, with its first content. The same key again gives the same plan, never a second one. */
export async function createWorkoutLabPlan(input: {
  workspaceId: string;
  clientId: string;
  title: string;
  document: unknown;
  key: string;
}): Promise<{ status: string; planId?: string; version?: number }> {
  const who = await coach(input?.workspaceId);
  if (!who) return { status: 'not_permitted' };
  if (!isUuid(input.clientId) || !isUuid(input.key))
    return { status: 'invalid_input' };
  let document: WorkoutDocumentV1;
  try {
    document = parseWorkoutDocumentV1(input.document);
  } catch {
    return { status: 'invalid_document' };
  }
  const made = await who.session.rpc('create_plan_draft', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
    p_plan_kind: 'workout',
    p_content: document,
    p_operation_key: input.key,
  });
  if (made.error || !isUuid(made.data)) return { status: 'unavailable' };
  const title =
    typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  if (title)
    await setLabPlanLabel({
      workspaceId: input.workspaceId,
      planId: made.data,
      title,
      position: null,
      archived: false,
      removed: false,
    });
  return { status: 'ok', planId: made.data, version: 1 };
}

export type BeyondPlan = {
  id: string;
  kind: 'template' | 'other';
  name: { ar: string; en: string };
  whose: string;
  at: string;
  /** This coach published it. */ mine: boolean;
  document: WorkoutDocumentV1;
};
/** Where else a plan can come from: the workspace's templates, and what its other clients have now. */
export async function readWorkoutLabBeyond(input: {
  workspaceId: string;
  /** null while a template is open: it is nobody's, and it has the other templates already. */
  clientId: string | null;
}): Promise<BeyondPlan[] | null> {
  const who = await coach(input?.workspaceId);
  if (!who || (input.clientId !== null && !isUuid(input.clientId))) return null;
  const { session, actor } = who,
    { workspaceId, clientId } = input;
  const [templates, latest] = await Promise.all([
    clientId === null
      ? { data: [], error: null }
      : session
          .from('workout_workspace_templates')
          .select('id,lifecycle_state,current_version,retired_at,updated_at')
          .eq('workspace_id', workspaceId)
          .eq('lifecycle_state', 'active')
          .is('retired_at', null)
          .order('updated_at', { ascending: false })
          .limit(30),
    session
      .from('plan_revisions')
      .select('id,plan_id,revision_number,published_at,authored_by')
      .eq('workspace_id', workspaceId)
      .eq('plan_kind', 'workout')
      .order('published_at', { ascending: false })
      .limit(60),
  ]);
  if (templates.error && latest.error) return null;
  const list = rows(templates.data),
    newest = new Map<string, Record<string, unknown>>();
  for (const r of rows(latest.data))
    if (!newest.has(String(r.plan_id))) newest.set(String(r.plan_id), r);
  const [versions, roots, labels, borrowed] = await Promise.all([
    list.length
      ? session
          .from('workout_workspace_template_versions')
          .select('template_id,version,title,document')
          .eq('workspace_id', workspaceId)
          .in(
            'template_id',
            list.map((t) => t.id as string),
          )
      : null,
    newest.size
      ? session
          .from('plan_roots')
          .select('id,client_id')
          .eq('workspace_id', workspaceId)
          .is('discarded_at', null)
          .in('id', [...newest.keys()])
      : null,
    newest.size
      ? session
          .from('workout_plan_labels')
          .select('plan_id,title')
          .eq('workspace_id', workspaceId)
          .in('plan_id', [...newest.keys()])
      : null,
    /* Another client's plan is only ever read without what was written to them: the database takes it out. */
    newest.size
      ? session.rpc('workout_plans_to_borrow', {
          p_workspace_id: workspaceId,
          p_revision_ids: [...newest.values()].map((r) => String(r.id)),
        })
      : null,
  ]);
  const plans = (borrowed?.data ?? {}) as Record<string, unknown>;
  const called = new Map(
    rows(labels?.data).map((r) => [String(r.plan_id), String(r.title ?? '')]),
  );
  const owner = new Map(
    rows(roots?.data).map((r) => [String(r.id), String(r.client_id)]),
  );
  const people = [...new Set(owner.values())];
  const names = people.length
    ? await session.rpc('nutrition_client_names', {
        p_workspace_id: workspaceId,
        p_client_ids: people,
      })
    : null;
  const nameOf = new Map(
    rows(names?.data).map((r) => [String(r.client_id), String(r.name ?? '')]),
  );
  const title = (v: unknown) => {
    const t = (v ?? {}) as { ar?: unknown; en?: unknown };
    const ar = typeof v === 'string' ? v : typeof t.ar === 'string' ? t.ar : '',
      en = typeof v === 'string' ? v : typeof t.en === 'string' ? t.en : '';
    return { ar: ar || en, en: en || ar };
  };
  return [
    ...list.flatMap((t): BeyondPlan[] => {
      const v = rows(versions?.data).find(
          (x) =>
            x.template_id === t.id &&
            Number(x.version) === Number(t.current_version),
        ),
        document = v && parsed(v.document);
      return document && document.days.length
        ? [
            {
              id: String(t.id),
              kind: 'template',
              name: title(v.title),
              whose: '',
              at: String(t.updated_at),
              mine: false,
              document,
            },
          ]
        : [];
    }),
    ...[...newest.values()].flatMap((r): BeyondPlan[] => {
      const client = owner.get(String(r.plan_id)),
        name = client && nameOf.get(client),
        document = parsed(plans[String(r.id)]);
      /* This client's own plans are on the page already; they still count for the coach's usual numbers. */
      return client && name !== undefined && document && document.days.length
        ? [
            {
              id: String(r.id),
              kind: 'other',
              name: title(called.get(String(r.plan_id)) ?? ''),
              whose: client === clientId ? '' : name || '—',
              at: String(r.published_at),
              mine: r.authored_by === actor.userId,
              document,
            },
          ]
        : [];
    }),
  ];
}

/** The published version as the Excel file needs it. The export is recorded like every other one. */
export async function readWorkoutLabExcel(input: {
  revisionId: string;
  locale: 'ar' | 'en';
}): Promise<WorkoutExportPayload | null> {
  if (!isUuid(input?.revisionId)) return null;
  const result = await loadAuthorizedWorkoutExportPayload({
    revisionId: input.revisionId,
    locale: input.locale === 'en' ? 'en' : 'ar',
    format: 'excel',
  });
  return result.ok ? result.payload : null;
}

/** Keeps the signed-in coach's own keys, numbers and likes. Somebody who saved in between is never written over. */
export async function saveWorkoutLabOwn(
  mine: Own,
  version: number,
): Promise<OwnReply> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session || !Number.isSafeInteger(version) || version < 0)
    return { status: 'failed' };
  const { data, error } = await session.rpc('save_coach_workout_lab_settings', {
    p_settings: own(mine),
    p_expected_version: version,
  });
  const at = Number(data?.version) || 0;
  if (error || !data) return { status: 'failed' };
  if (data.status === 'ok') return { status: 'ok', version: at };
  return data.status === 'stale_version'
    ? { status: 'stale', version: at, own: own(data.settings) }
    : { status: 'failed' };
}
