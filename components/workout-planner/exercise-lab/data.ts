/* Server loader for the Exercise Lab. All reads run under the caller's session (RLS). */
import 'server-only';
import { workspaceLibrary } from '../../../lib/catalog/server';
import type { createSessionClient } from '../../../lib/supabase/server';
import {
  parseWorkoutDocumentV1,
  parseWorkoutReference,
  type WorkoutDocumentV1,
} from '../../../lib/workout-planner/document';
import type { LabLibraryEntry } from './model';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

export type LabSubmission = {
  id: string;
  title: string;
  submittedAt: string;
  corrected: boolean;
  questions: { id: string; label: string; options: Record<string, string> }[];
};

export type LabPlanData = {
  id: string;
  title: string;
  createdAt: string;
  editedAt: string;
  position: number | null;
  archived: boolean;
  delivered: boolean;
  version: number;
  document: WorkoutDocumentV1;
  revisions: {
    number: number;
    publishedAt: string;
    printHref: string;
    document: WorkoutDocumentV1;
  }[];
};

export type LabTemplate = {
  id: string;
  title: string;
  document: WorkoutDocumentV1;
};

export type ExerciseLabData = {
  clientName: string;
  plans: LabPlanData[];
  library: LabLibraryEntry[];
  /** null = could not be read (distinct from "none saved"). */
  templates: LabTemplate[] | null;
  /** null = could not be read (distinct from "none submitted"). */
  submissions: LabSubmission[] | null;
};

function parsed(content: unknown) {
  try {
    return parseWorkoutDocumentV1(content);
  } catch {
    return null;
  }
}

export async function readLibrary(workspaceId: string, locale: 'en' | 'ar') {
  const entries: LabLibraryEntry[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const result = await workspaceLibrary({
      workspaceId,
      query: '',
      limit: 50,
      cursor,
    });
    if (result.status !== 'ok' || !Array.isArray(result.data)) break;
    for (const row of result.data) {
      const payload = row?.result_payload ?? {};
      const field = (key: string) =>
        payload.effective_fields?.[key]?.value ?? payload[key];
      const names = payload.effective_fields?.name?.value ?? payload;
      const name = names?.[`name_${locale}`] || names?.name_en;
      if (typeof name !== 'string') continue;
      try {
        const ref = parseWorkoutReference(
          row.result_kind === 'private'
            ? {
                source: 'workspace_private',
                identity_id: row.result_id,
                version: row.result_version,
                workspace_id: workspaceId,
              }
            : {
                source: 'global',
                identity_id: row.result_id,
                version: row.result_version,
                ...(Number.isInteger(payload.override_version) &&
                payload.override_version > 0
                  ? {
                      overrideVersion: payload.override_version,
                      overrideWorkspaceId: workspaceId,
                    }
                  : {}),
              },
        );
        const video = field('video_url');
        const cues = field('notes') || field('description');
        const equip = field('equipment_codes');
        entries.push({
          id: row.result_id,
          name,
          ref,
          muscle: String(field('primary_muscle_code') ?? ''),
          equip: Array.isArray(equip) ? equip.map(String) : [],
          video:
            typeof video === 'string' && /^https:\/\//.test(video)
              ? video
              : null,
          cues: typeof cues === 'string' ? cues : null,
        });
      } catch {
        /* skip an unreadable catalog row */
      }
    }
    cursor =
      result.data.length === 50 ? result.data.at(-1)?.result_cursor : undefined;
    if (!cursor) break;
  }
  return entries;
}

function localized(value: unknown, locale: 'en' | 'ar'): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return localized(v[locale] ?? v.en ?? v.ar, locale);
  }
  return null;
}

function questionsOf(snapshot: unknown, locale: 'en' | 'ar') {
  const list = (snapshot as { questions?: unknown[] } | null)?.questions;
  return (Array.isArray(list) ? list : []).flatMap((raw) => {
    const q = raw as Record<string, unknown>;
    if (typeof q?.id !== 'string') return [];
    const options: Record<string, string> = {};
    for (const o of Array.isArray(q.options) ? q.options : []) {
      const opt = o as Record<string, unknown>;
      const key = String(opt?.id ?? opt?.value ?? '');
      const label = localized(opt?.label, locale);
      if (key && label) options[key] = label;
    }
    return [
      {
        id: q.id,
        label: localized(q.label, locale) ?? localized(q.title, locale) ?? q.id,
        options,
      },
    ];
  });
}

