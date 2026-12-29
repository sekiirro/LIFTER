import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { requireCachedActor } from '../../lib/auth/actor';
import { createSessionClient } from '../../lib/supabase/server';
import { readStaffDisplayNames } from '../../lib/staff/display-names';
import { loadWorkspaceBrand } from '../../lib/workspaces/look.server';
import {
  loadOwnFacts,
  loadOwnWorkspaces,
} from '../../lib/workspaces/own.server';
import { formatWorkspaceLabel } from '../../lib/workspaces/switcher';
import { AppShell } from '../../components/shell/AppShell';
import { TrainerShell } from '../../components/tp/shell/TrainerShell';
import { OwnerPortal } from '../../components/po/deck/OwnerPortal';
import { PlatformDeck } from '../../components/po/deck/PlatformDeck';
import { parsePrefs, prefsCookie } from '../../components/po/deck/port';
import {
  loadDeckFacts,
  loadDeckWorkspaces,
} from '../../lib/platform-owner/deck.server';
import '../../components/ds/ds.css';
import '../../components/po/shell/po-shell.css';
import '../../components/shell/page-content.css';
import { BrandScope } from '../../components/ui/BrandScope';
import {
  LOCALE_COOKIE,
  parseLocale,
  THEME_COOKIE,
  parseTheme,
} from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import '../design/legacy-aliases.css';
import styles from './staff-brand-scope.module.css';
import { ReleaseHost } from '../../components/releases/ReleaseHost';
import { Here } from '../../components/auth/Here';
import { SignOutForm } from '../../components/auth/SignOutForm';

