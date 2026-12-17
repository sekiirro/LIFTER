import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { AddFoodView } from '../../../../../components/food-library/AddFoodView';
import { readFoodEditorDraft } from '../../../../../lib/food-library/read-editor';
import { search } from '../../../../../lib/catalog/server';
import { authorize } from '../../../../../lib/auth/authorize';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../../lib/workspaces/switcher';
import { requireActor } from '../../../../../lib/auth/actor';
import { isUuid } from '../../../../../lib/client-notes/validation';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; from?: string }>;
}) {
  const [actor, params, store] = await Promise.all([
    requireActor(),
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  // F16 FR-006/FR-021: any staff member with coaching_work (Workspace Owner
  // included) may add global foods; they pick a current workspace as origin.
  const session = await createSessionClient();
  if (!session) notFound();
  const listed = await session
    .from('workspaces')
    .select('id,name')
    .order('name');
  if (listed.error || !listed.data) notFound();
  const withRequested = await ensureRequestedWorkspace(
    session,
    actor,
    listed.data,
    params.workspace,
  );
  const eligible = withRequested
    .filter(
      ({ id }) =>
        (actor.role === 'platform_owner' ||
          actor.activeWorkspaceIds.includes(id)) &&
        isUuid(id) &&
        authorize(actor, 'coaching_work', id),
    )
    .map(({ id }) => id);
  if (!eligible.length) notFound();
  const workspaces = withRequested
    .filter(({ id }) => eligible.includes(id))
    .map(({ id, name }) => ({
      id,
      label: name ?? m['registration.workspace'],
    }));
  const workspaceId =
    params.workspace && eligible.includes(params.workspace)
      ? params.workspace
      : eligible[0];
  if (params.from && !isUuid(params.from)) notFound();
  const source = params.from
    ? await readFoodEditorDraft(session, params.from)
    : null;
  if (params.from && !source) notFound();
  const catalog = await search({
    kind: 'food',
    query: '',
    filters: { page_size: 50 },
  });
  const products =
    catalog.status === 'ok' && Array.isArray(catalog.data)
      ? [
          ...new Set(
            catalog.data.flatMap(({ result_payload }) => {
              const identity = result_payload?.product_identity_norm;
              return typeof identity === 'string' && identity ? [identity] : [];
            }),
          ),
        ]
      : [];

  return (
    <AddFoodView
      products={products}
      initialDraft={source?.draft}
      locale={locale}
      workspaceId={workspaceId ?? null}
      role={
        actor.role === 'platform_owner'
          ? 'po'
          : actor.role === 'trainer'
            ? 'trainer'
            : 'workspace_owner'
      }
      workspaces={workspaces}
    />
  );
}
