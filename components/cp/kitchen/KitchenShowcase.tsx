'use client';

import { AnimatePresence } from 'motion/react';
import { useState, type ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { KitchenStatus } from '../../../lib/client-portal/kitchen';
import type { SupportContact } from '../../../lib/client-portal/projections';
import { IntakeIntro } from './IntakeIntro';
import { KitchenExperience } from './KitchenExperience';

/** Showcase only: synthetic statuses; "intro" overlays the P6-1 sequence. */
export function KitchenShowcase({
  locale,
  status,
  now,
  header,
  intro,
  contact,
}: {
  locale: Locale;
  status: KitchenStatus;
  now: string;
  header: ReactNode;
  intro?: boolean;
  contact?: SupportContact | null;
}) {
  const [showIntro, setShowIntro] = useState(Boolean(intro));
  return (
    <>
      <KitchenExperience
        locale={locale}
        status={status}
        now={now}
        header={header}
        planHref="#plan"
        workoutHref="#workout"
        nutritionHref="#nutrition"
        contact={contact}
        onRetry={() => undefined}
      />
      <AnimatePresence>
        {showIntro ? (
          <IntakeIntro
            key="intro"
            locale={locale}
            onContinue={() => setShowIntro(false)}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
