import 'server-only';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ClientPlans } from '../../../app/(app)/clients/[clientId]/ClientPlans';
import {
  readCoachAnswers,
  readCoachFile,
  readCoachPlace,
} from '../../../lib/client-file/coach-read.server';
import type { createSessionClient } from '../../../lib/supabase/server';
import { LabSkeleton } from '../../plans/nutrition/nx/Skeleton';
import { isOwed, type Life } from '../../po/clients/model';
import type { From } from '../../po/clients/Record';
import { WorkoutLabSkeleton } from '../../workout-lab/Skeleton';
import {
  coachAddress,
  coachQuestion,
  readPackages,
} from '../clients/CoachListPage';
import { CoachClient } from './CoachClient';
import { CoachLabHead } from './CoachLabHead';
import { GoneChosen } from './GoneChosen';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Who stands before and after this client in the list they were opened from. A list of another gym says nothing here. */
async function placeOf(
  session: Session,
  me: string,
  list: string,
  ws: string,
  id: string,
) {
  const q: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(list)) (q[k] ??= []).push(v);
  const address = coachAddress(q.workspace?.[0] === ws ? q : {}, me);
  const place = await readCoachPlace(
    ws,
    coachQuestion(
      address,
      address.filters.packageIds.length ? await readPackages(session, ws) : [],
    ),
    id,
    null,
    !address.picked,
  );
  return place && typeof place !== 'string' ? place : null;
}

/** On the way through ticked clients, somebody who can no longer be opened is passed over. It says nothing about who or why. */
export function passOver(id: string, query: Query) {
  const list = (one(query.list) ?? '').slice(0, 4000),
    q = new URLSearchParams(list);
  return q.has('picked') ? (
    <GoneChosen
      key={id}
      id={id}
      ws={one(query.workspace) ?? q.get('workspace') ?? ''}
      list={list}
      tab={one(query.tab)}
    />
  ) : null;
}

/** One client for a coach of their gym, on T02-B's reads: no money, and nobody named but the authors of notes and readings. */
export async function CoachFilePage({
  session,
  me,
  ws,
  id,
  query,
  locale,
  label,
}: {
  session: Session;
  me: string;
  ws: string;
  id: string;
  query: Query;
  locale: 'en' | 'ar';
  /** Said while a Lab is still coming. */
  label: string;
}) {
  const tab = one(query.tab),
    list = (one(query.list) ?? '').slice(0, 4000),
    asked = one(query.from),
    /* Priorities has gone into Today; its old links lead there. */
    from: From = asked === 'today' || asked === 'priority' ? 'today' : null,
    place = placeOf(session, me, list, ws, id);
  if (tab === 'nutrition' || tab === 'workout') {
    const at = await place,
      name = at?.me?.name ?? '';
    return (
      <main
        className="mx-auto grid w-full min-w-0 grid-rows-[auto_1fr]"
        data-client-record={id}
      >
        <div data-client-record-header className="min-w-0">
          <CoachLabHead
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
  const [read, at] = await Promise.all([readCoachFile(ws, id), place]);
  if (read.status === 'failed') throw new Error('Client unavailable');
  if (read.status !== 'ok') return passOver(id, query) ?? notFound();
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
      ? await readCoachAnswers(
          ws,
          id,
          waiting.map((x) => x.id),
        )
      : null;
  return (
    <CoachClient
      key={id}
      first={c}
      said={said && typeof said !== 'string' ? said : {}}
      place={at}
      list={list}
      from={from}
    />
  );
}
