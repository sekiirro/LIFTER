import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isUuid } from '../../lib/client-notes/validation';
import { getMessages } from '../../lib/i18n';
import { createSessionClient } from '../../lib/supabase/server';
import { Alert } from '../ui/Alert';
import { readLibrary } from '../workout-planner/exercise-lab/data';
import { readExerciseInfo, readTemplates } from './data';
import { TemplateLab } from './TemplateLab';
import { TemplatesBoard } from './TemplatesBoard';

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** Workspace Owner: Saved Templates, or one template open in Exercise Lab. */
export async function TemplatesPage({
  workspaceId: requested,
  workspaceIds,
  userId,
  locale,
  template,
  selected,
  allowAllWorkspaces = false,
}: {
  /** From the URL; null selects the first workspace by name, as the shell does. */
  workspaceId: string | null;
  workspaceIds: readonly string[];
  userId: string;
  locale: 'en' | 'ar';
  template?: string | string[];
  selected?: string | string[];
  allowAllWorkspaces?: boolean;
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
  const saved = await readTemplates(session, workspaceId);
  if (!saved) return failed;

  if (template !== undefined) {
    const current = saved.templates.find((row) => row.id === template) ?? null;
    if (template !== 'new' && !current) notFound();
    const library = await readLibrary(workspaceId, locale).catch(() => null);
    if (!library) return failed;
    return (
      <TemplateLab
        key={current?.id ?? 'new'}
        workspaceId={workspaceId}
        userId={userId}
        locale={locale}
        template={current}
        others={saved.templates.filter((row) => row.id !== current?.id)}
        library={library}
      />
    );
  }

  const exercises = await readExerciseInfo(session, workspaceId);
  if (!exercises) return failed;
  const initial = one(selected);
  return (
    <TemplatesBoard
      key={workspaceId}
      records={saved.templates}
      exercises={exercises}
      unreadable={saved.unreadable}
      workspaceId={workspaceId}
      workspaceName={
        listed.data.find((row) => row.id === workspaceId)?.name ?? ''
      }
      initialSelected={initial && isUuid(initial) ? initial : null}
      now={new Date().getTime()}
      locale={locale}
    />
  );
}
