import { Skeleton } from '../ds/Skeleton';
import styles from './board.module.css';

/** Reserves the owner board's three columns so nothing moves when data lands. */
export function LibraryLoading({
  title,
  status,
  videos,
}: {
  title: string;
  status: string;
  videos?: boolean;
}) {
  const rows = (
    <div className={styles.skeletonRows}>
      {Array.from({ length: 9 }, (_, i) => (
        <Skeleton key={i} className="h-[52px] w-full rounded-lg" />
      ))}
    </div>
  );
  return (
    <div
      className={`${styles.page} ${videos ? styles.videos : styles.library}`}
    >
      <header className={styles.header}>
        <div>
          <h1>{title}</h1>
          <Skeleton className="mt-1.5 h-4 w-96 max-w-full" />
        </div>
      </header>
      <p role="status" className="sr-only">
        {status}
      </p>
      <div
        className={videos ? styles.split : styles.columns}
        aria-hidden="true"
      >
        {!videos && (
          <div className={`${styles.rail} ${styles.skeletonRows}`}>
            <Skeleton className="h-52 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
        )}
        <div className={styles.directory}>{rows}</div>
        <div className={videos ? styles.detail : styles.inspector}>
          <div className={styles.skeletonRows}>
            <Skeleton className="h-7 w-2/3 rounded-md" />
            <Skeleton className="h-44 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
