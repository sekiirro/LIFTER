import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { WorkspaceThemeAssets } from '../../../components/cp/core/WorkspaceThemeAssets';
import { ClientRunFrame } from '../../../components/forms-studio/shared/ClientRunFrame';
import { BrandScope } from '../../../components/ui/BrandScope';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { readWorkspaceBrand } from '../../../lib/client-portal/brand';
import { parseTheme, THEME_COOKIE } from '../../../lib/design/preferences';
import { createSessionClient } from '../../../lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false } };

/**
 * "Try it" in Forms Studio: the client's own page, dressed as this workspace dresses it. The form comes from the window
 * that opened it and the answers never leave this one, so there is nothing here to read, save or send.
 */
export default async function FormPreviewPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const [{ workspaceId }, actor, preferences] = await Promise.all([
    params,
    getActor(),
    cookies(),
  ]);
  if (
    !actor ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'author_forms', workspaceId)
  )
    notFound();
  const client = await createSessionClient();
  if (!client) notFound();
  const brand = await readWorkspaceBrand(client, workspaceId);
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <WorkspaceThemeAssets workspaceId={workspaceId}>
        <CpRoot>
          <ClientRunFrame
            theme={parseTheme(preferences.get(THEME_COOKIE)?.value)}
          />
        </CpRoot>
      </WorkspaceThemeAssets>
    </BrandScope>
  );
}
