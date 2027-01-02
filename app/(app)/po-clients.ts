'use server';

/**
 * What only the Platform Owner reads and changes about clients: the list of every gym, smaller packages, the coach, deleting a note.
 * What both owners do is in client-file-actions.ts. Every write is one that already exists in the database, with its own
 * permission check and history; here it is only asked for once per press and answered in the page's own words.
 */
import { isUuid } from '../../lib/client-notes/validation';
import { deleteClientNote } from '../../lib/client-notes/service';
import {
  clientsOwner,
  readPlace,
} from '../../lib/platform-owner/clients.server';
import { smallerFrom, type Smaller } from '../../lib/platform-owner/downgrade';
import { clientsCsv } from '../../lib/platform-owner/clients-csv';
import type { Done, Why } from '../../components/po/clients/port';

type Target = { ws: string; id: string };
const OK: Done = { ok: true };
const no = (why: Why): Done => ({ ok: false, why });
const good = (t: Target) => !!t && isUuid(t.ws) && isUuid(t.id);

/* ---- the list: how many, and the file */
type Asked = { searchTokens: unknown; filters: unknown; sort: unknown };
const question = (q: Asked) => ({
  search_tokens: q?.searchTokens ?? [],
  filters: q?.filters ?? {},
  sort: q?.sort ?? {},
  page: { limit: 50, cursor: null },
});
export async function countClientsAction(q: Asked): Promise<number | null> {
  return (
    (
      await readPlace({
        searchTokens: q?.searchTokens,
        filters: (q?.filters ?? {}) as Record<string, unknown>,
        sort: q?.sort,
        limit: 50,
      })
    )?.total ?? null
  );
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

/* ---- the notes */
export async function dropNoteAction(id: string): Promise<Done> {
  if (!(await clientsOwner())) return no('denied');
  const said = (await deleteClientNote({ noteId: id })).status;
  return said === 'ok'
    ? OK
    : no(
        said === 'denied'
          ? 'denied'
          : said === 'not_found'
            ? 'changed'
            : 'failed',
      );
}

/* ---- the account */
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
