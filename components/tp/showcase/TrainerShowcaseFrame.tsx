'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import type { ThemePreference } from '../../../lib/design/preferences';
import {
  SHOWCASE_WORKSPACES,
  showcaseClients,
  showcaseNotices,
} from '../../../lib/trainer-portal/fixtures';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import { useShellCopy } from '../../shell/wo/hooks';
import { TrainerShell } from '../shell/TrainerShell';
import { TpPreviewDataContext } from '../shell/preview';

export function TrainerShowcaseFrame({
  theme,
  children,
}: {
  theme: ThemePreference;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const t = tpCopy(locale);
  const data = useMemo(
    () => ({
      notices: showcaseNotices(locale),
      clients: showcaseClients(locale),
    }),
    [locale],
  );
  return (
    <TpPreviewDataContext.Provider value={data}>
      <div className="tp-preview-banner" role="note">
        {t.previewBanner}
      </div>
      <TrainerShell
        preview
        theme={theme}
        profile={{
          userId: 'showcase-trainer',
          name: locale === 'ar' ? 'نادين فاروق' : 'Nadine Farouk',
          role: t.trainerRole,
          email: 'trainer@example.test',
        }}
        workspaces={SHOWCASE_WORKSPACES}
        counts={{ checkins: 3, requests: 2, priorities: 5 }}
      >
        {children}
      </TrainerShell>
    </TpPreviewDataContext.Provider>
  );
}
