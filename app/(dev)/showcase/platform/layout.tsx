import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../lib/design/showcase';
import { parseTheme, THEME_COOKIE } from '../../../../lib/design/preferences';
import { PlatformShowcaseFrame } from '../../../../components/po/showcase/PlatformShowcaseFrame';
import '../../../../components/po/overview/command-center.css';

/**
 * Platform Owner Portal preview harness (P3-3). Synthetic data only; 404 unless LIFTER_SHOWCASE=1.
 * Every destination lives under /showcase/platform/<key>; nothing here calls a server action.
 */
export default async function PlatformShowcaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <Suspense fallback={null}>
      <PlatformShowcaseFrame theme={theme}>{children}</PlatformShowcaseFrame>
    </Suspense>
  );
}
