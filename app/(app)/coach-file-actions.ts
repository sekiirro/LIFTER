'use server';

/**
 * What a coach reads and changes in one client's file (T02-B). Anybody signed in can call these, so each one asks on the server
 * that the person coaches in this gym now; the database asks again. Every write is one a coach can do today, through the same
 * operation. What a coach may not do is not here at all.
 */
import { authorize } from '../../lib/auth/authorize';
import { generateClientRecoveryLink } from '../../lib/auth/recovery-link';
import {
  coachReader,
  readCoachAnswers,
  readCoachFile,
  readCoachReadings,
  readCoachTerms,
} from '../../lib/client-file/coach-read.server';
import type { CoachClient } from '../../lib/client-file/coach';
import { noteFrom } from '../../lib/client-file/read.server';
import {
  createClientNote,
  readClientNotes,
  searchClientNotes,
  setClientNotePin,
  updateClientNote,
} from '../../lib/client-notes/service';
import { isUuid } from '../../lib/client-notes/validation';
import { mapIntakeSelectionResult } from '../../lib/forms/intake-selection';
import { setClientGoalType } from '../../lib/leaderboard/client-goals';
import {
  coachReviewed,
  type Reviewed,
} from '../../lib/trainer-portal/coach-today.server';
import {
  confirmRenewal,
  freezeOperation,
  type SubscriptionActionResult,
} from '../../lib/subscriptions/staff-operations';
import type { Done, Why } from '../../components/po/clients/port';

type Target = { ws: string; id: string };
const OK: Done = { ok: true };
const no = (why: Why): Done => ({ ok: false, why });
const good = (t: Target) => !!t && isUuid(t.ws) && isUuid(t.id);
/** This coach, in this gym, now; else null. */
async function gate(t: Target) {
  if (!good(t)) return null;
  const reader = await coachReader(t.ws);
  return reader === 'signed_out' ? null : reader;
}
/** The database lets a coach change any item of the gym, so an item is taken only with the client it belongs to. */
async function theirs(
  t: Target,
  table: 'client_notes' | 'progress_measurements' | 'form_assignments',
  item: string,
): Promise<Done> {
  const coach = await gate(t);
  if (!coach) return no('denied');
  if (!isUuid(item)) return no('refused');
  const { data, error } =
    table === 'form_assignments'
      ? await coach.session.rpc('coach_client_has_checkin', {
          p_workspace_id: t.ws,
          p_client_id: t.id,
          p_assignment_id: item,
        })
      : await coach.session
          .from(table)
          .select('id')
          .eq('id', item)
          .eq('workspace_id', t.ws)
          .eq('client_id', t.id)
          .maybeSingle();
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return data ? OK : no('changed');
}
const read = <T>(v: T | 'denied' | 'signed_out' | null): T | null =>
  v === 'denied' || v === 'signed_out' ? null : v;

export async function readCoachClientAction(
  t: Target,
): Promise<CoachClient | null> {
  if (!good(t)) return null;
  const got = await readCoachFile(t.ws, t.id);
  return got.status === 'ok' ? got.client : null;
}
export async function coachAnswersAction(t: Target, ids: string[]) {
  return good(t)
    ? read(await readCoachAnswers(t.ws, t.id, Array.isArray(ids) ? ids : []))
    : null;
}
export async function coachTermsAction(t: Target, before: string, at?: string) {
  return good(t)
    ? read(await readCoachTerms(t.ws, t.id, before, at ?? null))
    : null;
}
export async function coachReadingsAction(
  t: Target,
  before: string,
  from: string | null,
) {
  return good(t)
    ? read(await readCoachReadings(t.ws, t.id, before, from))
    : null;
}

