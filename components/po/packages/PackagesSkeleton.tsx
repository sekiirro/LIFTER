'use client';

import { Skeleton } from '../../ds/Skeleton';
import { ThemeStyle } from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';
import '../workspaces/workspace-directory.css';
import './packages.css';

const TIERS = [1, 2, 3] as const;
const COLS = [0, 1, 2, 3, 4, 5] as const;

export function PackagesSkeleton() {
  const { dir, s } = useShellCopy();

  return (
    <main
      className="po-dir po-pk"
      dir={dir}
      role="status"
      aria-live="polite"
      aria-label={s.loadingPage}
      data-testid="packages-skeleton"
    >
      <ThemeStyle />

      {/* PageHeader geometry match */}
      <div className="flex items-start gap-3" aria-hidden="true">
        <Skeleton className="mt-0.5 size-9 shrink-0 rounded-[10px]" />
        <div className="grid gap-1.5">
          <Skeleton className="h-7 w-28 rounded-md" />
          <Skeleton className="h-4 w-36 rounded" />
        </div>
      </div>

      {/* Segmented control bar geometry match */}
      <div className="po-pk-groups" aria-hidden="true">
        <div className="grid gap-1.5">
          <Skeleton className="h-3.5 w-14 rounded" />
          <Skeleton className="h-9 w-[184px] rounded-lg" />
        </div>
        <div className="grid gap-1.5">
          <Skeleton className="h-3.5 w-12 rounded" />
          <Skeleton className="h-9 w-[204px] rounded-lg" />
        </div>
        <div className="po-pk-count">
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
      </div>

      {/* Pricing Matrix geometry match */}
      <div className="po-pk-scroll" aria-hidden="true" aria-busy="true">
        <table className="po-pk-matrix">
          <thead>
            <tr>
              <th scope="col">
                <Skeleton className="h-3.5 w-10 rounded" />
              </th>
              {COLS.map((c) => (
                <th key={c} scope="col">
                  <Skeleton className="h-3.5 w-16 rounded" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIERS.map((tier) => (
              <tr key={tier}>
                <th scope="row">
                  <Skeleton className="h-6 w-16 rounded-full" />
                </th>
                {COLS.map((c) => (
                  <td key={c}>
                    <div className="rounded-xl bg-[var(--fill-4)] p-3">
                      <div className="grid gap-1.5">
                        <Skeleton className="h-5 w-20 rounded" />
                        <Skeleton className="h-3 w-24 rounded" />
                        <Skeleton className="h-3 w-14 rounded" />
                      </div>
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
