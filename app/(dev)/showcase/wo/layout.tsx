import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { OwnerSampleFrame } from '../../../../components/po/showcase/OwnerSampleFrame';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';
import '../../../../components/ds/ds.css';
import '../../../../components/po/shell/po-shell.css';

export default async function WorkspaceOwnerShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await canViewSamplePages())) notFound();
  return (
    <Suspense fallback={null}>
      <OwnerSampleFrame>{children}</OwnerSampleFrame>
    </Suspense>
  );
}
