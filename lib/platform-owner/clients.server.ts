import 'server-only';
import { blockFrom } from './downgrade';
import { cache } from 'react';
import { getActor } from '../auth/actor';
import { readClientGoal } from '../leaderboard/client-goals';
import { readClientNotes } from '../client-notes/service';
import { isUuid } from '../client-notes/validation';
import { loadClientPlanSummaries } from '../client-record/load';
import { parseWorkoutDocumentV1 } from '../workout-planner/document';
import { loadStaffSubscriptionState } from '../subscriptions/staff-state';
import { createSessionClient } from '../supabase/server';
import { answersFrom, type Said } from '../../components/po/clients/answers';
import {
  bi,
  clientFrom,
  list,
  rec,
  str,
  type Raw,
} from '../../components/po/clients/live';
import {
  dayOf,
  type Client,
  type Note,
  type Plan,
} from '../../components/po/clients/model';
import { rowsFrom, type RowFacts } from '../../components/po/clients/rows';

/** The signed-in Platform Owner's own database session, or null. The database checks again. */

const moneyOf = (v: string | null) => (v === null ? null : Number(v));
export const clientsOwner = cache(async () => {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  const session = await createSessionClient();
  return session ? { actor, session } : null;
});
type Owner = NonNullable<Awaited<ReturnType<typeof clientsOwner>>>;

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

async function readNotes(owner: Owner, ws: string, id: string) {
  const target = { workspaceId: ws, clientId: id };
  const read = await readClientNotes(target);
  if (read.status !== 'ok')
    return { notes: [], moreNotes: false, notesFailed: true };
  const notes = read.notes.map(noteFrom);
  if (read.hasMore) {
    /* What is pinned belongs on the first screen, however old it is. */
    const old = await owner.session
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
  owner: Owner,
  ws: string,
  plans: NonNullable<Awaited<ReturnType<typeof loadClientPlanSummaries>>>,
) {
  const { session } = owner;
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

async function readPlans(owner: Owner, ws: string, id: string) {
  try {
    const plans = await loadClientPlanSummaries(owner.session, {
      workspaceId: ws,
      clientId: id,
    });
    if (!plans) return { workout: null, nutrition: null, plansFailed: true };
    const drawn = Object.fromEntries(await drawings(owner, ws, plans)) as {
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

/** One client's whole file, for the Platform Owner. */
export async function readClientFile(
  ws: string,
  id: string,
): Promise<FileRead> {
  if (!isUuid(ws) || !isUuid(id)) return { status: 'not_found' };
  try {
    const owner = await clientsOwner();
    if (!owner) return { status: 'not_found' };
    const args = { p_workspace_id: ws, p_client_id: id };
    const [file, goal, notes, plans, sub, events] = await Promise.all([
      owner.session.rpc('po_client_file', args),
      readClientGoal(owner.actor, ws, id),
      readNotes(owner, ws, id),
      readPlans(owner, ws, id),
      loadStaffSubscriptionState(ws, id),
      owner.session.rpc('client_progress_timeline', args),
    ]);
    if (file.error) return { status: 'failed' };
    const raw = rec(file.data);
    if (raw.status === 'not_found') return { status: 'not_found' };
    const given = rec(raw.intake),
      facts = sub.status === 'ok' ? sub.subscription : null;
    const client = clientFrom(raw, owner.actor.userId, {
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
            .reverse(),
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
    const owner = await clientsOwner();
    if (!owner) return null;
    const { data, error } = await owner.session.rpc('po_client_answers', {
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

/** What a page of the list draws beside each name. A drawing that cannot be read is left out: the row still says everything. */
export async function readClientRows(ids: string[]): Promise<RowFacts | null> {
  if (!ids.length) return { today: '', now: 0, rows: {} };
  try {
    const owner = await clientsOwner();
    if (!owner) return null;
    const { data, error } = await owner.session.rpc('po_client_rows', {
      p_ids: ids.slice(0, 100),
    });
    return error ? null : rowsFrom(data as Raw);
  } catch {
    return null;
  }
}

export type Neighbour = { id: string; ws: string; name: string };
export type PlaceInList = {
  total: number;
  position: number | null;
  me: { name: string; life: string } | null;
  prev: Neighbour | null;
  next: Neighbour | null;
  cursors: string[];
};
/** How many the list holds, where its pages begin, and who stands beside one client in it. */
export async function readPlace(
  query: Record<string, unknown>,
  client: string | null = null,
): Promise<PlaceInList | null> {
  try {
    const owner = await clientsOwner();
    if (!owner) return null;
    const { data, error } = await owner.session.rpc('po_client_place', {
      p_query: query,
      p_client: client,
    });
    const d = rec(data);
    if (error || d.status !== 'ok') return null;
    const who = (v: unknown): Neighbour | null => {
      const o = rec(v);
      return str(o.id) && str(o.ws)
        ? { id: o.id as string, ws: o.ws as string, name: str(o.name) ?? '' }
        : null;
    };
    return {
      total: Number(d.total) || 0,
      position: typeof d.position === 'number' ? d.position : null,
      me: str(rec(d.me).name)
        ? {
            name: rec(d.me).name as string,
            life: str(rec(d.me).life) ?? 'other',
          }
        : null,
      prev: who(d.prev),
      next: who(d.next),
      cursors: Array.isArray(d.cursors)
        ? d.cursors.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return null;
  }
}
