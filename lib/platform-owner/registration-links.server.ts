import 'server-only';
import { getActor } from '../auth/actor';
import { marketLabel } from '../packages/category-label';
import { PACKAGE_MARKETS } from '../packages/validation';
import {
  linkOffersOf,
  ownerOffersFrom,
  type OwnerOffers,
} from '../packages/owner-offers';
import type { LinkOffer } from '../registration-links/list-model';
import {
  generateToken,
  hashToken,
  registrationOrigin,
  registrationUrl,
} from '../registration-links/token';
import { isUuid, parseSchedule } from '../registration-links/validation';
import { createSessionClient } from '../supabase/server';
import {
  EVERYTHING,
  keptFrom,
  linksPageFrom,
  NOTE_MAX,
  parseLinksQuery,
  ROWS,
  type Issued,
  type Kept,
  type Link,
  type LinksFirst,
  type LinksPage,
} from './registration-links';

/** The signed-in Platform Owner or owner of a gym with their own database session, or null. Which gym is theirs the database decides. */
export async function linksOwner() {
  const actor = await getActor();
  if (
    !actor ||
    actor.deleted ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
  )
    return null;
  const client = await createSessionClient();
  return client && { actor, client };
}
type Owner = NonNullable<Awaited<ReturnType<typeof linksOwner>>>;

/** Markets are kept in English; someone may search for them in Arabic. */
const marketsNamed = (search: string) => {
  const term = search.trim().toLocaleLowerCase();
  return term
    ? PACKAGE_MARKETS.filter((m) =>
        (['en', 'ar'] as const).some((l) =>
          marketLabel(m, l).toLocaleLowerCase().includes(term),
        ),
      )
    : [];
};

export async function readLinksPage(
  owner: Owner | null,
  workspaceId: unknown,
  query: unknown,
): Promise<LinksPage | 'denied' | 'invalid' | null> {
  if (!owner) return 'denied';
  const q = parseLinksQuery(query);
  if (!q || !isUuid(workspaceId)) return 'invalid';
  try {
    const { data, error } = await owner.client.rpc(
      'po_registration_links_page',
      {
        p_workspace_id: workspaceId,
        p_tab: q.tab,
        p_search: q.search,
        p_markets: marketsNamed(q.search),
        p_payment: q.payment || null,
        p_market: q.market || null,
        p_currency: q.currency || null,
        p_duration: q.duration,
        p_created_on: q.createdOn || null,
        p_sort: q.sort,
        p_page: q.page,
        p_page_size: ROWS,
      },
    );
    if (error) return error.code === '42501' ? 'denied' : null;
    return linksPageFrom(data);
  } catch {
    return null;
  }
}

async function readMessages(owner: Owner): Promise<Kept | null> {
  const { data, error } = await owner.client.rpc('po_link_messages');
  return error ? null : keptFrom(data);
}
/** What can be sold in one gym today. null: it could not be read. */
export async function readOwnerOffers(
  owner: Owner | null,
  workspaceId: string,
): Promise<OwnerOffers | 'denied' | null> {
  if (!owner) return 'denied';
  try {
    const { data, error } = await owner.client.rpc('owner_offers', {
      p_workspace_id: workspaceId,
    });
    if (error) return error.code === '42501' ? 'denied' : null;
    return ownerOffersFrom(data);
  } catch {
    return null;
  }
}
async function offersOf(
  owner: Owner,
  workspaceId: string,
): Promise<LinkOffer[] | null> {
  const all = await readOwnerOffers(owner, workspaceId);
  return all && all !== 'denied' ? linkOffersOf(all) : null;
}

/** One reading of everything the page opens with. null: something could not be read, and the page says so. */
export async function readLinksFirst(
  workspaceId: string,
  /** What is on sale, when the page that asks has read it already. */
  read?: Promise<OwnerOffers | 'denied' | null>,
): Promise<LinksFirst | null> {
  try {
    const owner = await linksOwner();
    const origin = registrationOrigin(process.env.APP_ORIGIN);
    if (!owner || !origin) return null;
    const [page, offers, messages] = await Promise.all([
      readLinksPage(owner, workspaceId, EVERYTHING),
      read
        ? read.then((all) =>
            all && all !== 'denied' ? linkOffersOf(all) : null,
          )
        : offersOf(owner, workspaceId),
      readMessages(owner),
    ]);
    if (!page || typeof page === 'string') return null;
    /* With links switched off nothing can be sold here, so the offers may refuse to be read. */
    if (!offers && page.can.links) return null;
    return {
      page,
      offers: offers ?? [],
      /* Without them there is still LIFTER's own message. */
      messages: messages ?? { chosen: null, list: [] },
      host: `${origin.replace(/^https?:\/\//, '')}/register/`,
    };
  } catch {
    return null;
  }
}

export async function issueLink(input: unknown): Promise<Issued> {
  const owner = await linksOwner().catch(() => undefined);
  if (owner === undefined) return { status: 'unsure' };
  if (!owner) return { status: 'denied' };
  const d = (input && typeof input === 'object' ? input : {}) as Record<
    string,
    unknown
  >;
  const plan = parseSchedule(d.installments);
  if (
    !isUuid(d.workspaceId) ||
    !isUuid(d.versionId) ||
    !isUuid(d.requestKey) ||
    typeof d.note !== 'string' ||
    d.note.trim().length > NOTE_MAX ||
    plan === undefined
  )
    return { status: 'invalid' };
  const origin = registrationOrigin(process.env.APP_ORIGIN);
  /* Nothing has been sent yet, but nothing can be said about an earlier try either. */
  if (!origin) return { status: 'unsure' };
  try {
    const token = generateToken();
    const { data, error } = await owner.client.rpc(
      'po_issue_registration_link',
      {
        p_workspace_id: d.workspaceId,
        p_package_version_id: d.versionId,
        p_token_hash: hashToken(token),
        p_installments:
          plan?.map((p) => ({
            seq: p.seq,
            amount_minor: p.amountMinor,
            due_offset_days: p.dueOffsetDays,
          })) ?? null,
        p_note: d.note,
        p_request_key: d.requestKey,
      },
    );
    if (error) {
      if (error.code === '42501') return { status: 'denied' };
      if (error.code === 'P0001' && error.message === 'workspace_full')
        return { status: 'full' };
      if (error.code === 'P0001' && error.message === 'daily_limit')
        return { status: 'daily' };
      if (error.code === '22023' && error.message === 'duplicate_request')
        return { status: 'duplicate' };
      if (error.code === '22023' && error.message === 'stale_terms')
        return {
          status: 'stale',
          offers: await offersOf(owner, d.workspaceId).catch(() => null),
        };
      if (error.code === '22023') return { status: 'invalid' };
      return { status: 'unsure' };
    }
    const link = data as Link | null;
    return link && isUuid(link.id)
      ? { status: 'ok', link, address: registrationUrl(origin, token) }
      : { status: 'unsure' };
  } catch {
    return { status: 'unsure' };
  }
}
export async function readOffers(
  workspaceId: unknown,
): Promise<LinkOffer[] | null> {
  const owner = await linksOwner();
  return owner && isUuid(workspaceId) ? offersOf(owner, workspaceId) : null;
}
