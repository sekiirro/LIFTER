'use client';

import { useSearchParams } from 'next/navigation';
import { RecordSkeleton } from '../../../../components/client-record/RecordSkeleton';
import { LabSkeleton } from '../../../../components/plans/nutrition/nx/Skeleton';
import { WorkoutLabSkeleton } from '../../../../components/workout-lab/Skeleton';
import type { Locale } from '../../../../lib/design/preferences';

/** What the client's page will be, before it is there: the lab of the tab that was asked for, or the record. */
export function ClientLoadingSkeleton({
  label,
  locale,
}: {
  label: string;
  locale: Locale;
}) {
  const tab = useSearchParams().get('tab');
  if (tab === 'nutrition') return <LabSkeleton label={label} />;
  if (tab === 'workout')
    return <WorkoutLabSkeleton label={label} locale={locale} />;
  return <RecordSkeleton label={label} />;
}
