import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { EmptyState } from '../../../../components/ui/States';
import { LiveOwnSettings } from '../../../../components/settings/LiveOwnSettings';
import { readOwnLook } from '../../../../lib/platform-owner/own-look.server';
import { LiveSettings } from '../../../../components/po/settings/LiveSettings';
import { requireActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { createSessionClient } from '../../../../lib/supabase/server';
import { CoachSettings } from '../../../../components/tp/settings/CoachSettings';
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
 * A coach's Settings: theme, language, password, keys and signing out, on the owners' shared page (T02-C-frame). Gyms are
 * in the frame's own list. A gym in the address that is not one of the coach's live ones is a 404, as before.
 */
async function renderTrainerSettings(
  actor: Actor,
  searchParams: Promise<{ workspace?: string | string[] }>,
) {
  const { workspace } = await searchParams;
  if (
    typeof workspace === 'string' &&
    !actor.activeWorkspaceIds.includes(workspace)
  )
    notFound();
  return <CoachSettings />;
}
