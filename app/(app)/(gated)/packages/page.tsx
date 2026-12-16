import { cookies } from 'next/headers';
import { forbidden } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import { loadPackageStudio } from '../../../../lib/platform-owner/packages.server';
import { isUuid } from '../../../../lib/packages/validation';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { EmptyState } from '../../../../components/ui/States';
import { Alert } from '../../../../components/ui/Alert';
import { OwnerPackages } from '../../packages/OwnerPackages';
import { PackagesStudio } from '../../../../components/po/packages/PackagesStudio';
import styles from '../../packages/packages.module.css';
export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    package?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role === 'workspace_owner')
    return OwnerPackages({ actor, query: await searchParams });
  if (actor.role !== 'platform_owner') forbidden();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const failure = (
    <main className={styles.main}>
      <h1>{m['packages.title']}</h1>
      <Alert tone="error" title={m['packages.unavailable']} />
      <a href="/packages">{m['packages.retry']}</a>
    </main>
  );
  const params = await searchParams;
  const workspaces = await loadWorkspaces(actor, params.workspace);
  if (!workspaces) return failure;
  if (workspaces.length === 0)
    return (
      <main className={styles.main}>
        <h1>{m['packages.title']}</h1>
        <EmptyState title={m['packages.noWorkspace']} />
      </main>
    );
  const workspaceId =
    params.workspace === undefined ? workspaces[0]!.id : params.workspace;
  if (!isUuid(workspaceId) || !workspaces.some((w) => w.id === workspaceId))
    return failure;
  // P9-1: the Platform Owner package studio (W9 rebuild) over the same F09 reads and actions.
  const studio = await loadPackageStudio(
    actor,
    workspaceId,
    workspaces.find((w) => w.id === workspaceId)?.name ?? '',
  );
  if (studio.status !== 'ok') return failure;
  return <PackagesStudio key={workspaceId} data={studio.data} />;
}
async function loadWorkspaces(
  actor: Awaited<ReturnType<typeof requireActor>>,
  requested?: string | string[],
): Promise<{ id: string; name: string }[] | null> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const result = await client
      .from('workspaces')
      .select('id,name')
      .order('name');
    if (result.error || !result.data) return null;
    return await ensureRequestedWorkspace(
      client,
      actor,
      result.data,
      requested,
    );
  } catch {
    return null;
  }
}
