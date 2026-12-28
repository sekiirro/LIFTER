import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { LiveReleases } from '../../../../../components/po/releases-desk/live';
import { loadReleaseStudio } from '../../../../../lib/platform-owner/releases.server';

/** Releases, Platform Owner only: one update, written once and seen in all four apps before it goes out. */
export default async function ReleasesPage() {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const data = await loadReleaseStudio();
  return <LiveReleases boot={'releases' in data ? data : null} />;
}
