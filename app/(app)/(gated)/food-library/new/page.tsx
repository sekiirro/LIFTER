import { redirect } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { isUuid } from '../../../../../lib/client-notes/validation';

/** Writing a food happens inside the library; this address leads there. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; from?: string }>;
}) {
  const [, params] = await Promise.all([requireActor(), searchParams]);
  const to = new URLSearchParams({ new: '1' });
  if (params.from && isUuid(params.from)) to.set('from', params.from);
  if (params.workspace) to.set('workspace', params.workspace);
  redirect(`/food-library?${to}`);
}
