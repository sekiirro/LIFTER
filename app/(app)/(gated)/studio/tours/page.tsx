import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { LiveTours } from '../../../../../components/po/tours-studio/LiveTours';
import { loadReleaseStudio } from '../../../../../lib/platform-owner/releases.server';

/** Product tours, Platform Owner only: a page fades, and only the places a tour points at keep their colour. */
export default async function ToursStudioPage() {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const data = await loadReleaseStudio();
  const ready = 'tours' in data;
  return (
    <LiveTours
      tours={ready ? data.tours : []}
      releases={ready ? data.releases : []}
      failed={!ready}
    />
  );
}