/* ---- the subscription */
const SAYS: Record<SubscriptionActionResult['status'], Done> = {
  ok: OK,
  conflict: no('changed'),
  invalid: no('refused'),
  forbidden: no('denied'),
  unavailable: no('unsure'),
};
export async function coachFreezeAction(
  t: Target,
  what: 'apply' | 'stop' | 'remove',
  input: {
    subscription: string;
    revision: number;
    key: string;
    days?: number;
    freeze?: string;
  },
): Promise<Done> {
  if (!['apply', 'stop', 'remove'].includes(what)) return no('refused');
  const coach = await gate(t);
  if (!coach) return no('denied');
  const said = await freezeOperation(
    what,
    {
      workspaceId: t.ws,
      clientId: t.id,
      subscriptionId: input?.subscription,
      expectedRevision: input?.revision,
      requestKey: input?.key,
      ...(what === 'apply'
        ? { days: input?.days }
        : { freezeId: input?.freeze }),
    },
    {
      actor: coach.actor,
      client: { rpc: async (name, args) => coach.session.rpc(name, args) },
    },
  );
  return SAYS[said.status];
}
export async function coachRenewAction(
  t: Target,
  input: { subscription: string; revision: number; key: string; offer: string },
): Promise<Done> {
  const coach = await gate(t);
  if (!coach) return no('denied');
  const said = await confirmRenewal(
    {
      workspaceId: t.ws,
      clientId: t.id,
      subscriptionId: input?.subscription,
      offerId: input?.offer,
      expectedRevision: input?.revision,
      requestKey: input?.key,
      paymentReceived: true,
    },
    {
      actor: coach.actor,
      client: { rpc: async (name, args) => coach.session.rpc(name, args) },
    },
  );
  return SAYS[said.status];
}

