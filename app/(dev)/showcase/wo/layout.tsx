import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';

export default async function WorkspaceOwnerShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await canViewSamplePages())) notFound();
  return children;
}
