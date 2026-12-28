'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type { Catalogue, Locale } from '../../../lib/exercise-catalog/types';
import { ExerciseLibrary } from '../xlb/Library';
import { samplePort } from './port';
import type { Scene } from './scenes';

const NAMES: Record<string, string> = {
  'ws-nile': 'Nile Strength Club',
  'ws-zamalek': 'Zamalek Performance',
  'ws-alex': 'Alex Coastal Fitness',
  'ws-riyadh': 'Riyadh Online Coaching',
  'ws-giza': 'Giza Iron House',
};

export function Sample({
  scene,
  locale,
  seed,
  observed,
}: {
  scene: Scene;
  locale: Locale;
  seed: Catalogue;
  observed: Parameters<typeof samplePort>[3];
}) {
  const workspace = useSearchParams().get('workspace');
  const port = useMemo(
    () =>
      samplePort(
        scene,
        workspace
          ? { id: workspace, name: NAMES[workspace] ?? 'This workspace' }
          : scene === 'coach'
            ? { id: 'ws-nile', name: NAMES['ws-nile']! }
            : null,
        seed,
        observed,
      ),
    [scene, workspace, seed, observed],
  );
  return (
    <ExerciseLibrary
      key={`${scene}/${workspace ?? ''}`}
      port={port}
      locale={locale}
    />
  );
}
