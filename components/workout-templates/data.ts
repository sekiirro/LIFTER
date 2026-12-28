/* Server loader for Saved Templates. All reads run under the caller's session (RLS). */
import 'server-only';
import { createSessionClient } from '../../lib/supabase/server';
import { parseWorkoutDocumentV1 } from '../../lib/workout-planner/document';
import type { TemplateRecord } from './model';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
export type SavedTemplate = TemplateRecord & { createdBy: string };

const PAGE = 500;
const BATCH = 40;
/** Reads that run beside each other: many templates arrive sooner, and the database is not flooded. */
const BESIDE = 5;

/** Every active template at its current version, or null when unreadable. */
export async function readTemplates(
  session: Session,
  workspaceId: string,
): Promise<{ templates: SavedTemplate[]; unreadable: number } | null> {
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
  const batches = Array.from(
    { length: Math.ceil(roots.length / BATCH) },
    (_, i) => roots.slice(i * BATCH, (i + 1) * BATCH),
  );
  const templates: SavedTemplate[] = [];
  let unreadable = 0;
  for (let at = 0; at < batches.length; at += BESIDE) {
    const answers = await Promise.all(
      batches.slice(at, at + BESIDE).map((wanted) =>
        session
          .from('workout_workspace_template_versions')
          .select('template_id,version,title,document,created_at,created_by')
          .eq('workspace_id', workspaceId)
          .or(
            wanted
              .map(
                (r) =>
                  `and(template_id.eq.${r.id},version.eq.${r.current_version})`,
              )
              .join(','),
          ),
      ),
    );
    for (const { data, error } of answers) {
      if (error || !data) return null;
      for (const row of data) {
        try {
          templates.push({
            id: row.template_id,
            version: row.version,
            title: row.title,
            updatedAt: row.created_at,
            createdBy: row.created_by,
            document: parseWorkoutDocumentV1(row.document),
          });
        } catch {
          unreadable += 1;
        }
      }
    }
  }
  return { templates, unreadable };
}

/** Names of the people who saved them, as far as this person may read names. One that is missing is left out, not guessed. */
export async function readNames(
  session: Session,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)];
  const names = new Map<string, string>();
  for (let from = 0; from < wanted.length; from += 200) {
    const { data, error } = await session.rpc('get_staff_display_names', {
      p_target_user_ids: wanted.slice(from, from + 200),
    });
    if (error || !Array.isArray(data)) continue;
    for (const row of data as {
      user_id: string;
      display_name: string | null;
    }[])
      if (row.display_name?.trim())
        names.set(row.user_id, row.display_name.trim());
  }
  return names;
}
