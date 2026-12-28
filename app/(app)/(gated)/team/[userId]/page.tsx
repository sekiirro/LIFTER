import { notFound, redirect } from 'next/navigation';
import { getActor } from '../../../../../lib/auth/actor';
import { isUuid } from '../../../../../lib/platform-owner/team';

/** Links to one person open them on the Team page. Other roles never reach a person page. */
export default async function PersonPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  if ((await getActor())?.role !== 'platform_owner' || !isUuid(userId))
    notFound();
  redirect(`/team?person=${userId}`);
}
