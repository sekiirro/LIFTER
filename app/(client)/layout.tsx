import type { ReactNode } from 'react';
import { BrandScope } from '../../components/ui/BrandScope';
import { resolveClientBrand } from '../../lib/client-portal/brand';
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
  const brand = await resolveClientBrand();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <WorkspaceThemeAssets workspaceId={brand.workspaceId ?? null}>
        <ClientPortalTransitions>{children}</ClientPortalTransitions>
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
