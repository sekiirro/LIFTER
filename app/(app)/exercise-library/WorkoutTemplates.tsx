import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert } from '../../../components/ui/Alert';
import { EmptyState } from '../../../components/ui/States';
import { WorkoutLab } from '../../../components/workout-planner/WorkoutLab';
import { readWorkoutLabExercises } from '../../../components/workout-planner/workout-lab-catalog';
import { isUuid } from '../../../lib/client-notes/validation';
import { getMessages } from '../../../lib/i18n';
import { createSessionClient } from '../../../lib/supabase/server';
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
} from '../../../lib/workout-planner/document';
import { ChevronRight, ClipboardList } from 'lucide-react';
import { buttonVariants } from '../../../components/ds/Button';
import { StatusPill } from '../../../components/ds/StatusPill';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../../../components/ui/Item';

export async function WorkoutTemplates({
  workspaceId,
  template,
  locale,
}: {
  workspaceId: string;
  template?: string | string[];
  locale: 'en' | 'ar';
}) {
  const m = getMessages(locale);
  const href = `/exercise-library?tab=templates&workspace=${workspaceId}`;
  const session = await createSessionClient();
  const failed = (
    <Alert tone="error" title={m['states.error.title']}>
      <a href={href}>{m['states.retry']}</a>
    </Alert>
  );
  if (!session) return failed;
  if (template !== undefined && template !== 'new' && !isUuid(template))
    notFound();
  const listing = await session
    .from('workout_workspace_templates')
    .select('id,current_version,lifecycle_state')
    .eq('workspace_id', workspaceId)
    .eq('lifecycle_state', 'active')
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(50);
  if (listing.error) return failed;
  const ids = listing.data.map((row) => row.id);
  const versions = ids.length
    ? await session
        .from('workout_workspace_template_versions')
        .select('template_id,version,title')
        .eq('workspace_id', workspaceId)
        .in('template_id', ids)
        .order('version', { ascending: false })
    : null;
  if (versions?.error) return failed;
  const current = new Map(
    listing.data.map((row) => [row.id, row.current_version]),
  );
  const rows =
    versions?.data.filter(
      (row) => current.get(row.template_id) === row.version,
    ) ?? [];
  const existing = rows.find((row) => row.template_id === template);
  if (template && template !== 'new' && !existing) notFound();
  const [saved, exercises] = await Promise.all([
    existing
      ? session
          .from('workout_workspace_template_versions')
          .select('document')
          .eq('workspace_id', workspaceId)
          .eq('template_id', existing.template_id)
          .eq('version', existing.version)
          .maybeSingle()
      : null,
    template ? readWorkoutLabExercises(workspaceId, locale) : null,
  ]);
  if (existing && (!saved?.data || saved.error)) return failed;
  let document: WorkoutDocumentV1;
  try {
    document = saved?.data
      ? parseWorkoutDocumentV1(saved.data.document)
      : { schema_version: 1, days: [] };
  } catch {
    return failed;
  }
  return (
    <section
      aria-label={m['staff.clientDetails.workoutTemplates']}
      className="grid min-w-0 gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-headline text-label">
          {m[template ? 'staff.clientDetails.workout' : 'templates.listTitle']}
        </h2>
        {template ? (
          <Link
            href={href}
            className={buttonVariants({ variant: 'gray', size: 'md' })}
          >
            {m['staff.clientDetails.workoutTemplates']}
          </Link>
        ) : rows.length ? (
          <Link
            href={`${href}&template=new`}
            className={buttonVariants({ variant: 'filled', size: 'md' })}
          >
            {m['templates.createWorkspace']}
          </Link>
        ) : null}
      </div>
      {template ? (
        <WorkoutLab
          initial={document}
          exercises={exercises}
          locale={locale}
          mode={{
            kind: 'template',
            workspaceId,
            id: existing?.template_id,
            version: existing?.version,
            title: existing?.title,
          }}
        />
      ) : rows.length ? (
        <ItemGroup aria-label={m['templates.listTitle']}>
          {rows.map((row) => (
            <li key={row.template_id} data-template-id={row.template_id}>
              <Item
                asChild
                className="rounded-xl px-2 py-3 hover:bg-fill-quaternary/60"
              >
                <Link href={`${href}&template=${row.template_id}`}>
                  <ItemMedia variant="icon" aria-hidden>
                    <ClipboardList />
                  </ItemMedia>
                  <ItemContent className="basis-0">
                    <ItemTitle>
                      <bdi className="[overflow-wrap:anywhere]">
                        {row.title}
                      </bdi>
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions className="shrink-0 gap-2">
                    <StatusPill tone="gray">
                      {m['templates.version']} <bdi>{row.version}</bdi>
                    </StatusPill>
                    <ChevronRight
                      aria-hidden
                      className="size-4 text-label-secondary rtl:-scale-x-100"
                    />
                  </ItemActions>
                </Link>
              </Item>
            </li>
          ))}
        </ItemGroup>
      ) : (
        <EmptyState
          title={m['templates.empty.title']}
          description={m['templates.empty.description']}
        >
          <Link
            href={`${href}&template=new`}
            className={buttonVariants({ variant: 'filled', size: 'lg' })}
          >
            {m['templates.createWorkspace']}
          </Link>
        </EmptyState>
      )}
    </section>
  );
}
