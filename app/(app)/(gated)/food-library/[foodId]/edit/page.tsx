import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { AddFoodView } from '../../../../../../components/food-library/AddFoodView';
import { requireActor } from '../../../../../../lib/auth/actor';
import { isUuid } from '../../../../../../lib/client-notes/validation';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';
import { readFoodEditorDraft } from '../../../../../../lib/food-library/read-editor';
import { ownerContext } from '../../../../../../lib/owner-operations/read';
import { createSessionClient } from '../../../../../../lib/supabase/server';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ foodId: string }>;
  searchParams: Promise<{ workspace?: string }>;
}) {
  const [actor, { foodId }, query, store] = await Promise.all([
    requireActor(),
    params,
    searchParams,
    cookies(),
  ]);
  if (
    (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner') ||
    !isUuid(foodId)
  )
    notFound();
  const [{ workspace }, session] = await Promise.all([
    ownerContext(query.workspace, actor),
    createSessionClient(),
  ]);
  if (!session) notFound();
  const allowed = await session.rpc('catalog_can_version_food', {
    p_food_id: foodId,
  });
  if (!allowed.data || allowed.error) notFound();
  const record = await readFoodEditorDraft(session, foodId);
  if (!record) notFound();
  return (
    <AddFoodView
      locale={parseLocale(store.get(LOCALE_COOKIE)?.value)}
      workspaceId={workspace ?? null}
      initialDraft={record.draft}
      role={actor.role === 'platform_owner' ? 'po' : 'workspace_owner'}
      workspaces={[]}
      edit={{ id: foodId, version: record.version }}
    />
  );
}
