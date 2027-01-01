'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import {
  SHOWCASE_WORKSPACES,
  showcaseClients,
  showcaseNotices,
} from '../../../lib/trainer-portal/fixtures';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import { useShellCopy } from '../../shell/wo/hooks';
import { TrainerFixtures } from '../../po/deck-showcase/TrainerFixtures';
import { TP_STAGE } from '../../../lib/trainer-portal/stage';
import { TpPreviewDataContext } from '../shell/preview';
import '../tp-pages.css';

/**
 * The sample pages (/showcase/trainer, product tours) in the coach's real frame: the same Deck, plan and tour anchors as
 * the portal, on invented gyms keyed by the samples' own ids. Nothing here calls a server action.
 */
export function TrainerShowcaseFrame({ children }: { children: ReactNode }) {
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
    <>
      <div className="tp-preview-banner" role="note">
        {t.previewBanner}
      </div>
      <TrainerFixtures
        kind="twin"
        stage={TP_STAGE}
        base="/showcase/trainer"
        as={SHOWCASE_WORKSPACES}
      >
        <TpPreviewDataContext.Provider value={data}>
          {children}
        </TpPreviewDataContext.Provider>
      </TrainerFixtures>
    </>
  );
}
