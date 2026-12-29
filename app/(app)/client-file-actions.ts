'use server';

/**
 * What an owner reads and changes in one client's file: the Platform Owner, or a Workspace Owner in a gym of their own. Every write is
 * one that already exists in the database, with its own permission check and history; here it is only asked for once per press and
 * answered in the page's own words. What only the Platform Owner may do is in po-clients.ts.
 */
import { generateClientRecoveryLink } from '../../lib/auth/recovery-link';
import {
  fileReader,
  noteFrom,
  readClientAnswers,
  readClientFile,
  readOlderReadings,
  readOlderTerms,
} from '../../lib/client-file/read.server';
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
  confirmRenewal,
  freezeOperation,
  type SubscriptionActionResult,
} from '../../lib/subscriptions/staff-operations';
import {
  confirmCheckinFollowups,
  confirmTrainerCheckinFollowup,
} from '../../lib/workforce/checkins';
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

export async function olderTermsAction(t: Target, before: string, at?: string) {
  return good(t) ? readOlderTerms(t.ws, t.id, before, at ?? null) : null;
}
export async function olderReadingsAction(
  t: Target,
  before: string,
  from: string | null,
) {
  return good(t) ? readOlderReadings(t.ws, t.id, before, from) : null;
}

/* ---- the subscription */
const SAYS: Record<SubscriptionActionResult['status'], Done> = {
  ok: OK,
  conflict: no('changed'),
  invalid: no('refused'),
  forbidden: no('denied'),
  /* Nobody can say whether the database wrote it. The page looks, and says so. */
  unavailable: no('unsure'),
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
  const owner = await fileReader();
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
  const owner = await fileReader();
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
  const owner = await fileReader();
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
  const owner = await fileReader();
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
  const owner = await fileReader();
  if (!owner) return no('denied');
  /* The Platform Owner's yes also closes the question of a deduction. A gym's owner says that the check-in was followed up. */
  const said =
    owner.actor.role === 'platform_owner'
      ? await confirmCheckinFollowups(t.ws, [checkin])
      : await confirmTrainerCheckinFollowup({
          workspaceId: t.ws,
          assignmentId: checkin,
        });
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
  if (!good(t) || !(await fileReader())) return no('denied');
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
  if (!(await fileReader())) return no('denied');
  return note((await updateClientNote({ noteId: id, body: text })).status);
}
export async function pinNoteAction(id: string, on: boolean): Promise<Done> {
  if (!(await fileReader())) return no('denied');
  return note((await setClientNotePin({ noteId: id, pinned: on })).status);
}
export async function searchNotesAction(t: Target, word: string) {
  if (!good(t) || !(await fileReader())) return null;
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
  if (!good(t) || !(await fileReader())) return null;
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
  const owner = await fileReader();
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
  const owner = await fileReader();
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
  if (!good(t) || !(await fileReader())) return { ok: false, why: 'denied' };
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
