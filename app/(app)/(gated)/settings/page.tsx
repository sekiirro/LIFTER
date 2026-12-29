import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { EmptyState } from '../../../../components/ui/States';
import { LiveOwnSettings } from '../../../../components/settings/LiveOwnSettings';
import { readOwnLook } from '../../../../lib/platform-owner/own-look.server';
import { LiveSettings } from '../../../../components/po/settings/LiveSettings';
import { requireActor } from '../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  parseLocale,
  parseTheme,
} from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { createSessionClient } from '../../../../lib/supabase/server';
import { TrainerSettings } from '../../../../components/tp/settings/TrainerSettings';
import { readStaffDisplayNames } from '../../../../lib/staff/display-names';
import type { Actor } from '../../../../lib/auth/authorize';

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

  const client = await createSessionClient();
  if (!client) notFound();
  const { data, error } = actor.activeWorkspaceIds.length
    ? await client
        .from('workspaces')
        .select('id,name')
        .in('id', actor.activeWorkspaceIds)
        .is('archived_at', null)
        .order('name')
        .order('id')
    : { data: [], error: null };
  // A failed read is a fetch error (route error boundary with retry), never a not-found.
  if (error || !data) throw new Error('settings_workspaces_read_failed');
  if (!data.length) {
    const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
    return (
      <main
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="mx-auto max-w-4xl px-4 py-8"
      >
        <EmptyState title={getMessages(locale)['settings.noWorkspace']} />
      </main>
    );
  }
  // The same workspace the frame shows. An unknown or foreign one is a 404, never a silent fallback to another.
  const { workspace } = await searchParams;
  const asked = Array.isArray(workspace) ? undefined : workspace;
  const ws = asked ? data.find((w) => w.id === asked) : data[0]!;
  if (!ws) notFound();
  /* The look is streamed: a person's own settings never wait for it. */
  return (
    <LiveOwnSettings
      key={ws.id}
      id={ws.id}
      label={ws.name}
      first={readOwnLook(ws.id)}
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
