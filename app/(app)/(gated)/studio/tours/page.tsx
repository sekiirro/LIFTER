import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { TourStudio } from '../../../../../components/po/releases/TourStudio';
import { loadReleaseStudio } from '../../../../../lib/platform-owner/releases.server';

/**
 * Product tour builder (prompt3 P10), Platform Owner only. Tours stay in this browser until
 * release storage exists (PO-BG-14); sample pages need the showcase (PO-BG-22).
 */
export default async function ToursStudioPage() {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const data = await loadReleaseStudio();
  const initialError = 'ok' in data && !data.ok ? data.code : null;
  return (
    <TourStudio
      mode="server"
      initialError={initialError}
      initialTours={'tours' in data ? data.tours : []}
      initialReleases={'releases' in data ? data.releases : []}
    />
  );
}
