'use client';

import type { ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { PendingExperience } from './PendingExperience';

/** Showcase-only adapter: maps a synthetic variant onto PendingExperience props. */
export function PendingShowcase({
  variant,
  locale,
  messages,
  header,
}: {
  variant: string;
  locale: Locale;
  messages: Messages;
  header: ReactNode;
}) {
  const state =
    variant === 'refreshing' || variant === 'budget'
      ? 'pending'
      : variant === 'redirect-failed'
        ? 'approved'
        : (variant as
            | 'pending'
            | 'approved'
            | 'rejected'
            | 'unavailable'
            | 'not_permitted');
  return (
    <PendingExperience
      state={state}
      locale={locale}
      messages={messages}
      refreshing={variant === 'refreshing'}
      budgetReached={variant === 'budget'}
      redirectFailed={variant === 'redirect-failed'}
      onRefresh={() => undefined}
      header={header}
    />
  );
}
