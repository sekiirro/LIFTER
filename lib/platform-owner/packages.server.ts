import 'server-only';
import type { Actor } from '../auth/authorize';
import { loadPackageManagement } from '../packages/read';
import { loadWorkspaceTierNames } from '../packages/tier-names';
import { createSessionClient } from '../supabase/server';
import {
  MARKETS,
  TYPES,
  type Market,
  type PackageStudioData,
  type PackageType,
  type Tier,
} from './packages';

const FALLBACK_TIERS: PackageStudioData['tierNames'] = {
  1: { ar: 'Silver', en: 'Silver' },
  2: { ar: 'Gold', en: 'Gold' },
  3: { ar: 'Platinum', en: 'Platinum' },
};

/** Existing F09 reads only (PO pricing wall in loadPackageManagement); no new data path. */
export async function loadPackageStudio(
  actor: Actor,
  workspaceId: string,
  workspaceName: string,
): Promise<
  | { status: 'ok'; data: PackageStudioData }
  | { status: 'denied' | 'unavailable' }
> {
  const [read, tiers, client] = await Promise.all([
    loadPackageManagement(actor, workspaceId),
    loadWorkspaceTierNames(actor, workspaceId),
    createSessionClient(),
  ]);
  if (read.status === 'denied') return { status: 'denied' };
  if (read.status !== 'ok' || !client) return { status: 'unavailable' };
  const tierNames = structuredClone(FALLBACK_TIERS);
  if (tiers.status === 'ok')
    for (const entry of tiers.names)
      tierNames[entry.tierRank as Tier][entry.locale] = entry.name;
  return {
    status: 'ok',
    data: {
      workspaceId,
      workspaceName,
      categories: read.packages
        .filter(
          (p) =>
            (MARKETS as readonly unknown[]).includes(p.market) &&
            (TYPES as readonly unknown[]).includes(p.type),
        )
        .map((p) => ({
          id: p.id,
          market: p.market as Market,
          type: p.type as PackageType,
        })),
      offers: read.offers.map((o) => ({
        id: o.id,
        packageId: o.package_id,
        tier: o.tier_rank,
        durationDays: o.duration_days,
        durationMonths: o.duration_months,
        available: o.available,
        currentVersionId: o.current_version_id,
      })),
      versions: read.versions.map((v) => ({
        id: v.id,
        offerId: v.offer_id,
        version: v.version,
        nameAr: v.name_ar,
        nameEn: v.name_en,
        descriptionAr: v.description_ar,
        descriptionEn: v.description_en,
        priceMinor: v.price_minor,
        currency: v.currency,
        durationDays: v.duration_days,
        durationMonths: v.duration_months,
        publishedAt: v.published_at,
        commissionBp: v.commission_rate_bp ?? null,
      })),
      tierNames,
    },
  };
}
