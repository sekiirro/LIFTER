import 'server-only';
import { cache } from 'react';
import { answersFrom, type Said } from '../../components/po/clients/answers';
import {
  bi,
  clientFrom,
  list,
  readingPageFrom,
  rec,
  str,
  termPageFrom,
} from '../../components/po/clients/live';
import {
  dayOf,
  type Client,
  type Note,
  type Plan,
  type ReadingPage,
  type TermPage,
} from '../../components/po/clients/model';
import { getActor } from '../auth/actor';
import { readClientNotes } from '../client-notes/service';
import { isUuid } from '../client-notes/validation';
import { loadClientPlanSummaries } from '../client-record/load';
import { readClientGoal } from '../leaderboard/client-goals';
import { blockFrom } from '../platform-owner/downgrade';
import { loadStaffSubscriptionState } from '../subscriptions/staff-state';
import { createSessionClient } from '../supabase/server';
import { parseWorkoutDocumentV1 } from '../workout-planner/document';

const moneyOf = (v: string | null) => (v === null ? null : Number(v));
/** The signed-in owner's own database session, or null. The database decides again, for this gym and this client. */
export const fileReader = cache(async () => {
  const actor = await getActor();
  if (
    !actor ||
    actor.deleted ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
  )
    return null;
  const session = await createSessionClient();
  return session ? { actor, session } : null;
});
export type Reader = NonNullable<Awaited<ReturnType<typeof fileReader>>>;

export const noteFrom = (n: {
  id: string;
  author_user_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  pinned_at?: string | null;
  author_display_name?: string | null;
  author_deactivated?: boolean;
}): Note => ({
  id: n.id,
  by: n.author_user_id,
  name: n.author_display_name ?? null,
  gone: n.author_deactivated === true,
  on: n.created_at,
  edited: n.edited_at,
  pinned: n.pinned_at ?? null,
  text: n.body,
});

export async function readNotes(reader: Reader, ws: string, id: string) {
  const target = { workspaceId: ws, clientId: id };
  const read = await readClientNotes(target);
  if (read.status !== 'ok')
    return { notes: [], moreNotes: false, notesFailed: true };
  const notes = read.notes.map(noteFrom);
  if (read.hasMore) {
    /* What is pinned belongs on the first screen, however old it is. */
    const old = await reader.session
      .from('client_notes')
      .select('id,author_user_id,body,created_at,edited_at,pinned_at')
      .eq('workspace_id', ws)
      .eq('client_id', id)
      .not('pinned_at', 'is', null)
      .lt('created_at', read.notes[read.notes.length - 1]!.created_at)
      .limit(100);
    for (const n of old.data ?? []) notes.push(noteFrom(n as never));
  }
  return { notes, moreNotes: read.hasMore, notesFailed: false };
}

/** What can be drawn of a plan: the version the client has, or the draft while there is none. */
async function drawings(
  reader: Reader,
  ws: string,
  plans: NonNullable<Awaited<ReturnType<typeof loadClientPlanSummaries>>>,
) {
  const { session } = reader;
  return Promise.all(
    plans.map(async (p): Promise<[typeof p.kind, Plan]> => {
      const version = await session
        .from('plan_revisions')
        .select(
          p.kind === 'workout'
            ? 'content,published_at,source_draft_version'
            : 'published_at,source_draft_version',
        )
        .eq('workspace_id', ws)
        .eq('plan_id', p.id)
        .order('revision_number', { ascending: false })
        .limit(1)
        .maybeSingle();
      const sent = rec(version.data);
      const plan: NonNullable<Plan> = {
        title: bi(p.title) ?? {
          en: p.kind === 'workout' ? 'Workout plan' : 'Nutrition plan',
          ar: p.kind === 'workout' ? 'خطة التمرين' : 'خطة التغذية',
        },
        rev: p.revision,
        ahead: p.draftAhead,
        edited: p.updatedAt ? dayOf(p.updatedAt) : '',
        sent: str(sent.published_at)
          ? dayOf(sent.published_at as string)
          : null,
      };
      if (p.kind === 'workout') {
        const content =
          sent.content ??
          (
            await session
              .from('plan_drafts')
              .select('content')
              .eq('workspace_id', ws)
              .eq('plan_id', p.id)
              .maybeSingle()
          ).data?.content;
        try {
          plan.days = parseWorkoutDocumentV1(content).days.flatMap((d) =>
            d.items.length
              ? [
                  {
                    name: bi((d as { title?: unknown }).title) ?? {
                      en: '',
                      ar: '',
                    },
                    sets: d.items.map((i) => i.sets.length),
                  },
                ]
              : [],
          );
        } catch {
          /* A plan that cannot be read is named, not drawn. */
        }
      } else {
        const facts = await session
          .from('nutrition_plan_facts')
          .select('days,unreadable,version')
          .eq('workspace_id', ws)
          .eq('source', 'plan')
          .eq('plan_id', p.id)
          .lte(
            'version',
            typeof sent.source_draft_version === 'number'
              ? sent.source_draft_version
              : 1_000_000_000,
          )
          .order('version', { ascending: false })
          .limit(1)
          .maybeSingle();
        plan.food = foodOf(facts.data);
      }
      return [p.kind, plan];
    }),
  );
}
/** One day of eating, on average over the days of the plan. Nothing when a food in it could not be counted. */
export function foodOf(v: unknown): NonNullable<Plan>['food'] {
  const f = rec(v),
    days = list(f.days);
  if (!days.length || Number(f.unreadable) > 0) return null;
  const sum = [0, 0, 0, 0];
  for (const d of days) {
    const a = d.a;
    if (
      !Array.isArray(a) ||
      a.length < 4 ||
      a.some((x) => typeof x !== 'number')
    )
      return null;
    for (let i = 0; i < 4; i++) sum[i]! += a[i] as number;
  }
  const [kcal, protein, carbs, fat] = sum.map((x) =>
    Math.round(x / days.length),
  );
  return kcal
    ? { kcal, protein: protein!, carbs: carbs!, fat: fat!, days: days.length }
    : null;
}