/* ---- the body */
const READING: Record<string, Done> = {
  recorded: OK,
  corrected: OK,
  unchanged: OK,
  taken: no('taken'),
  conflict: no('changed'),
  closed: no('closed'),
  off: no('off'),
  not_found: no('changed'),
};
export async function coachAddReadingAction(
  t: Target,
  type: string,
  value: number,
  on: string,
): Promise<Done> {
  if (
    typeof type !== 'string' ||
    !Number.isFinite(value) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(on)
  )
    return no('refused');
  const coach = await gate(t);
  if (!coach) return no('denied');
  const { data, error } = await coach.session.rpc('record_client_measurement', {
    p_workspace_id: t.ws,
    p_client_id: t.id,
    p_measurement_type: type,
    p_value: value,
    p_recorded_on: on,
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return READING[(data as { status?: string })?.status ?? ''] ?? no('refused');
}
export async function coachCorrectReadingAction(
  t: Target,
  id: string,
  value: number,
  stamp: string,
): Promise<Done> {
  if (!Number.isFinite(value) || typeof stamp !== 'string')
    return no('refused');
  const own = await theirs(t, 'progress_measurements', id);
  const coach = own.ok ? await gate(t) : null;
  if (!coach) return own.ok ? no('denied') : own;
  const { data, error } = await coach.session.rpc(
    'correct_progress_measurement',
    {
      p_workspace_id: t.ws,
      p_measurement_id: id,
      p_value: value,
      p_expected_updated_at: stamp,
    },
  );
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return READING[(data as { status?: string })?.status ?? ''] ?? no('refused');
}

/* ---- the check-in */
/** One check-in opened to be reviewed: every review of a waiting one calls this first (it is also what lets a colleague's one count as cover). Says only whether it was opened, never what is in it. */
export async function coachOpenCheckinAction(
  t: Target,
  checkin: string,
): Promise<Done> {
  const own = await theirs(t, 'form_assignments', checkin);
  const coach = own.ok ? await gate(t) : null;
  if (!coach) return own.ok ? no('denied') : own;
  const { data, error } = await coach.session.rpc('coach_checkin_open', {
    p_workspace_id: t.ws,
    p_assignment_id: checkin,
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return (data as { status?: string })?.status === 'ok' ? OK : no('changed');
}
export async function coachReviewedAction(
  t: Target,
  checkin: string,
): Promise<Done & Partial<Reviewed>> {
  const own = await theirs(t, 'form_assignments', checkin);
  const coach = own.ok ? await gate(t) : null;
  if (!coach) return own.ok ? no('denied') : own;
  const said = await coachReviewed(t.ws, t.id, checkin);
  if (said.result === 'done') return { ...OK, ...said };
  /* Somebody else answered it first: `result` says so; to a page that knows only `why`, the file has changed. */
  return {
    ...no(
      said.result === 'already_answered'
        ? 'changed'
        : said.result === 'not_permitted'
          ? 'denied'
          : 'failed',
    ),
    ...said,
  };
}

/* ---- the notes */
const note = (status: string): Done =>
  status === 'ok'
    ? OK
    : no(
        status === 'denied'
          ? 'denied'
          : status === 'invalid_input'
            ? 'refused'
            : status === 'not_found'
              ? 'changed'
              : 'failed',
      );
export async function coachAddNoteAction(
  t: Target,
  text: string,
  key: string,
  pin: boolean,
): Promise<Done & { id?: string }> {
  if (!(await gate(t))) return no('denied');
  const made = await createClientNote({
    workspaceId: t.ws,
    clientId: t.id,
    body: text,
    idempotencyKey: key,
  });
  if (made.status !== 'ok') return note(made.status);
  if (pin && !made.note.pinned_at)
    await setClientNotePin({ noteId: made.note.id, pinned: true });
  return { ok: true, id: made.note.id };
}
export async function coachEditNoteAction(
  t: Target,
  id: string,
  text: string,
): Promise<Done> {
  const own = await theirs(t, 'client_notes', id);
  if (!own.ok) return own;
  return note((await updateClientNote({ noteId: id, body: text })).status);
}
export async function coachPinNoteAction(
  t: Target,
  id: string,
  on: boolean,
): Promise<Done> {
  const own = await theirs(t, 'client_notes', id);
  if (!own.ok) return own;
  return note((await setClientNotePin({ noteId: id, pinned: on })).status);
}
export async function coachSearchNotesAction(t: Target, word: string) {
  if (!(await gate(t))) return null;
  const found = await searchClientNotes({
    workspaceId: t.ws,
    clientId: t.id,
    query: word,
  });
  return found.status === 'ok' ? found.notes.map(noteFrom) : null;
}
export async function coachOlderNotesAction(
  t: Target,
  after: { on: string; id: string },
) {
  if (!(await gate(t))) return null;
  const older = await readClientNotes({
    workspaceId: t.ws,
    clientId: t.id,
    cursor: { created_at: after?.on, id: after?.id },
  });
  return older.status === 'ok'
    ? { notes: older.notes.map(noteFrom), more: older.hasMore }
    : null;
}

/* ---- the account */
export async function coachGoalAction(t: Target, goal: string): Promise<Done> {
  const coach = await gate(t);
  if (!coach) return no('denied');
  const said = await setClientGoalType(coach.actor, t.ws, t.id, goal);
  return said === 'updated' || said === 'unchanged'
    ? OK
    : no(
        said === 'not_permitted'
          ? 'denied'
          : said === 'invalid_input'
            ? 'refused'
            : 'failed',
      );
}
export async function coachIntakeAction(
  t: Target,
  form: string,
  version: number,
): Promise<Done> {
  if (!isUuid(form) || !Number.isSafeInteger(version) || version < 1)
    return no('refused');
  const coach = await gate(t);
  if (!coach || !authorize(coach.actor, 'assign_intake_form', t.ws))
    return no('denied');
  const { data, error } = await coach.session.rpc('select_intake_form', {
    p_workspace_id: t.ws,
    p_client_id: t.id,
    p_form_id: form,
    p_version_number: version,
  });
  const said = mapIntakeSelectionResult(data, error);
  return said === 'assigned' || said === 'waiting_for_approval'
    ? OK
    : no(
        said === 'conflict'
          ? 'changed'
          : said === 'not_found'
            ? 'refused'
            : 'failed',
      );
}
/** The link goes to this caller once; it is never logged or kept. */
export async function coachRecoveryLinkAction(
  t: Target,
): Promise<{ ok: true; link: string } | { ok: false; why: Why }> {
  if (!(await gate(t))) return { ok: false, why: 'denied' };
  const said = await generateClientRecoveryLink(t.ws, t.id);
  return said.status === 'ok'
    ? { ok: true, link: said.link }
    : {
        ok: false,
        why:
          said.status === 'rate_limited'
            ? 'limited'
            : said.status === 'denied'
              ? 'denied'
              : 'failed',
      };
}
