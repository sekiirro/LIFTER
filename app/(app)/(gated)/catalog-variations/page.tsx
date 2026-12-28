import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import {
  isUuid,
  libraryAddress,
} from '../../../../lib/exercise-library/address';

/** Old links to an exercise's workspace video. It is on the exercise itself now, and the library decides who may see it. */
export default async function CatalogVariationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    exercise?: string | string[];
  }>;
}) {
  const { role } = await requireActor();
  if (
    !role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      role,
    )
  )
    notFound();
  const { workspace, exercise } = await searchParams;
  redirect(
    libraryAddress({
      workspace,
      exercise: isUuid(exercise) ? exercise : undefined,
    }),
  );
}
