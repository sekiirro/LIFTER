import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ClientPlans } from '../../../app/(app)/clients/[clientId]/ClientPlans';
import { groupPackageVersions } from '../../../lib/client-directory/filter-options';
import { readListAddress } from '../../../lib/client-directory/list-address';
import { toRequestFilters } from '../../../lib/client-directory/table-filters';
import {
  readClientAnswers,
  readClientFile,
} from '../../../lib/client-file/read.server';
import { readListPlace } from '../../../lib/client-directory/owner-list.server';
import type { Actor } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import { LabSkeleton } from '../../plans/nutrition/nx/Skeleton';
import { WorkoutLabSkeleton } from '../../workout-lab/Skeleton';
import { LabHead } from './LabHead';
import { GymClient } from './GymClient';
import { LiveClient } from './LiveClient';
import { isOwed, type Life } from './model';
import type { createSessionClient } from '../../../lib/supabase/server';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const parse = (text: string): Query => {
  const q: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(text)) (q[k] ??= []).push(v);
  return q;
};

/** Who stands before and after this client in the list they were opened from. */
async function placeOf(
  session: Session,
  actor: Actor,
  list: string,
  ws: string,
  id: string,
) {
  const q = parse(list),
    a = readListAddress(q),
    gym = list ? one(q.workspace) : ws;
  let groups: Record<string, string[]> = {};
  if (a.filters.packageIds.length) {
    let read = session
      .from('package_versions')
      .select('id,name_en,duration_days');
    if (gym && isUuid(gym)) read = read.eq('workspace_id', gym);
    groups = Object.fromEntries(
      groupPackageVersions((await read).data ?? []).map((g) => [
        g.key,
        g.versionIds,
      ]),
    );
  }
  /* The Platform Owner's list can hold every gym. An owner's is one gym, and the question may not name it. */
  const everywhere = actor.role === 'platform_owner';
  return readListPlace(
    session,
    actor,
    everywhere ? null : ws,
    {
      searchTokens: a.tokens,
      filters: {
        ...toRequestFilters(a.filters, groups),
        ...(everywhere && gym && isUuid(gym) ? { workspaceIds: [gym] } : {}),
        ...(a.within ? { expiringHours: a.within } : {}),
      },
      sort: a.sort,
    },
    id,
  );
}

/** One client, for both owners. The two Labs are the ones everybody uses; only the bar above them is this page's. */
export async function FilePage({
  session,
  actor,
  ws,
  id,
  query,
  locale,
  label,
}: {
  session: Session;
  actor: Actor;
  ws: string;
  id: string;
  query: Query;
  locale: 'en' | 'ar';
  /** Said while a Lab is still coming. */
  label: string;
}) {
  const tab = one(query.tab),
    list = (one(query.list) ?? '').slice(0, 4000),
    from = one(query.from) === 'priority' ? ('priority' as const) : null,
    place = placeOf(session, actor, list, ws, id);
  if (tab === 'nutrition' || tab === 'workout') {
    const at = await place,
      name = at?.me?.name ?? '';
    return (
      <main
        className="mx-auto grid w-full min-w-0 grid-rows-[auto_1fr]"
        data-client-record={id}
      >
        <div data-client-record-header className="min-w-0">
          <LabHead
            id={id}
            ws={ws}
            name={name}
            life={(at?.me?.life ?? 'other') as Life}
            tab={tab}
            list={list}
            from={from}
            place={at}
          />
        </div>
        <div className="min-w-0" key={id}>
          <Suspense
            fallback={
              tab === 'workout' ? (
                <WorkoutLabSkeleton label={label} locale={locale} />
              ) : (
                <LabSkeleton label={label} />
              )
            }
          >
            <ClientPlans
              target={{ workspaceId: ws, clientId: id }}
              kind={tab}
              selected={typeof query.plan === 'string' ? query.plan : undefined}
              request={
                typeof query.request === 'string' ? query.request : undefined
              }
              locale={locale}
              clientName={name}
              ended={at?.me?.life === 'expired'}
              carry={`${list ? `&list=${encodeURIComponent(list)}` : ''}${from ? `&from=${from}` : ''}`}
            />
          </Suspense>
        </div>
      </main>
    );
  }
  const [read, at] = await Promise.all([readClientFile(ws, id), place]);
  if (read.status === 'not_found') notFound();
  if (read.status !== 'ok') throw new Error('Client unavailable');
  /* The one waiting for a review is what this page is opened for most often. Its answers come along. */
  const c = read.client,
    waiting =
      tab === 'checkins' || tab === 'forms'
        ? c.terms
            .flatMap((t) => t.checkins)
            .filter((x) => isOwed(x, c.now))
            .slice(-2)
        : [],
    said = waiting.length
      ? await readClientAnswers(
          ws,
          id,
          waiting.map((x) => x.id),
        )
      : null;
  /* Each owner's page has only what that owner may do. */
  const File = actor.role === 'platform_owner' ? LiveClient : GymClient;
  return (
    <File
      key={id}
      first={c}
      said={said ?? {}}
      place={at}
      list={list}
      from={from}
    />
  );
}
