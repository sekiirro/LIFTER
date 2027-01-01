'use client';

import { useSearchParams } from 'next/navigation';
import type { CaseName } from '../today/samples';
import { TodayShowcase } from '../today/Showcase';
import { TodayUnavailable } from '../today/TodayStates';
import { TodayWaiting } from '../today/TodayWaiting';

const DAYS: Record<string, CaseName> = {
  calm: 'quiet',
  new: 'empty',
  partial: 'partial',
};
const LOST = { error: 1, revoked: 1, noWorkspace: 1 } as const;

/** The real Today on an invented day that is the same at every hour; the product tours point and play on it. */
export function TrainerShowcaseToday() {
  const scenario = useSearchParams().get('scenario') ?? 'busy';
  if (scenario === 'loading') return <TodayWaiting />;
  if (scenario in LOST)
    return <TodayUnavailable reason={scenario as keyof typeof LOST} />;
  return <TodayShowcase kind={DAYS[scenario] ?? 'busy'} />;
}
