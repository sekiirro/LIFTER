import type { ReactNode } from 'react';
import { Here } from '../../components/auth/Here';
import { BrandScope } from '../../components/ui/BrandScope';
import {
  readClientWorkspaceNames,
  resolveClientBrand,
} from '../../lib/client-portal/brand';
import { WorkspaceNamesProvider } from '../../components/cp/core/WorkspaceName';
import { WorkspaceThemeAssets } from '../../components/cp/core/WorkspaceThemeAssets';
import { cookies } from 'next/headers';
import { ReleaseHost } from '../../components/releases/ReleaseHost';
import { ClientPortalTransitions } from '../../components/cp/transitions/ClientPortalTransitions';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';

export default async function ClientPortalThemeLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [brand, names] = await Promise.all([
    resolveClientBrand(),
    readClientWorkspaceNames(),
  ]);
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <BrandScope
      page
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <WorkspaceThemeAssets
        workspaceId={brand.workspaceId ?? null}
        slots={brand.slots}
      >
        <WorkspaceNamesProvider names={names}>
          {/* A client keeps no unsaved work here. This tells tabs of somebody else on the same browser to stop. */}
          <Here person="client">
            <ClientPortalTransitions>{children}</ClientPortalTransitions>
          </Here>
        </WorkspaceNamesProvider>
        {/* PO release announcements and tours for clients (prompt3 P10 runtime). */}
        <ReleaseHost
          portal="client"
          workspaceId={brand.workspaceId ?? null}
          locale={locale}
        />
      </WorkspaceThemeAssets>
    </BrandScope>
  );
}
