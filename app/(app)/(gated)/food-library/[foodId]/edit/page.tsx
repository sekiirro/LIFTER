import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../../../../../../lib/auth/actor';
import { isUuid } from '../../../../../../lib/client-notes/validation';

/** Editing happens inside the library; this address leads there. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ foodId: string }>;
  searchParams: Promise<{ workspace?: string }>;
}) {
  const [, { foodId }, query] = await Promise.all([
    requireActor(),
    params,
    searchParams,
  ]);
  if (!isUuid(foodId)) notFound();
  const to = new URLSearchParams({ food: foodId, edit: '1' });
  if (query.workspace) to.set('workspace', query.workspace);
  redirect(`/food-library?${to}`);
}
