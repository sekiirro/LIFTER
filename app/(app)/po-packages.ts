'use server';

/** What the Platform Owner can change on Packages. Each is one transaction in the database, and the page shows it only after that said yes. */
import type {
  Market,
  Period,
  Shop,
} from '../../components/po/packages/range/model';
import type {
  LevelName,
  New,
  Reply,
} from '../../components/po/packages/range/port';
import { isUuid } from '../../lib/packages/validation';
import { termsTo } from '../../lib/platform-owner/packages-page';
import {
  readPackages,
  writePackages,
} from '../../lib/platform-owner/packages-page.server';

const REFUSED: Reply = { ok: false, why: 'refused' };
const day = (v: unknown) =>
  v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));

export async function readPackagesAction(ws: string): Promise<Shop | null> {
  return readPackages(ws);
}
export async function publishPackageAction(
  ws: string,
  offer: string,
  seen: string,
  input: unknown,
): Promise<Reply> {
  const terms = termsTo(input);
  return terms && isUuid(offer) && isUuid(seen)
    ? writePackages(ws, 'po_package_publish', {
        p_offer_id: offer,
        p_seen: seen,
        p_terms: terms,
      })
    : REFUSED;
}
export async function createPackageAction(
  ws: string,
  place: New,
  input: unknown,
): Promise<Reply> {
  const terms = termsTo(input);
  if (!terms || !place || typeof place.onSale !== 'boolean') return REFUSED;
  return writePackages(ws, 'po_package_create', {
    p_market: place.market,
    p_type: place.kind,
    p_tier: place.level,
    p_days: place.days,
    p_months: place.months,
    p_on: place.onSale,
    p_terms: terms,
  });
}
export async function sellPackageAction(
  ws: string,
  offer: string,
  seen: string,
  on: boolean,
): Promise<Reply> {
  return isUuid(offer) && isUuid(seen) && typeof on === 'boolean'
    ? writePackages(ws, 'po_package_sale', {
        p_offer_id: offer,
        p_seen: seen,
        p_on: on,
      })
    : REFUSED;
}
export async function packageDaysAction(
  ws: string,
  market: Market,
  period: Period,
): Promise<Reply> {
  return period && day(period.from) && day(period.to)
    ? writePackages(ws, 'po_package_days', {
        p_market: market,
        p_from: period.from,
        p_to: period.to,
      })
    : REFUSED;
}
export async function levelNamesAction(
  ws: string,
  names: LevelName[],
): Promise<Reply> {
  return Array.isArray(names) && names.length > 0 && names.length <= 6
    ? writePackages(ws, 'po_package_levels', {
        p_names: names.map((n) => ({
          tier: n?.tier,
          locale: n?.locale,
          name: n?.name,
        })),
      })
    : REFUSED;
}
