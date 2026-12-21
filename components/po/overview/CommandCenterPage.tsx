import Link from 'next/link';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import {
  loadCommandCenter,
  parsePeriod,
} from '../../../lib/platform-owner/command-center.server';
import { poCopy } from '../../../lib/platform-owner/copy';
import { CommandCenter } from './CommandCenter';
import { Skeleton } from '../../ds/Skeleton';
import './command-center.css';

/** Server entry for `/` when the actor is the Platform Owner (P4-1). */
export async function CommandCenterPage({
  query,
}: {
  query: { workspace?: string | string[]; period?: string | string[] };
}) {
  const period = parsePeriod(query.period);
  const workspace =
    typeof query.workspace === 'string' && query.workspace !== 'all'
      ? query.workspace
      : undefined;
  const result = await loadCommandCenter({ period, workspaceId: workspace });
  if (result.status !== 'ok') {
    const t = poCopy(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
    return (
      <div className="po-cc-error" role="alert">
        <h1 className="m-0 text-title-2 text-label">{t.ccTitle}</h1>
        <p className="m-0 text-body text-label-secondary">{t.ccUnavailable}</p>
        <Link
          className="po-link-btn"
          href={{
            pathname: '/',
            query: {
              ...(workspace ? { workspace } : {}),
              ...(period !== 'this' ? { period } : {}),
            },
          }}
        >
          {t.ccRetry}
        </Link>
      </div>
    );
  }
  return <CommandCenter model={result.model} period={period} />;
}

export function CommandCenterSkeleton({ label }: { label: string }) {
  return (
    <div className="po-cc" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="po-cc-head">
        <div className="grid gap-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-8 w-48" />
      </div>
      <div className="po-cc-grid" aria-hidden="true">
        {['money', 'attention', 'trend', 'counts', 'ws', 'pkg', 'team'].map(
          (slot) => (
            <div key={slot} className={`po-cc-card po-cc-${slot}`}>
              <Skeleton className="h-5 w-32" />
              <Skeleton
                className={slot === 'trend' ? 'h-60 w-full' : 'h-20 w-full'}
              />
              <Skeleton className="h-4 w-3/4" />
            </div>
          ),
        )}
      </div>
    </div>
  );
}
