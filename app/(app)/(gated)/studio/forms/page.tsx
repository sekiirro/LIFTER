import { notFound } from 'next/navigation';
import { requireCachedActor } from '../../../../../lib/auth/actor';
import { loadFormsStudio } from '../../../forms/loadFormsStudio';

/** Trainer Forms Studio: the same studio and loader as the owners' `/forms`. */
export default async function TrainerFormsStudioPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    view?: string | string[];
  }>;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') notFound();
  const { workspace, view } = await searchParams;
  return loadFormsStudio(actor, workspace, undefined, view);
}
