import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { LiveApprovals } from '../../../../components/po/approvals/LiveApprovals';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { requireActor } from '../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import {
  lookUp,
  queryFrom,
} from '../../../../lib/platform-owner/registration-approvals';
import { readRegistrations } from '../../../../lib/platform-owner/registration-approvals.server';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import {
  readRegistrationApprovalInbox,
  type InboxQuery,
  type InboxSort,
} from '../../../../lib/registration-approval/read';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { RegistrationInbox } from '../../../../components/approvals/inbox/RegistrationInbox';
import { isUuid } from '../../../../lib/registration-links/validation';
import { cachedWorkspaceCheck } from '../../../../lib/route-gate/cached-reads';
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
  // One workspace's queue. Without one the Platform Owner is asked, never given the first.
  if (actor.role === 'platform_owner' && query.workspace === undefined)
    return <ChooseWorkspace page="approvals" />;
  // The Arrival. What follows it is the Workspace Owner's own page.
  if (actor.role === 'platform_owner') {
    const { workspace, review } = query;
    if (
      typeof workspace !== 'string' ||
      !isUuid(workspace) ||
      (review !== undefined && !isUuid(review))
    )
      notFound();
    // Not being able to look is not the same as not being there: the page then says that it didn't load.
    const there = await cachedWorkspaceCheck(workspace).catch(() => null);
    if (there?.status === 'ok' && !there.exists) notFound();
    const get = (key: string) => query[key as keyof typeof query];
    const asked = queryFrom(get);
    const find = typeof review === 'string' ? review : null;
    return (
      <LiveApprovals
        key={workspace}
        who={actor.userId}
        ws={workspace}
        query={asked}
        find={find}
        first={readRegistrations(workspace, asked, lookUp(get) ? find : null)}
      />
    );
  }
  const workspaces = await loadWorkspaces(actor, query.workspace);
  const main = (children: React.ReactNode) => (
    <main className="grid w-full min-w-0 content-start">{children}</main>
  );
  if (!workspaces) throw new Error('registration_approvals_unavailable');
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
  if (result.status === 'unavailable')
    throw new Error('registration_approvals_unavailable');
  if (result.status !== 'ok')
    return main(
      <p
        role="alert"
        className="m-0 rounded-xl continuous bg-red-tinted px-4 py-3 text-subheadline text-red-text"
      >
        {m['registrationApproval.notPermitted']}
      </p>,
    );
  return main(
    <RegistrationInbox
      key={workspaceId}
      initialData={result}
      initialQuery={{ ...inboxQuery, page: result.page }}
      initialNow={Date.now()}
      initialReviewId={query.review as string | undefined}
      messages={m}
      locale={locale}
      workspaceName={
        workspaces.find((workspace) => workspace.id === workspaceId)!.name
      }
    />,
  );
}

async function loadWorkspaces(
  actor: Awaited<ReturnType<typeof requireActor>>,
  requested?: string | string[],
) {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const result = await client
      .from('workspaces')
      .select('id,name')
      .order('name')
      .in('id', [...actor.activeWorkspaceIds]);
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
