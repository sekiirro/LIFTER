'use client';

import type { ReactNode } from 'react';
import type { ThemePreference } from '../../../lib/design/preferences';
import { SHOWCASE_WORKSPACES } from '../../../lib/platform-owner/fixtures';
import { poCopy } from '../../../lib/platform-owner/copy';
import { useShellCopy } from '../../shell/wo/hooks';
import { PlatformShell } from '../shell/PlatformShell';

/** Showcase frame: PlatformShell in preview mode over synthetic workspaces. */
export function PlatformShowcaseFrame({
  theme,
  children,
}: {
  theme: ThemePreference;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  return (
    <PlatformShell
      preview
      theme={theme}
      profile={{
        userId: 'showcase-po',
        name: locale === 'ar' ? 'مريم سامي' : 'Mariam Samy',
        role: t.roleLabel,
        email: 'owner@example.test',
      }}
      workspaces={SHOWCASE_WORKSPACES}
      counts={{ approvals: 7 }}
    >
      {children}
    </PlatformShell>
  );
}
