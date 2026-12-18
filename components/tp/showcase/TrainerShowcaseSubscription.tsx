'use client';

import { useSearchParams } from 'next/navigation';
import { useClock } from '../../../lib/trainer-portal/hooks';
import { addCairoDays, cairoDateAt } from '../../../lib/time/cairo-calendar';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  SubscriptionPanel,
  type SubscriptionModel,
} from '../subscription/SubscriptionPanel';

/** Synthetic subscription scenarios; every action is simulated in memory and labeled Preview. */
export function TrainerShowcaseSubscription() {
  const scenario = useSearchParams().get('scenario') ?? 'active';
  const { locale } = useShellCopy();
  const ar = locale === 'ar';
  const now = useClock(0);
  const today = now ? cairoDateAt(new Date(now)) : null;
  if (!today) return null;
  const base = addCairoDays(today, scenario === 'expiring' ? 3 : 41);
  const model: SubscriptionModel = {
    status:
      scenario === 'expiring'
        ? 'expiring'
        : scenario === 'awaiting'
          ? 'awaitingActivation'
          : 'active',
    statusLabel:
      scenario === 'expiring'
        ? ar
          ? 'قرّب يخلص'
          : 'Ending soon'
        : scenario === 'awaiting'
          ? ar
            ? 'مستني يتفعّل'
            : 'Awaiting activation'
          : ar
            ? 'شغّال'
            : 'Active',
    packageName: 'Strength & Fitness 90',
    purchasedDays: 90,
    endExclusive: scenario === 'awaiting' ? null : base,
    baseEndExclusive: scenario === 'awaiting' ? undefined : base,
    today,
    freezes:
      scenario === 'frozen'
        ? [
            {
              id: 'f-old',
              applyDate: addCairoDays(today, -40),
              durationDays: 5,
              stopDate: addCairoDays(today, -37),
            },
            {
              id: 'f-now',
              applyDate: addCairoDays(today, -4),
              durationDays: 10,
            },
          ]
        : scenario === 'awaiting'
          ? []
          : [
              {
                id: 'f-old',
                applyDate: addCairoDays(today, -30),
                durationDays: 7,
                removed: true,
              },
            ],
    renewal: {
      packageName: 'Strength & Fitness 90',
      amount: '4,500',
      currency: ar ? 'ج.م' : 'EGP',
    },
  };
  const preview = { state: 'preview' as const };
  return (
    <SubscriptionPanel
      key={`${scenario}-${locale}`}
      model={model}
      actions={
        scenario === 'live'
          ? {
              freeze: {
                state: 'unavailable',
                reason: ar
                  ? 'التجميد من بورتال المدرب لسه مش متفعّل.'
                  : 'Freezing from the trainer portal isn’t switched on yet.',
              },
              renewal: {
                state: 'unavailable',
                reason: ar
                  ? 'مستني قرار من صاحب الجيم.'
                  : 'Waiting on an owner decision.',
              },
              recovery: {
                state: 'unavailable',
                reason: ar ? 'لسه مش متفعّل.' : 'Not switched on yet.',
              },
            }
          : { freeze: preview, renewal: preview, recovery: preview }
      }
    />
  );
}
