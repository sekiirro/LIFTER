import 'server-only';
import { authorize, type Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import { loadPackageOffers, SAFE_VERSION_COLUMNS } from '../packages/read';
import { loadWorkspaceTierNames } from '../packages/tier-names';
import { marketLabel } from '../packages/category-label';
import { PACKAGE_MARKETS } from '../packages/validation';
import { exactAmount, isUuid } from './validation';
import type { RegistrationFailure } from './results';
import {
  PAGE_SIZE,
  parseListQuery,
  type LinkListData,
  type LinkOffer,
  type ListedLink,
} from './list-model';

/** Packages that can be issued now, with the commission only when the actor may see it. */
export async function loadLinkOffers(
  actor: Actor,
  workspaceId: string,
): Promise<LinkOffer[] | null> {
  const [packages, tierNames] = await Promise.all([
    loadPackageOffers(actor, workspaceId),
    loadWorkspaceTierNames(actor, workspaceId),
  ]);
  if (packages.status !== 'ok' || tierNames.status !== 'ok') return null;
  const current = packages.offers.filter(
    (offer) => offer.available && offer.current_version_id !== null,
  );
  if (!current.length) return [];
  const client = await createSessionClient();
  if (!client) return null;
  const versions = await client
    .from('package_versions_safe')
    .select(SAFE_VERSION_COLUMNS)
    .eq('workspace_id', workspaceId)
    .in(
      'id',
      current.map((offer) => offer.current_version_id!),
    );
  if (versions.error || !versions.data) return null;
  const rates = new Map(
    packages.versions.map((v) => [v.id, v.commission_rate_bp]),
  );
  return versions.data
    .flatMap((v) => {
      const offer = current.find((o) => o.current_version_id === v.id);
      if (!offer || !exactAmount(v.price_minor)) return [];
      const tier = (locale: 'ar' | 'en') =>
        tierNames.names.find(
          (n) => n.tierRank === offer.tier_rank && n.locale === locale,
        )?.name ?? '';
      return [
        {
          versionId: v.id as string,
          nameEn: v.name_en as string,
          nameAr: v.name_ar as string,
          descriptionEn: v.description_en as string,
          descriptionAr: v.description_ar as string,
          market: (v.market as string | null) ?? null,
          tier: { ar: tier('ar'), en: tier('en') },
          tierRank: offer.tier_rank,
          durationDays: v.duration_days as number,
          durationMonths: (v.duration_months as number | null) ?? null,
          priceMinor: v.price_minor as string,
          currency: v.currency as string,
          commissionBp: rates.get(v.id) ?? null,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.nameEn.localeCompare(b.nameEn) || a.durationDays - b.durationDays,
    );
}

/** Markets whose label in either language contains the search text. */
function marketsMatching(search: string): string[] {
  const needle = search.trim().toLocaleLowerCase();
  if (!needle) return [];
  return PACKAGE_MARKETS.filter((market) =>
    [marketLabel(market, 'en'), marketLabel(market, 'ar')].some((label) =>
      label.toLocaleLowerCase().includes(needle),
    ),
  );
}

export async function listRegistrationLinks(
  actor: Actor | null,
  input: unknown,
): Promise<{ status: 'ok'; data: LinkListData } | RegistrationFailure> {
  const query = parseListQuery(input);
  if (!query) return { status: 'invalid_input' };
  if (
    !actor ||
    !isUuid(query.workspaceId) ||
    !authorize(actor, 'generate_registration_link', query.workspaceId)
  )
    return { status: 'not_permitted' };
  try {
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const result = await client.rpc('list_registration_links', {
      workspace_id: query.workspaceId,
      status_filter: query.status,
      search: query.search,
      search_markets: marketsMatching(query.search),
      currency_filter: query.currency || null,
      duration_filter: query.duration,
      created_on: query.createdOn || null,
      sort_order: query.sort,
      page_number: query.page,
      page_size: PAGE_SIZE,
      ...(query.market ? { market_filter: query.market } : {}),
      ...(query.payment ? { payment_filter: query.payment } : {}),
    });
    if (result.error) {
      return result.error.code === '42501'
        ? { status: 'not_permitted' }
        : { status: 'unavailable' };
    }
    const data = result.data as {
      now: string;
      total: number;
      page: number;
      page_size: number;
      counts: LinkListData['counts'];
      currencies: string[];
      durations: number[];
      items: ListedLink[];
    } | null;
    if (!data || !Array.isArray(data.items) || !data.counts)
      return { status: 'unavailable' };
    return {
      status: 'ok',
      data: {
        now: data.now,
        total: data.total,
        page: data.page,
        pageSize: data.page_size,
        counts: data.counts,
        currencies: data.currencies,
        durations: data.durations,
        // Not even the key reaches a viewer who may not see commission.
        items: data.items.map(({ commission_rate_bp, ...item }) =>
          commission_rate_bp == null ? item : { ...item, commission_rate_bp },
        ),
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}
