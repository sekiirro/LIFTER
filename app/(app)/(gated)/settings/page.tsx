import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { EmptyState } from '../../../../components/ui/States';
import { SettingsView } from '../../../../components/settings/SettingsView';
import { LiveSettings } from '../../../../components/po/settings/LiveSettings';
import { requireActor } from '../../../../lib/auth/actor';
import { createSupabaseBrandingRepository } from '../../../../lib/branding/repository';
import { filterBrandingWorkspaces } from '../../../../lib/branding/workspaces';
import { DEFAULT_BRAND } from '../../../../lib/design/color';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  parseLocale,
  parseTheme,
} from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import { TrainerSettings } from '../../../../components/tp/settings/TrainerSettings';
import { readStaffDisplayNames } from '../../../../lib/staff/display-names';
import type { Actor } from '../../../../lib/auth/authorize';
import {
  publishSettingsBrandingAction,
  saveSettingsBrandingAction,
  takePublishedBrandingAction,
} from '../../settings/actions';

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  if (actor.role === 'trainer')
    return renderTrainerSettings(actor, searchParams);
  if (actor.role === 'platform_owner') return <LiveSettings />;
  if (actor.role !== 'workspace_owner') notFound();

  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  const m = getMessages(locale);

  const client = await createSessionClient();
  if (!client) notFound();

  const [workspaceResult, accountResult] = await Promise.all([
    client.from('workspaces').select('id,name').order('name'),
    client.auth.getUser(),
  ]);

  // A failed read is a fetch error (route error boundary with retry), never a not-found.
  if (workspaceResult.error || !workspaceResult.data)
    throw new Error('settings_workspaces_read_failed');
  const query = await searchParams;
  const requested = Array.isArray(query.workspace)
    ? undefined
    : query.workspace;
  const workspaces = filterBrandingWorkspaces(
    await ensureRequestedWorkspace(
      client,
      actor,
      workspaceResult.data,
      requested,
    ),
    actor,
  );
  if (!workspaces.length) {
    return (
      <main
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="mx-auto max-w-4xl px-4 py-8"
      >
        <EmptyState title={m['settings.noWorkspace']} />
      </main>
    );
  }

  // An unknown or foreign workspace id is a 404, never a silent fallback to another workspace.
  if (requested && !workspaces.some((w) => w.id === requested)) notFound();
  const workspaceId = requested ?? workspaces[0]!.id;

  const repository = createSupabaseBrandingRepository(client);
  let draft: Awaited<ReturnType<typeof repository.getDraft>> | null = null;
  let current: Awaited<
    ReturnType<typeof repository.getCurrentPublication>
  > | null = null;
  try {
    /* The person's own draft. Whatever they did not change themselves is what is published now. */
    [draft, current] = await Promise.all([
      repository.openDraft(workspaceId),
      repository.getCurrentPublication(workspaceId),
    ]);
  } catch {
    throw new Error('settings_branding_read_failed');
  }

  return (
    <SettingsView
      key={workspaceId}
      locale={locale}
      theme={theme}
      workspaceId={workspaceId}
      workspaces={workspaces}
      initial={{
        revision: draft?.revision ?? 0,
        nameAr: draft?.fields.names.ar ?? '',
        nameEn: draft?.fields.names.en ?? '',
        color: draft?.fields.color ?? current?.fields.color ?? DEFAULT_BRAND,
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
      userEmail={accountResult.data.user?.email ?? null}
      actions={{
        save: saveSettingsBrandingAction,
        publish: publishSettingsBrandingAction,
        take: takePublishedBrandingAction,
      }}
    />
  );
}

/**
 * TP-PO-1 R6: Trainer Settings — profile, workspaces, preferences, shortcuts, password & session.
 * Workspaces = the trainer's active memberships only; a foreign ?workspace= is a 404.
 */
async function renderTrainerSettings(
  actor: Actor,
  searchParams: Promise<{ workspace?: string | string[] }>,
) {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  const client = await createSessionClient();
  if (!client) notFound();
  const [workspaceResult, accountResult, names] = await Promise.all([
    actor.activeWorkspaceIds.length
      ? client
          .from('workspaces')
          .select('id,name')
          .in('id', actor.activeWorkspaceIds)
          .order('name')
      : Promise.resolve({ data: [], error: null }),
    client.auth.getUser(),
    readStaffDisplayNames(client, [actor.userId]),
  ]);
  if (workspaceResult.error) throw new Error('settings_workspaces_read_failed');
  const workspaces = (
    (workspaceResult.data ?? []) as { id: string; name: string }[]
  ).filter((w) => actor.activeWorkspaceIds.includes(w.id));
  const query = await searchParams;
  const requested =
    typeof query.workspace === 'string' ? query.workspace : undefined;
  if (requested && !workspaces.some((w) => w.id === requested)) notFound();
  return (
    <TrainerSettings
      locale={locale}
      theme={theme}
      name={
        names?.[actor.userId]?.trim() || (locale === 'ar' ? 'مدرّب' : 'Trainer')
      }
      email={accountResult.data.user?.email ?? null}
      workspaces={workspaces}
      currentWorkspaceId={requested ?? workspaces[0]?.id ?? null}
    />
  );
}
