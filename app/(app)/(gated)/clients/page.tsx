import { PageHeader } from '../../../../components/ds/PageHeader';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Users, Plus } from 'lucide-react';
import { ClientsTable } from '../../../../components/clients-table/ClientsTable';
import { ClientsEmptyState } from '../../../../components/clients-table/ClientsEmptyState';
import { ClientsLoadError } from '../../../../components/clients-table/ClientsLoadError';
import { CLIENTS_PAGE_SIZE } from '../../../../lib/client-directory/table-columns';
import { buttonVariants } from '../../../../components/ds/Button';
import { parseSortParams } from '../../../../lib/client-directory/table-model';
import { clientsTableCopy } from '../../../../lib/client-directory/table-copy';
import { requireActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import { canReadDirectory } from '../../../../lib/client-directory/query';
import {
  loadClientDirectoryV2,
  loadPlatformClientDirectoryV2,
} from '../../../../lib/client-directory/service';
import { getClientTablePreferences } from '../../../../lib/client-directory/preferences';
import {
  groupPackageVersions,
  loadClientFilterOptions,
} from '../../../../lib/client-directory/filter-options';
import { loadClientTrainerFacets } from '../../../../lib/client-directory/trainer-facets';
import { isUuid } from '../../../../lib/client-access/portal-projection';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { Alert } from '../../../../components/ui/Alert';
import { EmptyState } from '../../../../components/ui/States';
import styles from '../../../../components/client-portal/client-portal.module.css';

type SearchValue = string | string[] | undefined;

/**
 * Staff client directory (S91 P04 WO table, v2 projection). One table for PO, WO and Trainer
 * (TP-PO-1 R1: the legacy v1 trainer directory is retired); search, filters and sort run in
 * the table through the v2 RPC, which keeps codes and trainer identities behind the owner wall.
 */
export default async function ClientDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: SearchValue;
    sort?: SearchValue;
    dir?: SearchValue;
    trainer?: SearchValue;
    scope?: SearchValue;
  }>;
}) {
  const actor = await requireActor();
  if (!actor.role || !roleHasCapability(actor.role, 'coaching_work'))
    notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const renderFailure = () => (
    <main className={styles.main}>
      <h1>{m['staff.clientDirectory.title']}</h1>
      <Alert tone="error" title={m['states.error.title']}>
        <p>{m['states.error.description']}</p>
        <Link href="/clients">{m['states.retry']}</Link>
      </Alert>
    </main>
  );

  const client = await createSessionClient();
  if (!client) return renderFailure();
  const params = await searchParams;
  // PO with no workspace in scope: every client on the platform (PO-BG-09).
  if (actor.role === 'platform_owner' && params.workspace === undefined) {
    const sort = parseSortParams(params);
    const copy = clientsTableCopy(locale);
    const canReassign = true;
    const [loaded, listed, pkgVersions, staffProfiles, unassignedRes] =
      await Promise.all([
        loadPlatformClientDirectoryV2(client, actor, {
          searchTokens: [],
          filters: {},
          sort,
          page: { limit: CLIENTS_PAGE_SIZE, cursor: null },
        }),
        client.from('workspaces').select('id,name').order('name'),
        client.from('package_versions').select('id,name_en,duration_days'),
        client
          .from('staff_profiles')
          .select('user_id,full_name')
          .order('full_name'),
        client
          .from('clients')
          .select('id', { count: 'exact', head: true })
          .is('responsible_trainer_id', null)
          .eq('deletion_state', 'active'),
      ]);
    const allWorkspacesSubtitle =
      locale === 'ar' ? 'كل المساحات' : 'All workspaces';
    if (loaded.status !== 'ok') {
      return (
        <main
          className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
          data-tour="wo-clients-title"
        >
          <PageHeader
            icon={<Users />}
            title={copy.title}
            subtitle={allWorkspacesSubtitle}
          />
          <ClientsLoadError locale={locale} />
        </main>
      );
    }
    const trainers = (staffProfiles.data ?? [])
      .filter((p) => Boolean(p.user_id))
      .map((p) => ({
        id: p.user_id,
        name: p.full_name?.trim() || p.user_id,
      }));
    return (
      <main
        className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
        data-tour="wo-clients-title"
      >
        <PageHeader
          icon={<Users />}
          title={copy.title}
          subtitle={allWorkspacesSubtitle}
        />
        <ClientsTable
          key="po-all-workspaces"
          platformMode
          workspaces={listed.data ?? []}
          rows={loaded.rows}
          nextCursor={loaded.nextCursor}
          locale={locale}
          workspaceId={null}
          sort={sort}
          canAdd={false}
          canReassignTrainer={canReassign}
          filterOptions={{
            packages: groupPackageVersions(pkgVersions.data ?? []),
            trainers,
          }}
          initialTrainerFacets={{
            status: 'ok',
            trainers,
            unassignedCount: unassignedRes.count ?? 0,
          }}
        />
      </main>
    );
  }
  let workspaces: { id: string; name: string }[];
  try {
    const listed = await client
      .from('workspaces')
      .select('id,name')
      .order('name');
    if (listed.error || !listed.data) return renderFailure();
    const withRequested = await ensureRequestedWorkspace(
      client,
      actor,
      listed.data,
      params.workspace,
    );
    workspaces = withRequested.filter((w) =>
      authorize(actor, 'coaching_work', w.id),
    );
  } catch {
    return renderFailure();
  }
  if (!workspaces.length)
    return (
      <main className={styles.main}>
        <h1>{m['staff.clientDirectory.title']}</h1>
        <EmptyState title={m['registration.noWorkspace']} />
      </main>
    );

  const workspaceId =
    params.workspace === undefined ? workspaces[0]!.id : params.workspace;
  if (
    typeof workspaceId !== 'string' ||
    !workspaces.some((w) => w.id === workspaceId) ||
    !canReadDirectory(actor, workspaceId)
  )
    notFound();

  // S91 P04 + TP-PO-1 R1: one directory for every coaching role — the WO table fed by the v2
  // projection. Trainers get its trainer mode (all workspace clients, Decision A; My clients
  // scope + marker; no other trainers' identities, no add/import/reassign).
  const trainerView =
    actor.role === 'trainer'
      ? { role: 'trainer' as const, userId: actor.userId }
      : null;
  const sort = parseSortParams(params);
  // Team Overview deep link: pre-apply the trainer filter (the RPC stays workspace-scoped; owners only).
  const trainerId =
    !trainerView && typeof params.trainer === 'string' && isUuid(params.trainer)
      ? params.trainer
      : null;
  const load = (filters: { trainerIds?: string[] }) =>
    loadClientDirectoryV2(client, actor, {
      workspaceId,
      searchTokens: [],
      filters,
      sort,
      page: { limit: CLIENTS_PAGE_SIZE, cursor: null },
    });
  // Trainers open on "My clients"; with nothing assigned (or ?scope=all) they open on the whole workspace.
  let initialMine = trainerView !== null && params.scope !== 'all';
  let loaded = await load(
    trainerView
      ? initialMine
        ? { trainerIds: [trainerView.userId] }
        : {}
      : trainerId
        ? { trainerIds: [trainerId] }
        : {},
  );
  if (
    trainerView &&
    initialMine &&
    params.scope === undefined &&
    loaded.status === 'ok' &&
    loaded.rows.length === 0
  ) {
    initialMine = false;
    loaded = await load({});
  }
  if (loaded.status === 'not_permitted' || loaded.status === 'invalid_input')
    notFound();
  const canAdd = authorize(actor, 'approve_registration', workspaceId);
  if (loaded.status !== 'ok')
    // ERR-02: a failed load is its own state (not empty, not 404) and its Retry re-runs the server load.
    return (
      <main className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14">
        <PageHeader icon={<Users />} title={clientsTableCopy(locale).title} />
        <ClientsLoadError locale={locale} />
      </main>
    );
  // P04b + S92 BE-07: per-user column layout, Package facets and Trainer facets are loaded with the page so the first paint is final.
  const [prefs, facets, trainerFacets] = await Promise.all([
    getClientTablePreferences({ workspaceId, tableKey: 'clients' }),
    loadClientFilterOptions({ workspaceId }),
    trainerView
      ? Promise.resolve({ status: 'unavailable' as const })
      : loadClientTrainerFacets(client, actor, workspaceId),
  ]);
  return (
    <main
      className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
      data-tour="wo-clients-title"
    >
      <PageHeader
        icon={<Users />}
        title={clientsTableCopy(locale).title}
        subtitle={
          <bdi>
            {workspaces.find((workspace) => workspace.id === workspaceId)?.name}
          </bdi>
        }
        actions={
          canAdd && (
            <Link
              className={buttonVariants({ variant: 'filled', size: 'md' })}
              href={`/clients/add?workspace=${workspaceId}`}
            >
              <Plus size={16} aria-hidden />
              {m['staff.clientDirectory.add']}
            </Link>
          )
        }
      />
      {loaded.rows.length === 0 && !trainerId && !initialMine ? (
        // C10: an empty directory keeps the table shape and offers Add Client + CSV Import.
        <ClientsEmptyState
          locale={locale}
          workspaceId={workspaceId}
          canAdd={canAdd}
        />
      ) : (
        <ClientsTable
          key={`${workspaceId}:${trainerId ?? ''}`}
          initialTrainerId={trainerId}
          viewer={trainerView}
          initialMine={initialMine}
          rows={loaded.rows}
          nextCursor={loaded.nextCursor}
          locale={locale}
          workspaceId={workspaceId}
          sort={sort}
          canAdd={canAdd}
          initialPreferences={prefs.status === 'ok' ? prefs.preferences : null}
          filterOptions={
            facets.status === 'ok'
              ? {
                  packages: facets.packages,
                  trainers:
                    trainerFacets.status === 'ok'
                      ? trainerFacets.trainers.map((t) => ({
                          id: t.id,
                          name: t.displayName,
                        }))
                      : [],
                }
              : null
          }
          initialTrainerFacets={
            trainerView
              ? null
              : trainerFacets.status === 'ok'
                ? {
                    status: 'ok',
                    trainers: trainerFacets.trainers.map((t) => ({
                      id: t.id,
                      name: t.displayName,
                    })),
                    unassignedCount: trainerFacets.unassignedCount,
                  }
                : { status: 'unavailable' }
          }
        />
      )}
    </main>
  );
}
