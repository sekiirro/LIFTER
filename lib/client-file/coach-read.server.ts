import 'server-only';
/** The coach's readers. Separate from the owners' `fileReader()`, which also guards what only owners do. */
import { cache } from 'react';
import { answersFrom, type Said } from '../../components/po/clients/answers';
import { bi, list, rec, str, type Raw } from '../../components/po/clients/live';
import { dayOf } from '../../components/po/clients/model';
import { getActor } from '../auth/actor';
import {
  placeFrom,
  type PlaceInList,
} from '../client-directory/owner-list.server';
import { isUuid } from '../client-notes/validation';
import { readClientGoal } from '../leaderboard/client-goals';
import { loadStaffSubscriptionState } from '../subscriptions/staff-state';
import { createSessionClient } from '../supabase/server';
import {
  coachFileFrom,
  coachReadingPageFrom,
  coachRowsFrom,
  coachTermPageFrom,
  type CoachClient,
  type CoachReadingPage,
  type CoachRowFacts,
  type CoachSub,
  type CoachTermPage,
} from './coach';
import { readNotes, readPlans } from './read.server';

/** The signed-in coach of this gym, now, with their own database session. null: not their gym. The database asks again. */
export const coachReader = cache(async (ws: string) => {
  const actor = await getActor();
  if (!actor) return 'signed_out' as const;
  if (
    actor.deleted ||
    actor.role !== 'trainer' ||
    !isUuid(ws) ||
    !actor.activeWorkspaceIds.includes(ws)
  )
    return null;
  const session = await createSessionClient();
  return session ? { actor, session } : null;
});
export type CoachReader = Exclude<
  NonNullable<Awaited<ReturnType<typeof coachReader>>>,
  'signed_out'
>;

/** null: it could not be read, which is never the same as nothing there. */
export type Refused = 'denied' | 'signed_out';
async function ask<T>(
  ws: string,
  name: string,
  args: Record<string, unknown>,
  from: (data: unknown, reader: CoachReader) => T | null,
): Promise<T | Refused | null> {
  try {
    const reader = await coachReader(ws);
    if (reader === 'signed_out') return 'signed_out';
    if (!reader) return 'denied';
    const { data, error } = await reader.session.rpc(name, {
      p_workspace_id: ws,
      ...args,
    });
    if (error) return error.code === '42501' ? 'denied' : null;
    return from(data, reader);
  } catch {
    return null;
  }
}

export type CoachListPlace = Omit<PlaceInList, 'opened'> & {
  opened?: NonNullable<PlaceInList['opened']> & {
    phones: Record<string, string | null>;
    /** Whose package was sold in months, and in how many. Everybody else's was sold in days. */
    months: Record<string, number>;
  };
};
export function coachPlaceFrom(
  data: unknown,
): CoachListPlace | 'invalid_input' | null {
  const d = rec(data);
  /* A question the database will not take is the asker's mistake, not a failure. */
  if (d.status === 'invalid_input') return 'invalid_input';
  const phones: Record<string, string | null> = {},
    months = Object.fromEntries(
      Object.entries(rec(d.months)).filter(
        (e): e is [string, number] =>
          Number.isSafeInteger(e[1]) && (e[1] as number) > 0,
      ),
    );
  const clients = Array.isArray(d.clients)
    ? list(d.clients).map(({ phone, ...row }) => {
        phones[String(row.clientId)] = str(phone);
        /* The owners' row has a place for the coach's name; a coach is never told it. */
        return { ...row, responsibleTrainerName: null };
      })
    : undefined;
  const place = placeFrom({ ...d, ...(clients ? { clients } : {}) });
  if (!place) return null;
  const { opened, ...rest } = place;
  return {
    ...rest,
    ...(opened ? { opened: { ...opened, phones, months } } : {}),
  };
}
export const readCoachPlace = (
  ws: string,
  query: Raw,
  client: string | null,
  page: number | null,
  /** Words without an order chosen by hand: whoever fits best stands first. */
  ranked = true,
) =>
  ask(
    ws,
    'coach_client_place',
    {
      p_query: query,
      p_client: client,
      p_page: page,
      ...(ranked ? {} : { p_ranked: false }),
    },
    coachPlaceFrom,
  );
export const readCoachRows = (
  ws: string,
  ids: string[],
): Promise<CoachRowFacts | Refused | null> =>
  ask(ws, 'coach_client_rows', { p_ids: ids }, coachRowsFrom);

export type CoachFileRead =
  | { status: 'ok'; client: CoachClient }
  | { status: 'not_found' | 'denied' | 'signed_out' | 'failed' };

