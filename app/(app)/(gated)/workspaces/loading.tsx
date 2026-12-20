import { cookies } from 'next/headers';
import { Skeleton } from '../../../../components/ds/Skeleton';
import { ThemeStyle } from '../../../../components/priorities/shared';
import { parseLocale, LOCALE_COOKIE } from '../../../../lib/design/preferences';
import { poCopy } from '../../../../lib/platform-owner/copy';
import '../../../../components/po/workspaces/workspace-directory.css';

export default async function Loading() {
  const t = poCopy(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  return (
    <main
      className="po-dir"
      role="status"
      aria-busy="true"
      aria-label={t.loading}
    >
      <ThemeStyle />
      <Skeleton className="h-12 w-48" />
      <div className="po-dir-toolbar">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-9 w-64" />
      </div>
      <div className="po-dir-layout" data-has-results="true">
        <div className="po-dir-list gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
        <div className="po-dir-inspector">
          <Skeleton className="h-60 w-full" />
        </div>
      </div>
    </main>
  );
}
