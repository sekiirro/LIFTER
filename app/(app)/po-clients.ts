'use server';

/**
 * What the Platform Owner reads and changes about clients. Every write is one that already exists in the database, with its own
 * permission check and history; here it is only asked for once per press and answered in the page's own words.
 */
import { requireActor } from '../../lib/auth/actor';
import { CLIENTS_PAGE_SIZE } from '../../lib/client-directory/table-columns';
import { isUuid } from '../../lib/client-notes/validation';
import {
  createClientNote,
  deleteClientNote,
  readClientNotes,
  searchClientNotes,
  setClientNotePin,
  updateClientNote,
} from '../../lib/client-notes/service';
import { generateClientRecoveryLink } from '../../lib/auth/recovery-link';
import { mapIntakeSelectionResult } from '../../lib/forms/intake-selection';
import { setClientGoalType } from '../../lib/leaderboard/client-goals';
import {
  clientsOwner,
  noteFrom,
  readClientAnswers,
  readClientFile,
  readClientRows,
  readPlace,
} from '../../lib/platform-owner/clients.server';
import { smallerFrom, type Smaller } from '../../lib/platform-owner/downgrade';
import { clientsCsv } from '../../lib/platform-owner/clients-csv';
import {
  confirmRenewal,
  freezeOperation,
  type SubscriptionActionResult,
} from '../../lib/subscriptions/staff-operations';
import { confirmCheckinFollowups } from '../../lib/workforce/checkins';
import type { Client } from '../../components/po/clients/model';
import type { Done, Why } from '../../components/po/clients/port';

type Target = { ws: string; id: string };
const OK: Done = { ok: true };
const no = (why: Why): Done => ({ ok: false, why });
const good = (t: Target) => !!t && isUuid(t.ws) && isUuid(t.id);

export async function readClientAction(t: Target): Promise<Client | null> {
  const read = await readClientFile(t.ws, t.id);
  return read.status === 'ok' ? read.client : null;
}
export async function clientAnswersAction(t: Target, ids: string[]) {
  return readClientAnswers(t.ws, t.id, Array.isArray(ids) ? ids : []);
}
export async function clientRowsAction(ids: string[]) {
  return Array.isArray(ids) && ids.every(isUuid) ? readClientRows(ids) : null;
}

/* ---- the list: how many, and the file */
type Asked = { searchTokens: unknown; filters: unknown; sort: unknown };
const question = (q: Asked) => ({
  search_tokens: q?.searchTokens ?? [],
  filters: q?.filters ?? {},
  sort: q?.sort ?? {},
  page: { limit: 50, cursor: null },
});
/** How many the question finds, and where every page of the answer begins. */
export async function placeClientsAction(
  q: Asked,
): Promise<{ total: number; cursors: string[] } | null> {
  const place = await readPlace({
    ...question(q),
    page: { limit: CLIENTS_PAGE_SIZE, cursor: null },
  });
  return place && { total: place.total, cursors: place.cursors };
}
export async function countClientsAction(q: Asked): Promise<number | null> {
  return (await readPlace(question(q)))?.total ?? null;
}
export async function clientsCsvAction(
  q: Asked,
  ids: string[] | null,
  locale: 'en' | 'ar',
): Promise<{ ok: true; csv: string; rows: number } | { ok: false; why: Why }> {
  if (ids && (!ids.length || ids.length > 10_000 || !ids.every(isUuid)))
    return { ok: false, why: 'refused' };
  const owner = await clientsOwner();
  if (!owner) return { ok: false, why: 'denied' };
  const { data, error } = await owner.session.rpc('po_client_csv', {
    p_query: question(q),
    p_ids: ids,
  });
  const d = data as {
    status?: string;
    rows?: Record<string, unknown>[];
  } | null;
  if (error || !d)
    return { ok: false, why: error?.code === '42501' ? 'denied' : 'failed' };
  if (d.status !== 'ok' || !Array.isArray(d.rows))
    return { ok: false, why: d.status === 'too_many' ? 'limited' : 'refused' };
  return {
    ok: true,
    csv: clientsCsv(d.rows, locale === 'ar' ? 'ar' : 'en'),
    rows: d.rows.length,
  };
}

