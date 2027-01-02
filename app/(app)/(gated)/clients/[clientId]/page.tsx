import '../../../../../components/ds/ds.css';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { FilePage } from '../../../../../components/po/clients/FilePage';
import {
  CoachFilePage,
  passOver,
} from '../../../../../components/tp/client-file/CoachFilePage';
import { getActor } from '../../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../../lib/auth/capabilities';
import { resolveStaffClientContext } from '../../../../../lib/client-notes/client-details-context';
import { isUuid } from '../../../../../lib/client-notes/validation';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { readCachedStaffClientContext } from '../../../../../lib/route-gate/cached-reads';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { clientRouteWorkspaceHref } from '../../../../../lib/workspaces/client-route-workspace';

/** One client. The same file for everybody on the staff; each reader has a door of their own to it (FilePage, CoachFilePage). */
export default async function ClientDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { clientId } = await params;
  if (!isUuid(clientId)) notFound();

  const actor = await getActor();
  if (!actor?.role || !roleHasCapability(actor.role, 'coaching_work'))
    notFound();

  const session = await createSessionClient();
  if (!session) notFound();
  const query = (await searchParams) ?? {};
  const contextResult = await readCachedStaffClientContext(clientId);
  if (!contextResult) notFound();
  if (contextResult.error) throw new Error('Client context unavailable');
  const clientContext = resolveStaffClientContext(
    actor,
    clientId,
    contextResult.data,
  );
  if (!clientContext)
    return (
      (actor.role === 'trainer' ? passOver(clientId, query) : null) ??
      notFound()
    );

  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const label = getMessages(locale)['clientNotes.loading'];
  const { workspaceId } = clientContext;
  // D01-002: the client's own (already authorized) workspace wins over a stale shell selection.
  const href = clientRouteWorkspaceHref(
    `/clients/${clientId}`,
    query,
    workspaceId,
  );
  if (href) redirect(href);
  if (actor.role === 'trainer')
    return (
      <CoachFilePage
        session={session}
        me={actor.userId}
        ws={workspaceId}
        id={clientId}
        query={query}
        locale={locale}
        label={label}
      />
    );
  if (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner')
    notFound();
  return (
    <FilePage
      session={session}
      actor={actor}
      ws={workspaceId}
      id={clientId}
      query={query}
      locale={locale}
      label={label}
    />
  );
}
