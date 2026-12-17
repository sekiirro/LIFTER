'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useHydrated } from '../../../lib/trainer-portal/hooks';
import {
  showcaseToday,
  type TodayScenario,
} from '../../../lib/trainer-portal/fixtures';
import { useShellCopy } from '../../shell/wo/hooks';
import { TodaySkeleton, TodayUnavailable } from '../today/TodayStates';
import { PrioritiesView } from '../priorities/PrioritiesView';

export function TrainerShowcasePriorities() {
  const scenario = useSearchParams().get('scenario') ?? 'busy';
  const { locale } = useShellCopy();
  // Fixtures are relative to the client clock: render after mount to avoid SSR/clock mismatch.
  const mounted = useHydrated();
  const data = useMemo(
    () =>
      mounted && ['busy', 'calm', 'new', 'partial'].includes(scenario)
        ? showcaseToday(scenario as TodayScenario, locale)
        : null,
    [scenario, locale, mounted],
  );
  if (scenario === 'loading' || !mounted) return <TodaySkeleton />;
  if (scenario === 'error') return <TodayUnavailable reason="error" />;
  if (scenario === 'revoked') return <TodayUnavailable reason="revoked" />;
  if (scenario === 'noWorkspace')
    return <TodayUnavailable reason="noWorkspace" />;
  return data ? <PrioritiesView data={data} /> : null;
}
