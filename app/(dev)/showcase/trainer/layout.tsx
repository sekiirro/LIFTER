import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';
import { TrainerShowcaseFrame } from '../../../../components/tp/showcase/TrainerShowcaseFrame';

/**
 * Trainer Portal preview harness (T3-3). Synthetic data only; 404 unless LIFTER_SHOWCASE=1 or
 * the viewer is a signed-in Platform Owner (tour-builder samples, PO-BG-22).
 * Every destination lives under /showcase/trainer/<key>; nothing here calls a server action.
 */
export default async function TrainerShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await canViewSamplePages())) notFound();
  return (
    <Suspense fallback={null}>
      <TrainerShowcaseFrame>{children}</TrainerShowcaseFrame>
    </Suspense>
  );
}
