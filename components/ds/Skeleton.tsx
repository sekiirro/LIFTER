import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import './ds.css';

/** Skeleton block: shape comes from className so it mirrors the real content structure. Pulses at upstream C09 2000ms cubic-bezier(0.4,0,0.6,1); static under reduced motion. */
export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md bg-fill-tertiary motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  );
}
