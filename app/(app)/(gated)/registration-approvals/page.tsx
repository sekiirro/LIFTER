import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import {
  readRegistrationApprovalInbox,
  type InboxQuery,
  type InboxSort,
} from '../../../../lib/registration-approval/read';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { Button } from '../../../../components/ds/Button';
import { WorkspaceRouteSelect } from '../../../../components/owner-operations/WorkspaceRouteSelect';
import { RegistrationInbox } from '../../../../components/approvals/inbox/RegistrationInbox';
import { isUuid } from '../../../../lib/registration-links/validation';
import Loading from './loading';

export default async function RegistrationApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
    q?: string | string[];
    package?: string | string[];
    currency?: string | string[];
    sort?: string | string[];
    page?: string | string[];
    __state?: string | string[];
    review?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !roleHasCapability(actor.role, 'approve_registration') ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
  )
    notFound();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const query = await searchParams;
  const workspaces = await loadWorkspaces(
    actor.role === 'platform_owner' ? undefined : actor.activeWorkspaceIds,
    actor,
    query.workspace,
  );
  const main = (children: React.ReactNode) => (
    <main className="grid w-full min-w-0 content-start">{children}</main>
  );
  const notice = (text: string) => (
    <p
      role="alert"
      className="m-0 rounded-xl continuous bg-red-tinted px-4 py-3 text-subheadline text-red-text"
    >
      {text}
    </p>
  );
  if (!workspaces && actor.role === 'workspace_owner')
    throw new Error('registration_approvals_unavailable');
  if (!workspaces) return main(notice(m['registrationApproval.unavailable']));
  if (!workspaces.length)
    return main(
      <p
        role="status"
        className="m-0 py-10 text-center text-headline text-label"
      >
        {m['registrationApproval.noWorkspace']}
      </p>,
    );
  // Dev-only state harness for evidence captures (never active in production builds).
  if (process.env.NODE_ENV !== 'production') {
    if (query.__state === 'error') throw new Error('P09 forced fetch error');
    if (query.__state === 'loading') return <Loading />;
  }
  const requested = query.workspace;
  const workspaceId = requested ?? workspaces[0]!.id;
  if (
    typeof workspaceId !== 'string' ||
    !workspaces.some((workspace) => workspace.id === workspaceId)
  )
    notFound();
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : '';
  const sort = (
    ['newest', 'oldest', 'payment_low', 'payment_high'] as const
  ).find((value) => value === one(query.sort));
  const currency = /^[A-Z]{3}$/.test(one(query.currency))
    ? one(query.currency)
    : null;
  const page = Number(one(query.page) || '1');
  const inboxQuery: InboxQuery = {
    workspaceId,
    status:
      one(query.tab) === 'approved' || one(query.tab) === 'rejected'
        ? (one(query.tab) as 'approved' | 'rejected')
        : 'pending-approval',
    search: one(query.q).slice(0, 200),
    packageName: one(query.package) || null,
    currency,
    // Amount order is only defined inside one currency.
    sort:
      sort && (currency || !sort.startsWith('payment_'))
        ? (sort as InboxSort)
        : one(query.tab) === 'approved' || one(query.tab) === 'rejected'
          ? 'newest'
          : 'oldest', // Pending default: waiting longest.
    page: Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1,
  };
  if (
    query.review !== undefined &&
    (typeof query.review !== 'string' || !isUuid(query.review))
  )
    notFound();
  const result = await readRegistrationApprovalInbox(inboxQuery);
  if (result.status === 'unavailable' && actor.role === 'workspace_owner')
    throw new Error('registration_approvals_unavailable');
  if (result.status !== 'ok')
    return main(
      notice(
        m[
          result.status === 'not_permitted'
            ? 'registrationApproval.notPermitted'
            : 'registrationApproval.unavailable'
        ],
      ),
    );
  return main(
    <>
      {/* PO and WO scope through the shell workspace switcher; Sales keeps the route picker. */}
      {actor.role !== 'workspace_owner' && actor.role !== 'platform_owner' && (
        <form method="get" className="flex flex-wrap items-center gap-3">
          <WorkspaceRouteSelect
            label={m['registrationApproval.workspace']}
            closeLabel={m['auth.close']}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            workspaces={workspaces}
            defaultValue={workspaceId}
          />
          <Button type="submit" variant="gray">
            {m['packages.select']}
          </Button>
        </form>
      )}
      <RegistrationInbox
        key={workspaceId}
        initialData={result}
        initialQuery={{ ...inboxQuery, page: result.page }}
        initialNow={Date.now()}
        initialReviewId={query.review as string | undefined}
        messages={m}
        locale={locale}
        role={actor.role}
        workspaceName={
          workspaces.find((workspace) => workspace.id === workspaceId)!.name
        }
      />
    </>,
  );
}

async function loadWorkspaces(
  ids: readonly string[] | undefined,
  actor: Awaited<ReturnType<typeof requireActor>>,
  requested?: string | string[],
) {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const query = client.from('workspaces').select('id,name').order('name');
    const result = ids ? await query.in('id', [...ids]) : await query;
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
