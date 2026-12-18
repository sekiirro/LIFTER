'use client';

import { useSearchParams } from 'next/navigation';
import { RecordSkeleton } from '../../../../components/client-record/RecordSkeleton';
import { NutritionLabSkeleton } from '../../../../components/plans/nutrition/lab/NutritionLabSkeleton';

/**
 * P07-S10 / NAV-03: Renders the 3-panel lab skeleton when navigating to the
 * Workout or Nutrition Lab tab, and RecordSkeleton for other client-record tabs.
 */
export function ClientLoadingSkeleton({ label }: { label: string }) {
  const params = useSearchParams();
  const tab = params.get('tab');
  if (tab === 'workout' || tab === 'nutrition') {
    return (
      <NutritionLabSkeleton
        label={label}
        testId={
          tab === 'workout' ? 'workout-lab-skeleton' : 'nutrition-lab-skeleton'
        }
      />
    );
  }
  return <RecordSkeleton label={label} />;
}
