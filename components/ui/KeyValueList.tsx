/*
 * C53 corr key-value-list, Commit B. Upstream: components/vendor/corr__key-value-list/commit-a/upstream/component.tsx
 * Kept: semantic <dl>, items { label, value, description }, two-column grid from the small breakpoint.
 * Deltas: components/vendor/corr__key-value-list/DELTA-P09W.md
 */
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type KeyValueListItem = {
  label: ReactNode;
  value: ReactNode;
  description?: ReactNode;
};

export function KeyValueList({
  items,
  className,
  ...rest
}: {
  items: KeyValueListItem[];
  className?: string;
  'aria-label'?: string;
}) {
  return (
    <dl {...rest} className={cn('m-0 grid text-subheadline', className)}>
      {items.map((item, index) => (
        <div
          key={index}
          className="grid gap-0.5 py-2.5 sm:grid-cols-[minmax(7rem,9rem)_minmax(0,1fr)] sm:gap-4"
        >
          <dt className="text-footnote font-medium text-label-secondary">
            {item.label}
          </dt>
          <dd className="m-0 min-w-0 break-words font-medium text-label">
            <div>{item.value}</div>
            {item.description ? (
              <div className="mt-1 text-footnote font-normal text-label-secondary">
                {item.description}
              </div>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default KeyValueList;
