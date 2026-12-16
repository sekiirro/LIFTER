import { cache } from 'react';
import { exerciseDetail } from '../catalog/server';

/** Per-request memoized exercise detail RPC shared by the route gate and detail/edit pages. */
export const cachedExerciseDetail = cache(
  (
    exerciseId: string,
    scope: 'global' | 'workspace' | '',
    workspaceId: string | null,
  ) =>
    exerciseDetail({
      exerciseId,
      ...(scope ? { scope, workspaceId } : {}),
    }),
);