export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requireCachedActor();
  children = <Here person={actor.userId}>{children}</Here>;
  const preferences = await cookies();
  const locale = parseLocale(preferences.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  if (
    (actor.role === 'workspace_owner' || actor.role === 'trainer') &&
    actor.activeWorkspaceIds.length === 0 &&
    (actor.suspendedWorkspaceIds?.length ?? 0) > 0
  ) {
    return (
      <main
        className="mx-auto grid min-h-screen max-w-2xl content-center gap-4 px-6 py-12"
        lang={locale}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
      >
        <h1 className="m-0 text-title-1 font-bold text-label">
          {messages['workspace.suspended.title']}
        </h1>
        <p className="m-0 text-body text-label-secondary">
          {messages['workspace.suspended.body']}
        </p>
        <SignOutForm
          label={messages['auth.signOut']}
          failureLabel={messages['states.error.description']}
          pendingLabel={messages['button.loading']}
          variant="secondary"
        />
      </main>
    );
  }
  if (actor.role === 'platform_owner') {
    // Platform Owner Portal: The Deck. Its counts follow the page (`facts`), so no page ever waits for them.
    const prefs = parsePrefs(preferences.get(prefsCookie(actor.userId))?.value);
    const request = await headers();
    const asked =
      /^\/workspaces\/([^/]+)/.exec(
        request.get('x-lifter-pathname') ?? '',
      )?.[1] ??
      new URLSearchParams(request.get('x-lifter-search') ?? '').get(
        'workspace',
      );
    const client = await createSessionClient();
    const [page, account, staffNames] = await Promise.all([
      loadDeckWorkspaces(
        [...prefs.slots, ...prefs.pins, ...(asked ? [asked] : [])],
        messages['wo.ironGym'],
      ),
      client?.auth.getUser() ?? null,
      client ? readStaffDisplayNames(client, [actor.userId]) : null,
    ]);
    return (
      <PlatformDeck
        boot={{
          userId: actor.userId,
          profile: {
            name: staffNames?.[actor.userId]?.trim() || messages['wo.owner'],
            email: account?.data.user?.email,
          },
          workspaces: page?.items ?? null,
          total: page?.total ?? 0,
          prefs,
          facts: loadDeckFacts(),
        }}
      >
        {children}
      </PlatformDeck>
    );
  }
  if (actor.role === 'workspace_owner') {
    // The same Deck without a level above the workspaces. Its looks come with the first page, its counts follow.
    const prefs = parsePrefs(preferences.get(prefsCookie(actor.userId))?.value);
    const asked = new URLSearchParams(
      (await headers()).get('x-lifter-search') ?? '',
    ).get('workspace');
    const client = await createSessionClient();
    const [page, account, staffNames] = await Promise.all([
      loadOwnWorkspaces(
        actor,
        [...(asked ? [asked] : []), ...prefs.slots],
        messages['wo.ironGym'],
      ),
      client?.auth.getUser() ?? null,
      client ? readStaffDisplayNames(client, [actor.userId]) : null,
    ]);
    return (
      <OwnerPortal
        boot={{
          userId: actor.userId,
          profile: {
            name: staffNames?.[actor.userId]?.trim() || messages['wo.owner'],
            email: account?.data.user?.email,
          },
          workspaces: page?.items ?? null,
          total: page?.total ?? 0,
          home: page?.home,
          prefs,
          facts: loadOwnFacts(actor, page?.items ?? []),
        }}
      >
        {children}
      </OwnerPortal>
    );
  }
  if (actor.role === 'trainer') {
    // Trainer Portal (T3-2): own shell + IA; workspaces = the trainer's active memberships (RLS member read).
    const client = await createSessionClient();
    const [workspaceRows, account, staffNames] = client
      ? await Promise.all([
          actor.activeWorkspaceIds.length
            ? client
                .from('workspaces')
                .select('id,name')
                .in('id', actor.activeWorkspaceIds)
                .order('name')
            : Promise.resolve({ data: [], error: null }),
          client.auth.getUser(),
          readStaffDisplayNames(client, [actor.userId]),
        ])
      : [null, null, null];
    const rows = (workspaceRows?.data ?? []) as { id: string; name: string }[];
    // Name order matches the pages' default workspace (first by name) so shell and page agree.
    const workspaces = [
      ...rows
        .filter((row) => actor.activeWorkspaceIds.includes(row.id))
        .map((row) => ({
          id: row.id,
          label: formatWorkspaceLabel(row.name, messages['wo.ironGym']),
        })),
      ...actor.activeWorkspaceIds
        .filter((id) => !rows.some((row) => row.id === id))
        .map((id) => ({ id, label: messages['wo.workspace'] })),
    ];
    const brandWorkspaceId = workspaces[0]?.id ?? null;
    const brand = await loadWorkspaceBrand(brandWorkspaceId);
    return (
      <BrandScope
        page
        className={styles.scope}
        color={brand.color}
        cornerStyle={brand.cornerStyle}
        backgroundTone={brand.backgroundTone}
        data-staff-brand-workspace={brand.color ? brandWorkspaceId : undefined}
      >
        <TrainerShell
          theme={parseTheme(preferences.get(THEME_COOKIE)?.value)}
          profile={{
            userId: actor.userId,
            name:
              staffNames?.[actor.userId]?.trim() ||
              (locale === 'ar' ? 'مدرّب' : 'Trainer'),
            role: locale === 'ar' ? 'مدرّب' : 'Trainer',
            email: account?.data.user?.email,
          }}
          workspaces={workspaces}
        >
          {children}
        </TrainerShell>
      </BrandScope>
    );
  }
  // Trainers return above (TrainerShell); legacy AppShell now serves the client role only.
  const navigationRole = actor.role === null ? ('client' as const) : null;
  const workspaceId =
    actor.activeWorkspaceIds.length === 1 ? actor.activeWorkspaceIds[0]! : null;
  const { color, cornerStyle, backgroundTone } =
    await loadWorkspaceBrand(workspaceId);
  return (
    <BrandScope
      page
      className={styles.scope}
      color={color}
      cornerStyle={cornerStyle}
      backgroundTone={backgroundTone}
      data-staff-brand-workspace={color ? workspaceId : undefined}
    >
      {actor.role === 'sales' || actor.role === null ? (
        <ReleaseHost
          portal={actor.role ?? 'client'}
          workspaceId={workspaceId}
          locale={locale}
        />
      ) : null}
      {navigationRole ? (
        <AppShell
          role={navigationRole}
          messages={getMessages(locale)}
          locale={locale}
          workspaceId={workspaceId ?? undefined}
          contentAs="div"
        >
          {children}
        </AppShell>
      ) : (
        children
      )}
    </BrandScope>
  );
}
