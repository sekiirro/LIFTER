/* Server loader for Saved Templates. All reads run under the caller's session (RLS). */
import 'server-only';
import { createSessionClient } from '../../lib/supabase/server';
import { parseWorkoutDocumentV1 } from '../../lib/workout-planner/document';
import type { ExerciseInfo, TemplateRecord } from './model';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

const PAGE = 500;
const BATCH = 40;

/** Every active template at its current version, or null when unreadable. */
export async function readTemplates(
  session: Session,
  workspaceId: string,
): Promise<{ templates: TemplateRecord[]; unreadable: number } | null> {
  const roots: { id: string; current_version: number }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await session
      .from('workout_workspace_templates')
      .select('id,current_version')
      .eq('workspace_id', workspaceId)
      .eq('lifecycle_state', 'active')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error || !data) return null;
    roots.push(...data);
    if (data.length < PAGE) break;
  }
  const templates: TemplateRecord[] = [];
  let unreadable = 0;
  for (let from = 0; from < roots.length; from += BATCH) {
    const wanted = roots.slice(from, from + BATCH);
    const { data, error } = await session
      .from('workout_workspace_template_versions')
      .select('template_id,version,title,document,created_at')
      .eq('workspace_id', workspaceId)
      .or(
        wanted
          .map(
            (r) =>
              `and(template_id.eq.${r.id},version.eq.${r.current_version})`,
          )
          .join(','),
      );
    if (error || !data) return null;
    for (const row of data) {
      try {
        templates.push({
          id: row.template_id,
          version: row.version,
          title: row.title,
          updatedAt: row.created_at,
          document: parseWorkoutDocumentV1(row.document),
        });
      } catch {
        unreadable += 1;
      }
    }
  }
  return { templates, unreadable };
}

/** Names and primary muscle of every exercise visible to the workspace. */
export async function readExerciseInfo(session: Session, workspaceId: string) {
  const { data, error } = await session.rpc('workspace_exercise_index', {
    p_workspace_id: workspaceId,
  });
  if (error || !Array.isArray(data)) return null;
  return Object.fromEntries(
    (data as (ExerciseInfo & { id: string })[]).map((row) => [
      row.id,
      { nameEn: row.nameEn, nameAr: row.nameAr, primary: row.primary },
    ]),
  ) as Record<string, ExerciseInfo>;
}