/* ---- the subscription */
const SAYS: Record<SubscriptionActionResult['status'], Done> = {
  ok: OK,
  conflict: no('changed'),
  invalid: no('refused'),
  forbidden: no('denied'),
  unavailable: no('failed'),
};
export async function freezeClientAction(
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
  if (!good(t) || !['apply', 'stop', 'remove'].includes(what))
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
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
      actor: owner.actor,
      client: { rpc: async (name, args) => owner.session.rpc(name, args) },
    },
  );
  return SAYS[said.status];
}
export async function renewClientAction(
  t: Target,
  input: { subscription: string; revision: number; key: string; offer: string },
): Promise<Done> {
  if (!good(t)) return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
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
      actor: owner.actor,
      client: { rpc: async (name, args) => owner.session.rpc(name, args) },
    },
  );
  return SAYS[said.status];
}

const PLANNED: Record<string, Done> = {
  ok: OK,
  changed: no('changed'),
  not_lower: no('changed'),
  expired: no('changed'),
  waits: no('changed'),
  closed: no('closed'),
  key_conflict: no('changed'),
  /* Something came in the way since the window opened. The page shows it as it is now. */
  blocked: no('changed'),
  early: no('changed'),
};
const wholeMinor = (v: unknown) =>
  Number.isSafeInteger(v) && (v as number) >= 0;
