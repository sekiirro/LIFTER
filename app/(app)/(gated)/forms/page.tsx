import { notFound, redirect } from 'next/navigation';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { loadFormsStudio } from '../../forms/loadFormsStudio';

export default async function FormsStaffPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
    view?: string | string[];
    form?: string | string[];
    client?: string | string[];
  }>;
}) {
  const actor = await requireCachedActor();
  const { workspace, tab, view, form, client } = await searchParams;
  // Trainers have one Forms surface, inside their own portal.
  if (actor.role === 'trainer') {
    const query = new URLSearchParams();
    for (const id of [workspace ?? []].flat()) query.append('workspace', id);
    if (tab === 'rules') query.set('tab', 'rules');
    for (const [key, value] of Object.entries({ view, form, client }))
      if (typeof value === 'string') query.set(key, value);
    const suffix = query.toString();
    redirect(suffix ? `/studio/forms?${suffix}` : '/studio/forms');
  }
  if (!actor.role) notFound();
  return loadFormsStudio(actor, workspace, tab, view);
}
