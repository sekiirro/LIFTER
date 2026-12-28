import 'server-only';
import { cookies } from 'next/headers';
import { getActor } from '../auth/actor';
import { sendStaffInvitationEmail } from '../auth/recovery-link';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { isUuid } from '../registration-links/validation';
import { createSessionClient } from '../supabase/server';
import {
  askFrom,
  dealFrom,
  draftsFrom,
  goodAddress,
  knownFrom,
  listingFrom,
  PAGE,
  type Ask,
  type Deal,
  type Draft,
  type Known,
  type Listing,
} from './directory';
import { provisionStaff } from './staff.server';

type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
/** The signed-in Platform Owner's own database session, or null. The database asks once more. */
export async function directoryOwner(): Promise<Client | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}
const statusOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { status?: unknown }).status : undefined;

/* ------------------------------------------------------------- reading */

export async function readListing(
  client: Client,
  ask: Ask,
): Promise<Listing | null> {
  const { data, error } = await client.rpc('po_workspace_directory', {
    p_by: ask.by,
    p_query: ask.q,
    p_only: ask.only,
    p_offset: ask.offset,
    p_limit: PAGE,
    p_all_below: PAGE,
    p_find: ask.find ?? null,
  });
  return error ? null : listingFrom(data);
}
export async function readDeal(
  client: Client,
  id: unknown,
): Promise<Deal | 'missing' | null> {
  if (!isUuid(id)) return 'missing';
  const { data, error } = await client.rpc('po_workspace_deal', {
    p_workspace_id: id,
  });
  if (error) return null;
  return statusOf(data) === 'not_found' ? 'missing' : dealFrom(data);
}
export async function readDrafts(client: Client): Promise<Draft[] | null> {
  const { data, error } = await client.rpc('po_workspace_drafts');
  return error ? null : draftsFrom(data);
}
export type First = {
  listing: Listing;
  drafts: Draft[];
  /** The one the address names. */
  deal: Deal | null;
};
/** What the page needs to stand. null: it could not be read, and the page says so and offers to try again. */
export async function readFirst(
  params: Record<string, unknown>,
  open: string | null,
): Promise<First | null> {
  try {
    const client = await directoryOwner();
    if (!client) return null;
    /* Somebody who was invited may have joined since. Never a reason to wait or to fail. */
    void client.rpc('po_owner_requests_heal').then(
      () => undefined,
      () => undefined,
    );
    const [listing, drafts, deal] = await Promise.all([
      readListing(client, {
        ...askFrom(params),
        ...(open ? { find: open } : null),
      }),
      readDrafts(client).catch(() => null),
      open ? readDeal(client, open).catch(() => null) : null,
    ]);
    return (
      listing && {
        listing,
        drafts: drafts ?? [],
        deal: deal === 'missing' ? null : deal,
      }
    );
  } catch {
    return null;
  }
}

/** One question at a time, as the page asks them. null: it could not be answered. */
export async function answerAsk(
  body: Record<string, unknown> | null,
): Promise<
  { ok: true; answer: unknown } | { ok: false; status: 400 | 403 | 404 | 503 }
> {
  const client = await directoryOwner().catch(() => null);
  if (!client) return { ok: false, status: 403 };
  const say = (answer: unknown) =>
    answer === null
      ? ({ ok: false, status: 503 } as const)
      : answer === 'missing'
        ? ({ ok: false, status: 404 } as const)
        : ({ ok: true, answer } as const);
  try {
    switch (body?.ask) {
      case 'list':
        return say(await readListing(client, askFrom(body)));
      case 'deal':
        return say(await readDeal(client, body.id));
      case 'drafts':
        return say(await readDrafts(client));
      case 'address':
        return typeof body.slug === 'string' && goodAddress(body.slug)
          ? say(await readAddress(client, body.slug))
          : { ok: false, status: 400 };
      case 'owners':
        return say(
          await readOwners(client, typeof body.q === 'string' ? body.q : ''),
        );
      default:
        return { ok: false, status: 400 };
    }
  } catch {
    return { ok: false, status: 503 };
  }
}
export type Address = { free: boolean; next: string };
async function readAddress(
  client: Client,
  slug: string,
): Promise<Address | null> {
  const { data, error } = await client.rpc('po_workspace_address', {
    p_slug: slug,
  });
  const a = data as { status?: string; free?: boolean; next?: string } | null;
  return error || a?.status !== 'ok' || typeof a.next !== 'string'
    ? null
    : { free: a.free === true, next: a.next };
}
async function readOwners(client: Client, q: string): Promise<Known[] | null> {
  const { data, error } = await client.rpc('po_workspace_owners', {
    p_query: q.slice(0, 120),
    p_limit: 7,
  });
  return error ? null : knownFrom(data);
}

/* ------------------------------------------------- getting an owner in */

export type Sent = 'ok' | 'too_soon' | 'too_many' | 'joined' | 'failed';
const speaks = async () =>
  parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
/**
 * One invitation, written down before it leaves (the Team page's own record). If it does not leave, the claim is taken back
 * and the older link still stands.
 */
export async function sendInvitation(
  client: Client,
  userId: string,
  locale?: 'ar' | 'en',
): Promise<Sent> {
  const { data, error } = await client.rpc('po_claim_staff_invitation', {
    p_user_id: userId,
  });
  const claim = data as { status?: string; send_id?: string } | null;
  if (error || !claim) return 'failed';
  if (claim.status === 'too_soon' || claim.status === 'joined')
    return claim.status;
  if (claim.status === 'rate_limited') return 'too_many';
  if (claim.status !== 'ok') return 'failed';
  const sent = await sendStaffInvitationEmail(userId, locale);
  if (sent.status === 'ok') return 'ok';
  await client.rpc('po_fail_staff_invitation', { p_send_id: claim.send_id });
  return 'failed';
}
/**
 * Makes the account of an invited owner and sends the email. The wish was written in the same transaction as the workspace,
 * so this only ever starts after that worked, and the request's own id keeps two tries from inviting twice.
 */
export async function bringOwner(id: string): Promise<void> {
  const client = await directoryOwner().catch(() => null);
  if (!client || !isUuid(id)) return;
  const { data, error } = await client.rpc('po_owner_request_take', {
    p_workspace_id: id,
  });
  const r = data as Record<
    'status' | 'request' | 'name' | 'email',
    string
  > | null;
  if (error || r?.status !== 'ok') return;
  let user: string | null = null;
  let problem: 'email_taken' | 'not_sent' | 'unavailable' | null = null;
  try {
    const locale = await speaks();
    const made = await provisionStaff(
      {
        idempotencyKey: r.request,
        name: r.name,
        email: r.email,
        role: 'workspace_owner',
        workspaceIds: [id],
        locale,
      },
      {
        send: async (userId, l) => {
          const sent = await sendInvitation(client, userId, l);
          return sent === 'failed'
            ? 'unavailable'
            : sent === 'too_many'
              ? 'rate_limited'
              : 'ok';
        },
      },
    );
    user = made.userId ?? null;
    if (!made.ok)
      problem =
        made.code === 'email_taken'
          ? 'email_taken'
          : user
            ? 'not_sent'
            : 'unavailable';
  } catch {
    problem = 'unavailable';
  }
  await client.rpc('po_owner_request_settle', {
    p_request: r.request,
    p_user_id: user,
    p_problem: problem,
  });
}
