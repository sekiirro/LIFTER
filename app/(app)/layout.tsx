import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { requireCachedActor } from '../../lib/auth/actor';
import { createSessionClient } from '../../lib/supabase/server';
import { readStaffDisplayNames } from '../../lib/staff/display-names';
import {
  WORKSPACE_SWITCHER_PAGE_SIZE,
  formatWorkspaceLabel,
  loadSwitchableWorkspaces,
} from '../../lib/workspaces/switcher';
import { WoShell } from '../../components/shell/wo/WoShell';
import { AppShell } from '../../components/shell/AppShell';
import { TrainerShell } from '../../components/tp/shell/TrainerShell';
import { PlatformDeck } from '../../components/po/deck/PlatformDeck';
import { parsePrefs, prefsCookie } from '../../components/po/deck/port';
import {
  loadDeckFacts,
  loadDeckWorkspaces,
} from '../../lib/platform-owner/deck.server';
import '../../components/ds/ds.css';
import '../../components/po/shell/po-shell.css';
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
import { parsePublishedTheme } from '../../lib/platform-owner/themes';
import { SignOutForm } from '../../components/auth/SignOutForm';

type WorkspaceBrand = {
  color: string | undefined;
  cornerStyle: 'compact' | 'standard' | 'rounded';
  backgroundTone: 'neutral' | 'warm' | 'cool';
};

/** Published workspace branding + theme (spec 014 FR-008) for one workspace; defaults when unpublished. */
async function loadWorkspaceBrand(
  workspaceId: string | null,
): Promise<WorkspaceBrand> {
  let color: string | undefined;
  let cornerStyle: WorkspaceBrand['cornerStyle'] = 'standard';
  let backgroundTone: WorkspaceBrand['backgroundTone'] = 'neutral';
  if (workspaceId) {
    const client = await createSessionClient();
    if (client) {
      const [{ data, error }, { data: themeData, error: themeError }] =
        await Promise.all([
          client.rpc('branding_current_read', { workspace_id: workspaceId }),
          client.rpc('workspace_theme_current_read', {
            workspace_id: workspaceId,
          }),
        ]);
      if (
        !error &&
        data &&
        typeof data === 'object' &&
        'color' in data &&
        typeof data.color === 'string'
      ) {
        color = data.color;
      }
      if (
        !themeError &&
        themeData &&
        typeof themeData === 'object' &&
        'published' in themeData &&
        themeData.published === true
      ) {
        const theme = parsePublishedTheme({
          presetId: themeData.presetId,
          color: themeData.color,
          cornerStyle: themeData.cornerStyle,
          backgroundTone: themeData.backgroundTone,
        });
        color = theme.color;
        cornerStyle =
          theme.cornerStyle === 'tight'
            ? 'compact'
            : theme.cornerStyle === 'soft'
              ? 'rounded'
              : 'standard';
        backgroundTone = theme.backgroundTone;
      }
    }
  }
  return { color, cornerStyle, backgroundTone };
}

export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requireCachedActor();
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
    const client = await createSessionClient();
    const [workspacePage, account, staffNames] = client
      ? await Promise.all([
          loadSwitchableWorkspaces(client, actor, {
            limit: WORKSPACE_SWITCHER_PAGE_SIZE,
            ironGymLabel: messages['wo.ironGym'],
          }),
          client.auth.getUser(),
          readStaffDisplayNames(client, [actor.userId]),
        ])
      : [null, null, null];
    const workspaces =
      workspacePage?.status === 'ok' ? workspacePage.items : [];
    const workspacesHasMore =
      workspacePage?.status === 'ok' ? workspacePage.hasMore : false;
    const workspacesSearchable = workspacesHasMore;
    // Spec 014 FR-008: the WO's first active workspace (name order, as the pages default) brands the shell.
    const brandWorkspaceId =
      workspaces.find((workspace) =>
        actor.activeWorkspaceIds.includes(workspace.id),
      )?.id ??
      actor.activeWorkspaceIds[0] ??
      null;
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
        <WoShell
          theme={parseTheme(preferences.get(THEME_COOKIE)?.value)}
          actorRole={actor.role}
          profile={{
            userId: actor.userId,
            name: staffNames?.[actor.userId]?.trim() || messages['wo.owner'],
            role: messages['wo.owner'],
            email: account?.data.user?.email,
          }}
          workspaces={workspaces}
          workspacesHasMore={workspacesHasMore}
          workspacesSearchable={workspacesSearchable}
        >
          {children}
        </WoShell>
      </BrandScope>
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
