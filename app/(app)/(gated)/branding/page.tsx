import { PageHeader } from '../../../../components/ds/PageHeader';
import { Palette } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BrandingWorkbench } from '../../../../components/branding/BrandingWorkbench';
import { BrandingWorkspaceSwitcher } from '../../../../components/branding/BrandingWorkspaceSwitcher';
import { requireActor } from '../../../../lib/auth/actor';
import { createSupabaseBrandingRepository } from '../../../../lib/branding/repository';
import { filterBrandingWorkspaces } from '../../../../lib/branding/workspaces';
import { DEFAULT_BRAND } from '../../../../lib/design/color';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import {
  publishBrandingDraftAction,
  saveBrandingDraftAction,
} from '../../../(dashboard)/branding/actions';

export default async function WorkspaceBrandingPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  if (!actor.role) notFound();
  const client = await createSessionClient();
  if (!client) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const result = await client
    .from('workspaces')
    .select('id,name')
    .order('name');
  // A failed read is a fetch error (route error boundary with retry), never a not-found.
  if (result.error || !result.data)
    throw new Error('branding_workspaces_read_failed');
  const query = await searchParams;
  const requestedWorkspace = query.workspace;
  const workspaces = filterBrandingWorkspaces(
    await ensureRequestedWorkspace(
      client,
      actor,
      result.data,
      requestedWorkspace,
    ),
    actor,
  );
  if (!workspaces.length) notFound();
  const workspaceId = requestedWorkspace ?? workspaces[0]!.id;
  if (
    typeof workspaceId !== 'string' ||
    !workspaces.some(({ id }) => id === workspaceId)
  )
    notFound();
  const repository = createSupabaseBrandingRepository(client);
  let draft;
  let current;
  try {
    [draft, current] = await Promise.all([
      repository.getDraft(workspaceId),
      repository.getCurrentPublication(workspaceId),
    ]);
  } catch {
    throw new Error('branding_read_failed');
  }
  const workspaceName =
    workspaces.find(({ id }) => id === workspaceId)?.name ?? '';

  return (
    <div className="min-h-full bg-[var(--owner-page-background,var(--bg-grouped))]">
      <main
        className="mx-auto grid w-full max-w-6xl min-w-0 gap-6 px-4 pt-6 pb-24 sm:px-6 md:pb-6"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        data-branding-page=""
      >
        <PageHeader
          icon={<Palette />}
          title={m['branding.editorTitle']}
          subtitle={m['s93.set.brandingSubtitle']}
          actions={
            actor.role === 'workspace_owner' ||
            actor.role === 'platform_owner' ? (
              <Link
                href={`/settings?workspace=${encodeURIComponent(workspaceId)}`}
                className="inline-flex min-h-11 items-center text-[var(--tint-text)] underline underline-offset-4 lg:min-h-0"
              >
                {m['s93.set.backToSettings']}
              </Link>
            ) : null
          }
        />
        {workspaces.length > 1 ? (
          <BrandingWorkspaceSwitcher
            locale={locale}
            selected={workspaceId}
            workspaces={workspaces}
          />
        ) : null}
        <BrandingWorkbench
          key={workspaceId}
          locale={locale}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          initial={{
            revision: draft?.revision ?? 0,
            nameAr: draft?.fields.names.ar ?? '',
            nameEn: draft?.fields.names.en ?? '',
            color:
              draft?.fields.color ?? current?.fields.color ?? DEFAULT_BRAND,
            bannerAltAr: draft?.fields.bannerAltText?.ar ?? '',
            bannerAltEn: draft?.fields.bannerAltText?.en ?? '',
          }}
          initialThumbnails={{
            logo: draft?.assets?.logo?.thumbnailUrl ?? null,
            banner: draft?.assets?.banner?.thumbnailUrl ?? null,
          }}
          published={
            current
              ? {
                  revision: current.sequence,
                  nameAr: current.fields.names.ar,
                  nameEn: current.fields.names.en,
                }
              : null
          }
          canEdit
          actions={{
            save: saveBrandingDraftAction,
            publish: publishBrandingDraftAction,
          }}
          layout="page"
        />
      </main>
    </div>
  );
}
