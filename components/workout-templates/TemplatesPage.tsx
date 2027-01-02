import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isUuid } from '../../lib/client-notes/validation';
import { getMessages } from '../../lib/i18n';
import { createSessionClient } from '../../lib/supabase/server';
import { Alert } from '../ui/Alert';
import {
  readLibrary,
  readWorkoutLabTemplate,
} from '../workout-lab/server/load';
import { WorkoutLab } from '../workout-lab/WorkoutLab';
import type { StoredExercise } from '../workout-lab/data/library';
import { readNames, readTemplates, type SavedTemplate } from './data';
import { YOU, type Rec } from './find/program';
import { Templates } from './Templates';

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** The workspace's saved programs, or one of them open in the Exercise Lab. The same page for a platform owner, a workspace
    owner and a trainer: what each may read and change is decided by the database and by every action again. */
export async function TemplatesPage({
  workspaceId: requested,
  workspaceIds,
  userId,
  locale,
  template,
  allowAllWorkspaces = false,
  namesNobody = false,
}: {
  /** From the URL; null selects the first workspace by name, as the shell does. */
  workspaceId: string | null;
  workspaceIds: readonly string[];
  userId: string;
  locale: 'en' | 'ar';
  template?: string | string[];
  allowAllWorkspaces?: boolean;
  /** A coach: no name is read. Their own templates say so, and of the others nothing is told. */
  namesNobody?: boolean;
}) {
  const m = getMessages(locale);
  if (template !== undefined && template !== 'new' && !isUuid(one(template)))
    notFound();
  const failed = (
    <Alert tone="error" title={m['s99.tpl.loadFailed']}>
      <Link href="/workout-templates">{m['states.retry']}</Link>
    </Alert>
  );
  const session = await createSessionClient();
  if (!session) return failed;
  const baseQuery = session.from('workspaces').select('id,name').order('name');
  const listed = allowAllWorkspaces
    ? await (requested ? baseQuery.eq('id', requested) : baseQuery.limit(50))
    : await baseQuery.in('id', [...workspaceIds]);
  const workspaceId = requested ?? listed.data?.[0]?.id;
  if (listed.error || !workspaceId) return failed;
  const list = (
    read: {
      saved: { templates: SavedTemplate[]; unreadable: number };
      library: StoredExercise[];
      names: ReadonlyMap<string, string>;
    } | null,
  ) => (
    <Templates
      key={workspaceId}
      workspaceId={workspaceId}
      packed={
        read &&
        JSON.stringify(
          read.saved.templates.map(({ createdBy, updatedAt, ...x }): Rec => ({
            ...x,
            savedAt: updatedAt,
            by: namesNobody
              ? createdBy === userId
                ? YOU
                : null
              : (read.names.get(createdBy) ?? null),
          })),
        )
      }
      library={read?.library ?? []}
      unreadable={read?.saved.unreadable ?? 0}
      me={namesNobody ? YOU : (read?.names.get(userId) ?? null)}
      person={userId}
      now={new Date().getTime()}
      locale={locale}
      sharing={allowAllWorkspaces}
    />
  );
  const saved = await readTemplates(session, workspaceId);
  if (!saved) return template === undefined ? list(null) : failed;

  if (template !== undefined) {
    const current = saved.templates.find((row) => row.id === template) ?? null;
    if (template !== 'new' && !current) notFound();
    const data = await readWorkoutLabTemplate(
      session,
      workspaceId,
      current?.id ?? null,
      saved.templates,
    );
    if (!data) return failed;
    return (
      <WorkoutLab
        key={`${current?.id ?? 'new'}:${locale}`}
        locale={locale}
        home={`/workout-templates?workspace=${encodeURIComponent(workspaceId)}${current ? `&selected=${current.id}` : ''}`}
        init={{ template: true, workspaceId, userId, data }}
      />
    );
  }

  const [library, names] = await Promise.all([
    readLibrary(
      session,
      workspaceId,
      saved.templates.map((x) => x.document),
    ),
    namesNobody
      ? new Map<string, string>()
      : readNames(session, [
          userId,
          ...saved.templates.map((x) => x.createdBy),
        ]),
  ]);
  if (!library) return list(null);
  return list({ saved, library, names });
}
