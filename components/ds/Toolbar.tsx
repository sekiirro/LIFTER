import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Toolbar: solid bar, start / title / end slots, one hairline below (real separation from scrolling content). */
export function Toolbar({
  start,
  title,
  end,
  'aria-label': ariaLabel,
  className,
}: {
  start?: ReactNode;
  title?: ReactNode;
  end?: ReactNode;
  'aria-label': string;
  className?: string;
}) {
  const titleText = typeof title === 'string' ? title : undefined;
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      className={cn(
        'flex min-h-12 max-w-full flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-separator bg-background px-[var(--margin-page)] py-1.5',
        className,
      )}
    >
      {start ? (
        <div className="flex min-w-0 max-w-full items-center gap-2 [&>*]:min-w-0 [&>*]:max-w-full [&>*]:truncate">
          {start}
        </div>
      ) : null}
      {title ? (
        <div
          title={titleText}
          aria-label={titleText}
          className="min-w-0 max-w-full flex-1 truncate text-center text-headline text-label"
        >
          {title}
        </div>
      ) : null}
      {end ? (
        <div className="flex min-w-0 max-w-full items-center justify-end gap-2 [&>*]:min-w-0 [&>*]:max-w-full [&>*]:truncate">
          {end}
        </div>
      ) : null}
    </div>
  );
}