export async function smallerPackagesAction(
  t: Target,
  subscription: string,
  on: string | null,
): Promise<Smaller | null> {
  if (
    !good(t) ||
    !isUuid(subscription) ||
    (on !== null && !/^\d{4}-\d{2}-\d{2}$/.test(on))
  )
    return null;
  const owner = await clientsOwner();
  if (!owner) return null;
  const { data, error } = await owner.session.rpc('po_smaller_packages', {
    p_workspace_id: t.ws,
    p_client_id: t.id,
    p_subscription_id: subscription,
    p_on: on,
  });
  return error ? null : smallerFrom(data);
}
/** The change and its refund, written together. `returned` is what the owner ticked, never a guess. */
export async function moveToSmallerAction(
  t: Target,
  input: {
    subscription: string;
    key: string;
    offer: string;
    price: number;
    cur: string;
    on: string;
    plan: string | null;
    suggested: number;
    minor: number;
    reason: string;
    returned: boolean;
  },
): Promise<Done> {
  if (
    !good(t) ||
    !isUuid(input?.subscription) ||
    !isUuid(input.offer) ||
    !isUuid(input.key) ||
    (input.plan !== null && !isUuid(input.plan)) ||
    ![input.price, input.suggested, input.minor].every(wholeMinor)
  )
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc('po_move_to_smaller', {
    p_move: {
      ws: t.ws,
      client: t.id,
      sub: input.subscription,
      offer: input.offer,
      plan: input.plan,
      on: String(input.on),
      price: String(input.price),
      cur: String(input.cur),
      suggested: String(input.suggested),
      minor: String(input.minor),
      reason: String(input.reason ?? ''),
      returned: input.returned === true,
      key: input.key,
    },
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return PLANNED[(data as { status?: string })?.status ?? ''] ?? no('refused');
}
/** An agreement for the next renewal, or for a day inside the term. */
export async function planDowngradeAction(
  t: Target,
  input: {
    subscription: string;
    revision: number;
    key: string;
    offer: string;
    minor: number;
    cur: string;
    day?: { on: string; suggested: number; minor: number; reason: string };
  },
): Promise<Done> {
  if (
    !good(t) ||
    !isUuid(input?.subscription) ||
    !isUuid(input.offer) ||
    !isUuid(input.key) ||
    !Number.isSafeInteger(input.minor) ||
    !Number.isSafeInteger(input.revision) ||
    (input.day &&
      (!wholeMinor(input.day.suggested) || !wholeMinor(input.day.minor)))
  )
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc('po_plan_downgrade', {
    p_plan: {
      ws: t.ws,
      client: t.id,
      sub: input.subscription,
      ...(input.day
        ? {
            when: 'date',
            on: String(input.day.on),
            suggested: String(input.day.suggested),
            minor: String(input.day.minor),
            reason: String(input.day.reason ?? ''),
          }
        : { when: 'renewal' }),
      offer: input.offer,
      price: String(input.minor),
      cur: input.cur,
      rev: String(input.revision),
      key: input.key,
    },
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return PLANNED[(data as { status?: string })?.status ?? ''] ?? no('refused');
}
export async function dropDowngradeAction(
  t: Target,
  id: string,
): Promise<Done> {
  if (!good(t) || !isUuid(id)) return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc('po_cancel_downgrade', {
    p_workspace_id: t.ws,
    p_id: id,
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return PLANNED[(data as { status?: string })?.status ?? ''] ?? no('refused');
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
export async function addReadingAction(
  t: Target,
  type: string,
  value: number,
  on: string,
): Promise<Done> {
  if (
    !good(t) ||
    typeof type !== 'string' ||
    !Number.isFinite(value) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(on)
  )
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc('record_client_measurement', {
    p_workspace_id: t.ws,
    p_client_id: t.id,
    p_measurement_type: type,
    p_value: value,
    p_recorded_on: on,
  });
  if (error) return no(error.code === '42501' ? 'denied' : 'failed');
  return READING[(data as { status?: string })?.status ?? ''] ?? no('refused');
}
export async function correctReadingAction(
  t: Target,
  id: string,
  value: number,
  stamp: string,
): Promise<Done> {
  if (
    !good(t) ||
    !isUuid(id) ||
    !Number.isFinite(value) ||
    typeof stamp !== 'string'
  )
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc(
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
export async function reviewCheckinAction(
  t: Target,
  checkin: string,
): Promise<Done> {
  if (!good(t) || !isUuid(checkin)) return no('refused');
  if (!(await clientsOwner())) return no('denied');
  const said = await confirmCheckinFollowups(t.ws, [checkin]);
  return said.status === 'ok'
    ? OK
    : no(
        said.status === 'denied'
          ? 'denied'
          : said.status === 'stale'
            ? 'changed'
            : 'failed',
      );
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
export async function addNoteAction(
  t: Target,
  text: string,
  key: string,
  pin: boolean,
): Promise<Done & { id?: string }> {
  if (!good(t) || !(await clientsOwner())) return no('denied');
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
export async function editNoteAction(id: string, text: string): Promise<Done> {
  if (!(await clientsOwner())) return no('denied');
  return note((await updateClientNote({ noteId: id, body: text })).status);
}
export async function pinNoteAction(id: string, on: boolean): Promise<Done> {
  if (!(await clientsOwner())) return no('denied');
  return note((await setClientNotePin({ noteId: id, pinned: on })).status);
}
export async function dropNoteAction(id: string): Promise<Done> {
  if (!(await clientsOwner())) return no('denied');
  return note((await deleteClientNote({ noteId: id })).status);
}
export async function searchNotesAction(t: Target, word: string) {
  if (!good(t) || !(await clientsOwner())) return null;
  const read = await searchClientNotes({
    workspaceId: t.ws,
    clientId: t.id,
    query: word,
  });
  return read.status === 'ok' ? read.notes.map(noteFrom) : null;
}
export async function olderNotesAction(
  t: Target,
  after: { on: string; id: string },
) {
  if (!good(t) || !(await clientsOwner())) return null;
  const read = await readClientNotes({
    workspaceId: t.ws,
    clientId: t.id,
    cursor: { created_at: after?.on, id: after?.id },
  });
  return read.status === 'ok'
    ? { notes: read.notes.map(noteFrom), more: read.hasMore }
    : null;
}

/* ---- the account */
export async function setGoalAction(t: Target, goal: string): Promise<Done> {
  if (!good(t)) return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const said = await setClientGoalType(owner.actor, t.ws, t.id, goal);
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
export async function setCoachAction(t: Target, coach: string): Promise<Done> {
  if (!good(t) || !isUuid(coach)) return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc(
    'assign_client_responsible_trainer',
    { p_workspace_id: t.ws, p_client_id: t.id, p_trainer_user_id: coach },
  );
  if (error) return no('failed');
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? OK
    : no(status === 'not_permitted' ? 'denied' : 'refused');
}
export async function setIntakeAction(
  t: Target,
  form: string,
  version: number,
): Promise<Done> {
  if (
    !good(t) ||
    !isUuid(form) ||
    !Number.isSafeInteger(version) ||
    version < 1
  )
    return no('refused');
  const owner = await clientsOwner();
  if (!owner) return no('denied');
  const { data, error } = await owner.session.rpc('select_intake_form', {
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
export async function recoveryLinkAction(
  t: Target,
): Promise<{ ok: true; link: string } | { ok: false; why: Why }> {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner' || !good(t))
    return { ok: false, why: 'denied' };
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
