'use client';

import { PageSkeleton, type PageSkeletonVariant } from '../../ds/PageSkeleton';
import { Slow } from '../../system-states/StateView';
import { reach } from '../../system-states/reach';
import { useShellCopy } from './hooks';

/**
 * Shared loading.tsx body: skeleton inside the persistent shell (RCA R5). D03-003: synchronous
 * (the label comes from the shell's locale context, not an awaited cookie read), so a route's own
 * fallback shows immediately instead of the generic `(gated)/loading.tsx` one first.
 */
export function RouteLoading({
  variant = 'list',
}: {
  variant?: PageSkeletonVariant;
}) {
  const { s } = useShellCopy();
  return (
    <main>
      <PageSkeleton variant={variant} label={s.loadingPage} />
      <Slow
        again={async () => {
          if (await reach()) window.location.reload();
        }}
      />
    </main>
  );
}
