import { notFound, redirect } from 'next/navigation';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { loadFormsStudio } from '../../forms/loadFormsStudio';

export default async function FormsStaffPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
  }>;
}) {
  const actor = await requireCachedActor();
  const { workspace, tab } = await searchParams;
  // Trainers have one Forms surface, inside their own portal.
  if (actor.role === 'trainer') {
    const query = new URLSearchParams();
    for (const id of [workspace ?? []].flat()) query.append('workspace', id);
    if (tab === 'rules') query.set('tab', 'rules');
    const suffix = query.toString();
    redirect(suffix ? `/studio/forms?${suffix}` : '/studio/forms');
  }
  if (!actor.role) notFound();
  return loadFormsStudio(actor, workspace);
}