export async function readExerciseLab(
  session: Session,
  target: { workspaceId: string; clientId: string; clientName: string },
  locale: 'en' | 'ar',
): Promise<ExerciseLabData | null> {
  const { workspaceId, clientId } = target;
  const roots = await session
    .from('plan_roots')
    .select('id,created_at')
    .eq('workspace_id', workspaceId)
    .eq('client_id', clientId)
    .eq('plan_kind', 'workout')
    .order('created_at', { ascending: false })
    .limit(50);
  if (roots.error || !roots.data) return null;
  const ids = roots.data.map((row) => row.id as string);
  const scoped = (table: string, columns: string) =>
    session
      .from(table)
      .select(columns)
      .eq('workspace_id', workspaceId)
      .in('plan_id', ids);
  const [
    drafts,
    revisions,
    labels,
    deliveries,
    library,
    templates,
    submissions,
  ] = await Promise.all([
    scoped('plan_drafts', 'plan_id,content,draft_version,updated_at'),
    scoped(
      'plan_revisions',
      'id,plan_id,revision_number,published_at,content',
    ).order('revision_number', { ascending: false }),
    scoped(
      'workout_plan_labels',
      'plan_id,title,position,archived_at,removed_at',
    ),
    scoped('plan_deliveries', 'plan_id,revision_id'),
    readLibrary(workspaceId, locale),
    session
      .from('workout_workspace_templates')
      // Column-level grants only: `*` would include ungranted provenance columns.
      .select('id,lifecycle_state,current_version,retired_at')
      .eq('workspace_id', workspaceId)
      .limit(30),
    session.rpc('list_client_form_submissions', {
      p_workspace_id: workspaceId,
      p_client_id: clientId,
    }),
  ]);
  if (drafts.error || revisions.error || labels.error) return null;
  type Row = Record<string, unknown>;
  const rows = (data: unknown) => (data ?? []) as Row[];
  const delivered = new Set(rows(deliveries.data).map((r) => r.plan_id));
  const plans = roots.data.flatMap((root): LabPlanData[] => {
    const draft = rows(drafts.data).find((r) => r.plan_id === root.id);
    const label = rows(labels.data).find((r) => r.plan_id === root.id);
    const document = draft && parsed(draft.content);
    // An unreadable draft is left out rather than shown empty and overwritten.
    if (!draft || !document || label?.removed_at) return [];
    return [
      {
        id: root.id as string,
        title: String(label?.title ?? ''),
        createdAt: String(root.created_at),
        editedAt: String(draft.updated_at),
        position: typeof label?.position === 'number' ? label.position : null,
        archived: Boolean(label?.archived_at),
        delivered: delivered.has(root.id),
        version: Number(draft.draft_version),
        document,
        revisions: rows(revisions.data)
          .filter((r) => r.plan_id === root.id)
          .slice(0, 20)
          .flatMap((r) => {
            const content = parsed(r.content);
            return content
              ? [
                  {
                    number: Number(r.revision_number),
                    publishedAt: String(r.published_at),
                    printHref: `/workouts/print?revision=${String(r.id)}&locale=${locale}`,
                    document: content,
                  },
                ]
              : [];
          }),
      },
    ];
  });
  const templateRows = rows(templates.data);
  const versions =
    templateRows.length && !templates.error
      ? await session
          .from('workout_workspace_template_versions')
          .select('template_id,version,title,document')
          .eq('workspace_id', workspaceId)
          .in(
            'template_id',
            templateRows.map((t) => t.id as string),
          )
          .order('version', { ascending: false })
      : null;
  return {
    clientName: target.clientName,
    plans,
    library,
    templates:
      templates.error || versions?.error
        ? null
        : templateRows.flatMap((template): LabTemplate[] => {
            if (template.retired_at || template.lifecycle_state !== 'active')
              return [];
            const version = rows(versions?.data).find(
              (v) => v.template_id === template.id,
            );
            const document = version && parsed(version.document);
            const title = localized(version?.title, locale);
            return document && title
              ? [{ id: String(template.id), title, document }]
              : [];
          }),
    submissions: submissions.error
      ? null
      : rows(submissions.data).map((row) => ({
          id: String(row.assignment_id),
          title: String(row.form_name),
          submittedAt: String(row.submitted_at),
          corrected: Boolean(row.corrected),
          questions: questionsOf(row.version_snapshot, locale),
        })),
  };
}