export async function readPlans(reader: Reader, ws: string, id: string) {
  try {
    const plans = await loadClientPlanSummaries(reader.session, {
      workspaceId: ws,
      clientId: id,
    });
    if (!plans) return { workout: null, nutrition: null, plansFailed: true };
    const drawn = Object.fromEntries(await drawings(reader, ws, plans)) as {
      workout?: Plan;
      nutrition?: Plan;
    };
    return {
      workout: drawn.workout ?? null,
      nutrition: drawn.nutrition ?? null,
      plansFailed: false,
    };
  } catch {
    return { workout: null, nutrition: null, plansFailed: true };
  }
}

export type FileRead =
  { status: 'ok'; client: Client } | { status: 'not_found' | 'failed' };

/** One client's file, for whoever is responsible for them: the Platform Owner, or a Workspace Owner in a gym of their own. */
export async function readClientFile(
  ws: string,
  id: string,
): Promise<FileRead> {
  if (!isUuid(ws) || !isUuid(id)) return { status: 'not_found' };
  try {
    const reader = await fileReader();
    if (!reader) return { status: 'not_found' };
    const args = { p_workspace_id: ws, p_client_id: id };
    const [file, goal, notes, plans, sub, events] = await Promise.all([
      reader.session.rpc('owner_client_file', args),
      readClientGoal(reader.actor, ws, id),
      readNotes(reader, ws, id),
      readPlans(reader, ws, id),
      loadStaffSubscriptionState(ws, id),
      reader.session.rpc('client_progress_timeline', args),
    ]);
    if (file.error) return { status: 'failed' };
    const raw = rec(file.data);
    if (raw.status === 'not_found') return { status: 'not_found' };
    const given = rec(raw.intake),
      facts = sub.status === 'ok' ? sub.subscription : null;
    const client = clientFrom(raw, reader.actor.userId, {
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
      events: events.error
        ? []
        : list(rec(events.data).events)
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
      sub: facts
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
                  seen: Number(facts.planned.seenMinor),
                  cur: facts.planned.currency,
                  state: facts.planned.state,
                  on: facts.planned.on,
                  why: blockFrom(facts.planned.why),
                  left: facts.planned.left,
                  days: facts.planned.durationDays,
                  suggested: moneyOf(facts.planned.suggestedMinor),
                  agreed: moneyOf(facts.planned.agreedSuggestedMinor),
                  give: moneyOf(facts.planned.minor),
                  reason: facts.planned.reason,
                  paid: moneyOf(facts.planned.paid) ?? 0,
                  share: moneyOf(facts.planned.share) ?? 0,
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
            },
    });
    return client ? { status: 'ok', client } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

/** The answers of some check-ins of one client. Every reading of an answer is recorded. */
export async function readClientAnswers(
  ws: string,
  id: string,
  ids: string[],
): Promise<Record<string, Said> | null> {
  if (
    !isUuid(ws) ||
    !isUuid(id) ||
    !ids.length ||
    ids.length > 60 ||
    !ids.every(isUuid)
  )
    return ids.length ? null : {};
  try {
    const reader = await fileReader();
    if (!reader) return null;
    const { data, error } = await reader.session.rpc('owner_client_answers', {
      p_workspace_id: ws,
      p_client_id: id,
      p_ids: ids,
    });
    const d = rec(data);
    if (error || d.status !== 'ok') return null;
    const forms = rec(d.forms);
    return Object.fromEntries(
      Object.entries(rec(d.answers)).map(([k, v]) => {
        const a = rec(v),
          form = str(a.form) ?? '';
        return [k, answersFrom(form, rec(forms[form]).questions, a.said)];
      }),
    );
  } catch {
    return null;
  }
}

/** Subscriptions before one the page has, or as far back as the one that is looked for. */
export async function readOlderTerms(
  ws: string,
  id: string,
  before: string,
  at: string | null,
): Promise<TermPage | null> {
  if (![ws, id, before].every(isUuid) || (at && !isUuid(at))) return null;
  try {
    const reader = await fileReader();
    if (!reader) return null;
    const { data, error } = await reader.session.rpc('owner_client_terms', {
      p_workspace_id: ws,
      p_client_id: id,
      p_before: before,
      p_at: at,
    });
    return error ? null : termPageFrom(data);
  } catch {
    return null;
  }
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export async function readOlderReadings(
  ws: string,
  id: string,
  before: string,
  from: string | null,
): Promise<ReadingPage | null> {
  if (
    !isUuid(ws) ||
    !isUuid(id) ||
    !DAY.test(before) ||
    (from !== null && !DAY.test(from))
  )
    return null;
  try {
    const reader = await fileReader();
    if (!reader) return null;
    const { data, error } = await reader.session.rpc('owner_client_readings', {
      p_workspace_id: ws,
      p_client_id: id,
      p_before: before,
      p_from: from,
    });
    return error ? null : readingPageFrom(data);
  } catch {
    return null;
  }
}
