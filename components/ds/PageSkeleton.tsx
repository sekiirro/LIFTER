import type { CSSProperties } from 'react';
import { cn } from '../../lib/utils';
import { Skeleton } from './Skeleton';

/*
 * Global skeleton primitives (S91 P01). 21st search record: evidence/P01/skeleton-21st-search.txt.
 * Compositions follow uiable Table Skeleton (row of bars) and cnippet-dev Settings Page Skeleton
 * (header + action + tabs + sections); animation is the DS pulse (C09 table-row animation).
 * Server-renderable: no hooks. Pass the localized `label` for the status region.
 */

export function PageHeaderSkeleton({ action = true }: { action?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4" aria-hidden>
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64 max-w-[60vw]" />
      </div>
      {action ? <Skeleton className="h-8 w-24 rounded-lg" /> : null}
    </div>
  );
}

export function ToolbarSkeleton({
  tabs = [64, 80, 56, 72],
}: {
  tabs?: number[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-hidden>
      {tabs.map((width, index) => (
        <Skeleton
          key={index}
          className="h-8 rounded-lg"
          style={{ width } as CSSProperties}
        />
      ))}
    </div>
  );
}

export function TableSkeleton({
  rows = 8,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  const widths = ['flex-1', 'w-28', 'w-24', 'w-20', 'w-16'];
  return (
    <div className="flex w-full flex-col gap-3" aria-hidden>
      <div className="flex gap-4 border-b border-separator pb-2">
        {Array.from({ length: columns }).map((_, column) => (
          <Skeleton
            key={column}
            className={cn('h-3', widths[column % widths.length])}
          />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, row) => (
        <div className="flex items-center gap-4" key={row}>
          {Array.from({ length: columns }).map((_, column) => (
            <Skeleton
              key={column}
              className={cn('h-4', widths[column % widths.length])}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-1" aria-hidden>
      {Array.from({ length: rows }).map((_, row) => (
        <div
          key={row}
          className="flex items-center gap-3 border-b border-separator py-3 last:border-b-0"
        >
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function StatsSkeleton({ items = 4 }: { items?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4"
      aria-hidden
    >
      {Array.from({ length: items }).map((_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

export type PageSkeletonVariant = 'table' | 'list' | 'dashboard' | 'detail';

/** Generic route skeleton rendered by every (app) loading.tsx, inside the persistent shell. */
export function PageSkeleton({
  variant = 'list',
  label,
}: {
  variant?: PageSkeletonVariant;
  label: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 md:px-5">
      <div role="status" aria-live="polite" className="sr-only">
        {label}
      </div>
      <div aria-busy="true" className="flex flex-col gap-6">
        <PageHeaderSkeleton action={variant !== 'detail'} />
        {variant === 'dashboard' ? <StatsSkeleton /> : <ToolbarSkeleton />}
        {variant === 'table' ? (
          <TableSkeleton />
        ) : variant === 'dashboard' ? (
          <>
            <Skeleton className="h-44 w-full rounded-xl" />
            <ListSkeleton rows={4} />
          </>
        ) : variant === 'detail' ? (
          <div className="grid gap-6 md:grid-cols-[1fr_2fr]">
            <div className="space-y-3" aria-hidden>
              <Skeleton className="size-16 rounded-full" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-32" />
            </div>
            <ListSkeleton rows={5} />
          </div>
        ) : (
          <ListSkeleton />
        )}
      </div>
    </div>
  );
}
