import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { requireActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import {
  listRegistrationLinks,
  loadLinkOffers,
} from '../../../../lib/registration-links/list';
import { emptyQuery } from '../../../../lib/registration-links/list-model';
import { isUuid } from '../../../../lib/registration-links/validation';
import { getMessages } from '../../../../lib/i18n/index';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { EmptyState } from '../../../../components/ui/States';
import { Alert } from '../../../../components/ui/Alert';
import { RegistrationLinksManager } from '../../../../components/registration-links/RegistrationLinksManager';
import styles from '../../../../components/registration-links/links.module.css';
import { LiveLinks } from '../../../../components/po/links/LiveLinks';
import { readLinksFirst } from '../../../../lib/platform-owner/registration-links.server';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { workspaceIsThere } from '../../../../lib/platform-owner/workspace-studio-page.server';
const mainClass =
  'mx-auto flex w-full min-w-0 max-w-[56rem] flex-col gap-4 px-4 py-6 md:px-5 md:py-8';
export default async function RegistrationLinksPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  // TP-PO-1: trainers hold no registration-link capability anywhere, so the route is absent.
  if (
    !actor.role ||
    !roleHasCapability(actor.role, 'generate_registration_link')
  )
    notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value),
    m = getMessages(locale);
  const failure = (
    <main className={mainClass}>
      <h1 className="m-0 text-title-1 text-label">{m['registration.title']}</h1>
      <Alert tone="error" title={m['registration.unavailable']} />
      <a
        href="/registration-links"
        className="w-fit text-subheadline font-medium text-[var(--tint-text)]"
      >
        {m['registration.reload']}
      </a>
    </main>
  );
  const params = await searchParams;
  if (actor.role === 'platform_owner' && params.workspace === undefined)
    return <ChooseWorkspace page="registrationLinks" />;
  // One page for the Platform Owner and the owners of gyms. What follows them belongs to Sales.
  if (actor.role === 'platform_owner') {
    const { workspace } = params;
    if (!isUuid(workspace) || (await workspaceIsThere(workspace)) === false)
      notFound();
    return <LiveLinks ws={workspace} first={readLinksFirst(workspace)} />;
  }
  if (actor.role === 'workspace_owner') {
    const { workspace } = await ownerContext(params.workspace, actor);
    if (!workspace) return <EmptyState title={m['registration.noWorkspace']} />;
    return (
      <LiveLinks
        key={workspace}
        ws={workspace}
        first={readLinksFirst(workspace)}
      />
    );
  }
  let workspaces: { id: string; name: string }[];
  try {
    const client = await createSessionClient();
    if (!client) return failure;
    const r = await client.from('workspaces').select('id,name').order('name');
    if (r.error || !r.data) return failure;
    const withRequested = await ensureRequestedWorkspace(
      client,
      actor,
      r.data,
      params.workspace,
    );
    workspaces = withRequested.filter((w) =>
      authorize(actor, 'generate_registration_link', w.id),
    );
  } catch {
    return failure;
  }
  if (!workspaces.length)
    return (
      <main className={mainClass}>
        <h1 className="m-0 text-title-1 text-label">
          {m['registration.title']}
        </h1>
        <EmptyState title={m['registration.noWorkspace']} />
      </main>
    );
  const workspaceId =
    params.workspace === undefined ? workspaces[0]!.id : params.workspace;
  if (
    !isUuid(workspaceId) ||
    !workspaces.some((w) => w.id === workspaceId) ||
    !authorize(actor, 'generate_registration_link', workspaceId)
  )
    notFound();
  const [offers, list] = await Promise.all([
    loadLinkOffers(actor, workspaceId),
    listRegistrationLinks(actor, emptyQuery(workspaceId)),
  ]);
  if (!offers || list.status !== 'ok') return failure;
  return (
    <main className={`${styles.surface} pb-24 md:pb-0`}>
      <RegistrationLinksManager
        key={`${actor.userId}:${workspaceId}`}
        workspaceId={workspaceId}
        workspaces={workspaces}
        offers={offers}
        initial={list.data}
        canSchedule={authorize(
          actor,
          'configure_installment_schedule',
          workspaceId,
        )}
        canSeeCommission={false}
        locale={locale}
      />
    </main>
  );
}
