import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';
import { parseTheme, THEME_COOKIE } from '../../../../lib/design/preferences';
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
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <Suspense fallback={null}>
      <TrainerShowcaseFrame theme={theme}>{children}</TrainerShowcaseFrame>
    </Suspense>
  );
}
