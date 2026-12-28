import { notFound } from 'next/navigation';
import { LiveDaylight } from '../../../../components/po/daylight/LiveDaylight';
import { requireActor } from '../../../../lib/auth/actor';
import { askFrom } from '../../../../lib/platform-owner/directory';
import { readFirst } from '../../../../lib/platform-owner/directory.server';
import { isUuid } from '../../../../lib/registration-links/validation';

type Search = Record<string, string | string[] | undefined>;

/** Every workspace of the platform: found, compared, opened, changed and created in one place. */
export default async function WorkspacesPage({
  searchParams,
}: {
  searchParams?: Promise<Search>;
} = {}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const params = (await searchParams) ?? {};
  const { by, q, only } = askFrom(params);
  /* Links from elsewhere name one by `workspace`, the page itself by `open`. */
  const one = params.open ?? params.workspace;
  return (
    <LiveDaylight
      start={await readFirst(params, isUuid(one) ? one : null)}
      view={{ by, q, only }}
    />
  );
}