export async function readCoachFile(
  ws: string,
  id: string,
): Promise<CoachFileRead> {
  if (!isUuid(ws) || !isUuid(id)) return { status: 'not_found' };
  try {
    const reader = await coachReader(ws);
    if (reader === 'signed_out') return { status: 'signed_out' };
    if (!reader) return { status: 'denied' };
    const args = { p_workspace_id: ws, p_client_id: id };
    const file = await reader.session.rpc('coach_client_file', args);
    if (file.error)
      return { status: file.error.code === '42501' ? 'denied' : 'failed' };
    const raw = rec(file.data);
    if (raw.status === 'not_found') return { status: 'not_found' };
    if (raw.status !== 'ok') return { status: 'failed' };
    /* Nothing else is asked until the database has said that this coach may open this client. */
    const [goal, notes, plans, sub, events] = await Promise.all([
      readClientGoal(reader.actor, ws, id),
      readNotes(reader, ws, id),
      readPlans(reader, ws, id),
      loadStaffSubscriptionState(ws, id),
      reader.session.rpc('client_progress_timeline', args),
    ]);
    const timeline = events.error ? null : rec(events.data).events;
    const given = rec(raw.intake),
      facts = sub.status === 'ok' ? sub.subscription : null;
    const subscription: CoachSub | null = facts
      ? {
          id: facts.subscriptionId,
          freezeRev: facts.revision,
          renewRev: facts.renewalRevision,
          offers: facts.activated
            ? facts.renewalOptions.map((o) => ({
                id: o.offerId,
                name: o.nameEn,
                days: o.durationDays,
                minor: Number(o.amountMinor),
                cur: o.currency,
              }))
            : [],
          next: facts.planned
            ? {
                id: facts.planned.id,
                offer: facts.planned.offerId,
                name: facts.planned.nameEn,
                minor: Number(facts.planned.amountMinor),
                cur: facts.planned.currency,
                state: facts.planned.state,
                on: facts.planned.on,
                days: facts.planned.durationDays,
              }
            : null,
          known: true,
        }
      : sub.status === 'ok'
        ? null
        : {
            id: '',
            freezeRev: 0,
            renewRev: 0,
            offers: [],
            next: null,
            known: false,
          };
    const client = coachFileFrom(raw, reader.actor.userId, {
      goal: goal.status === 'ok' ? goal.goalType : null,
      near:
        goal.status === 'ok' && goal.nearTermGoal.status === 'answered'
          ? goal.nearTermGoal.text
          : null,
      ...notes,
      ...plans,
      intake: {
        state: given.sent ? 'sent' : raw.intake ? 'assigned' : 'none',
        form: bi(given.title),
        choices: list(raw.forms).flatMap((f) => {
          const title = bi(f.title);
          return title && str(f.id) && typeof f.version === 'number'
            ? [{ id: f.id as string, title, version: f.version }]
            : [];
        }),
        failed: false,
      },
      eventsFailed: !Array.isArray(timeline),
      events: list(timeline)
        .flatMap((e) =>
          str(e.occurred_at) && str(e.event_type)
            ? [
                {
                  id: `${e.event_type as string}${(e.plan_kind as string) ?? ''}${(e.reference_id as string) ?? ''}`,
                  on: dayOf(e.occurred_at as string),
                  what: `${e.event_type as string}${e.plan_kind ? `:${e.plan_kind as string}` : ''}`,
                },
              ]
            : [],
        )
        .reverse()
        .slice(0, 40),
      sub: subscription,
    });
    return client ? { status: 'ok', client } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

const answersOf = (data: unknown): Record<string, Said> | null => {
  const d = rec(data);
  if (d.status !== 'ok') return null;
  const forms = rec(d.forms);
  return Object.fromEntries(
    Object.entries(rec(d.answers)).map(([k, v]) => {
      const a = rec(v),
        form = str(a.form) ?? '';
      return [k, answersFrom(form, rec(forms[form]).questions, a.said)];
    }),
  );
};
/** Recorded as viewed. It is not opening a check-in, so it never counts towards covering a colleague's one. */
export const readCoachAnswers = async (
  ws: string,
  id: string,
  ids: string[],
): Promise<Record<string, Said> | Refused | null> => {
  if (!isUuid(id) || ids.length > 60 || !ids.every(isUuid)) return null;
  if (!ids.length) return {};
  return ask(
    ws,
    'coach_client_answers',
    { p_client_id: id, p_ids: ids },
    answersOf,
  );
};

export const readCoachTerms = async (
  ws: string,
  id: string,
  before: string,
  at: string | null,
): Promise<CoachTermPage | Refused | null> => {
  if (![id, before].every(isUuid) || (at && !isUuid(at))) return null;
  return ask(
    ws,
    'coach_client_terms',
    { p_client_id: id, p_before: before, p_at: at },
    (data, reader) => coachTermPageFrom(data, reader.actor.userId),
  );
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const readCoachReadings = async (
  ws: string,
  id: string,
  before: string,
  from: string | null,
): Promise<CoachReadingPage | Refused | null> => {
  if (!isUuid(id) || !DAY.test(before) || (from !== null && !DAY.test(from)))
    return null;
  return ask(
    ws,
    'coach_client_readings',
    { p_client_id: id, p_before: before, p_from: from },
    coachReadingPageFrom,
  );
};
