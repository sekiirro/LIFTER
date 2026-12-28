import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../../lib/workspaces/switcher';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { buttonVariants } from '../../../../../components/ds/Button';
import { AlertNotification } from '../../../../../components/ui/AlertNotification';
import { ReportsBoard } from '../../../../../components/reports-wo/ReportsBoard';
import { loadOwnerBoard } from '../../../../../components/reports-wo/load';

type Search = {
  workspace?: string | string[];
  month?: string | string[];
  drilldown?: string | string[];
};

function cairoMonth() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${year}-${month}`;
}

function validMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function denied(locale: 'ar' | 'en', message: string) {
  return (
    <main
      className="mx-auto grid w-full max-w-5xl gap-4 px-4 pt-6 sm:px-6"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <PermissionDenied title={message} />
    </main>
  );
}

function loadFailure(
  locale: 'ar' | 'en',
  title: string,
  message: string,
  retry: string,
) {
  return (
    <main
      className="mx-auto grid w-full max-w-5xl justify-items-start gap-4 px-4 pt-6 sm:px-6"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <h1 className="m-0 text-title-1 text-label">{title}</h1>
      <AlertNotification tone="error" title={message} dismissible={false} />
      <a
        href="/reports"
        className={buttonVariants({
          variant: 'gray',
          size: 'lg',
          className: 'max-lg:min-h-11',
        })}
      >
        {retry}
      </a>
    </main>
  );
}

/** A workspace owner's own report. For the platform owner the layout draws Money instead. */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const actor = await requireActor();
  if (actor.role === 'platform_owner') return null;
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);

  // This wall precedes workspace reads and every reporting RPC.
  if (actor.role !== 'workspace_owner')
    return denied(locale, m['reports.denied']);

  const params = await searchParams;
  const target = params.workspace;
  // Only their own workspaces, one at a time.
  if (
    target === 'all' ||
    params.drilldown !== undefined ||
    actor.activeWorkspaceIds.length === 0 ||
    (target !== undefined &&
      (typeof target !== 'string' ||
        !actor.activeWorkspaceIds.includes(target)))
  )
    notFound();

  const month = validMonth(params.month) ? params.month : cairoMonth();
  const client = await createSessionClient();
  if (!client) return denied(locale, m['reports.denied']);
  const failed = () =>
    loadFailure(
      locale,
      m['reports.title'],
      m['reports.collections.loadError'],
      m['packages.retry'],
    );
  const listed = await client
    .from('workspaces')
    .select('id,name')
    .order('name')
    .in('id', actor.activeWorkspaceIds);
  if (listed.error) return failed();
  const workspaces = await ensureRequestedWorkspace(
    client,
    actor,
    listed.data ?? [],
    target,
  );
  if (workspaces.length === 0) notFound();
  const workspaceId = target ?? workspaces[0]!.id;
  if (
    !workspaces.some((workspace) => workspace.id === workspaceId) ||
    !actor.activeWorkspaceIds.includes(workspaceId)
  )
    notFound();

  const board = await loadOwnerBoard(client, workspaceId, month);
  if (!board) return failed();
  return (
    <ReportsBoard
      data={board}
      workspaces={workspaces.map(({ id, name }) => ({ id, name }))}
      locale={locale}
    />
  );
}
