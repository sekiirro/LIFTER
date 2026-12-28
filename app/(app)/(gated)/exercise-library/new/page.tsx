import { redirect } from 'next/navigation';
import { libraryAddress } from '../../../../../lib/exercise-library/address';

/** Old links to a form of its own. A new exercise is made on the library's page, which decides who may. */
export default async function NewExercisePage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { workspace } = await searchParams;
  redirect(libraryAddress({ show: 'new', workspace }));
}
