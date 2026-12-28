import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { OwnerSampleFrame } from '../../../../components/po/showcase/OwnerSampleFrame';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { parseTheme, THEME_COOKIE } from '../../../../lib/design/preferences';
import { canViewSamplePages } from '../../../../lib/platform-owner/samples.server';

export default async function WorkspaceOwnerShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await canViewSamplePages())) notFound();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <BrandScope>
      <Suspense fallback={null}>
        <OwnerSampleFrame theme={theme}>{children}</OwnerSampleFrame>
      </Suspense>
    </BrandScope>
  );
}
