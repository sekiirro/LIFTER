import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';

/**
 * Client Portal preview harness. Synthetic data only; never reachable in
 * production (LIFTER_SHOWCASE must be '1'), except for a signed-in Platform Owner, whose tour
 * builder uses these pages as samples (PO-BG-22).
 */
export default async function ClientShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await canViewSamplePages())) notFound();
  return children;
}
