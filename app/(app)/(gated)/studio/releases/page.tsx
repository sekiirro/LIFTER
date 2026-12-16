import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { ReleaseStudio } from '../../../../../components/po/releases/ReleaseStudio';
import { loadReleaseStudio } from '../../../../../lib/platform-owner/releases.server';

/**
 * Changelog Studio (prompt3 P10), Platform Owner only.
 */
export default async function ReleasesStudioPage() {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const data = await loadReleaseStudio();
  const initialError = 'ok' in data && !data.ok ? data.code : null;
  return (
    <ReleaseStudio
      mode="server"
      initialError={initialError}
      initialReleases={'releases' in data ? data.releases : []}
      initialTours={'tours' in data ? data.tours : []}
    />
  );
}
