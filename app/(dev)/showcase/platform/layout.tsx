import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../lib/design/showcase';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { poCopy } from '../../../../lib/platform-owner/copy';
import '../../../../components/ds/ds.css';
import '../../../../components/po/shell/po-shell.css';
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
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <Suspense fallback={null}>
      <main id="po-content" className="min-w-0">
        {children}
      </main>
      <div className="po-preview-banner" role="note">
        {poCopy(locale).previewBanner}
      </div>
    </Suspense>
  );
}
