import { notFound, redirect } from 'next/navigation';
import {
  isUuid,
  libraryAddress,
} from '../../../../../../lib/exercise-library/address';

/** Old links to one exercise. It opens on the library's page, which decides who may see it. */
export default async function EditExercisePage({
  params,
  searchParams,
}: {
  params: Promise<{ exerciseId: string }>;
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const [{ exerciseId }, { workspace }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (!isUuid(exerciseId)) notFound();
  redirect(libraryAddress({ exercise: exerciseId, workspace }));
}
