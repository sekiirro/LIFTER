import { cookies } from 'next/headers';
import { getMessages } from '../../../../lib/i18n/index';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { OpeningLinks } from '../../../../components/po/links/LiveLinks';
import { getCachedActor } from '../../../../lib/auth/actor';
import { Skeleton } from '../../../../components/ds/Skeleton';
import styles from '../../../../components/registration-links/links.module.css';

export default async function Loading() {
  // Each portal has its own page here, so each has its own way of opening.
  const role = (await getCachedActor())?.role;
  if (role === 'platform_owner' || role === 'workspace_owner')
    return <OpeningLinks />;
  const m = getMessages(
    parseLocale((await cookies()).get(LOCALE_COOKIE)?.value),
  );
  return (
    <main className={styles.surface}>
      <p role="status" className="sr-only">
        {m['registration.loading']}
      </p>
      <div className={styles.page} aria-hidden="true">
        <div className={styles.intro}>
          <Skeleton className="h-[73px] w-[290px] max-w-full" />
          <Skeleton className="h-11 w-28 max-sm:w-full" />
        </div>
        <div className={styles.toolbar}>
          <Skeleton className="h-[43px] w-[420px] max-w-full" />
          <Skeleton className="h-[42px] w-[455px] max-w-full" />
        </div>
        <div className={styles.columnHead} />
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} className={`${styles.grid} ${styles.loadingRow}`}>
            <Skeleton className="h-10" />
            <Skeleton className="h-7" />
            <Skeleton className="h-7 max-[790px]:hidden" />
            <Skeleton className="h-5" />
            <Skeleton className="h-5" />
          </div>
        ))}
      </div>
    </main>
  );
}
