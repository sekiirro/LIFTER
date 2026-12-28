import { cookies } from 'next/headers';
import { getActor } from '../../../../lib/auth/actor';
import { Waiting } from '../../../../components/po/people/Waiting';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { Skeleton } from '../../../../components/ds/Skeleton';
import styles from '../../../../components/team/team.module.css';

/** Team loading: the real page grid (header, four KPI cards, directory, panel) so nothing shifts. */
export default async function Loading() {
  if ((await getActor())?.role === 'platform_owner') return <Waiting />;
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  return (
    <main className={`${styles.page} ${styles.colors}`}>
      <div role="status" aria-live="polite" className="sr-only">
        {m['wo.ops.pending']}
      </div>
      <header className={styles.head}>
        <div className={styles.title}>
          <h1>{m['wo.team']}</h1>
          <Skeleton className="mt-1 h-4 w-72 max-w-full" />
        </div>
      </header>
      <div className={styles.kpiArea} aria-hidden>
        <div className={styles.kpis}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${styles.card} ${styles.kpi}`}>
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-12 w-full self-end" />
            </div>
          ))}
        </div>
      </div>
      <section className={`${styles.card} ${styles.list}`} aria-hidden>
        <div className={styles.toolbar}>
          <Skeleton className="h-8 w-full max-w-md" />
        </div>
        <div className={styles.tableWrap}>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex h-14 items-center gap-3 px-4">
              <Skeleton className="size-9 rounded-full" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="ms-auto h-3 w-1/2" />
            </div>
          ))}
        </div>
      </section>
      <div className={`${styles.card} ${styles.aside}`} aria-hidden />
    </main>
  );
}
