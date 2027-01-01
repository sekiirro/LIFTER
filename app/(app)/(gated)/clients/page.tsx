import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  GymListPage,
  ListPage,
} from '../../../../components/po/clients/ListPage';
import { CoachListPage } from '../../../../components/tp/clients/CoachListPage';
import { requireActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import { canReadDirectory } from '../../../../lib/client-directory/query';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { Alert } from '../../../../components/ui/Alert';
import { EmptyState } from '../../../../components/ui/States';
import styles from '../../../../components/client-portal/client-portal.module.css';

type SearchValue = string | string[] | undefined;

/**
 * Clients. Both owners open the owners' list (ListPage: every gym for the Platform Owner, their own gym for a Workspace Owner).
 * A coach opens the same list on T02-B's reads (CoachListPage), which never name another coach.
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
    coach?: SearchValue;
    [key: string]: SearchValue;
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
  if (actor.role === 'platform_owner')
    return <ListPage client={client} actor={actor} query={params} />;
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

  if (actor.role === 'workspace_owner')
    return (
      <GymListPage
        client={client}
        actor={actor}
        query={params}
        ws={workspaces.find((w) => w.id === workspaceId)!}
        workspaces={workspaces}
      />
    );

  if (actor.role !== 'trainer') notFound();
  /* A coach: the same list behind T02-B's door, on everybody in the gym (decision 20). */
  return (
    <CoachListPage
      session={client}
      me={actor.userId}
      query={params}
      ws={workspaces.find((w) => w.id === workspaceId)!}
    />
  );
}
