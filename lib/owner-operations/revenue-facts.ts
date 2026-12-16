import 'server-only';

import { getPackageMonthlyCollections } from '../packages/reporting';
import { cairoDateAt } from '../time/cairo-calendar';
import type { RevenueFact } from './dashboard-data';

/**
 * Loads every recorded collection from the earliest package month through the
 * current Cairo month using the existing authorized monthly collections RPC.
 * Returns null when any month is unavailable (no partial totals are shown).
 */
export async function loadRevenueFacts(
  workspaceId: string,
  earliestPackageCreatedAt: string | null,
  now = new Date(),
): Promise<RevenueFact[] | null> {
  if (!earliestPackageCreatedAt) return [];
  const first = cairoDateAt(earliestPackageCreatedAt).slice(0, 7);
  const last = cairoDateAt(now).slice(0, 7);
  const months: string[] = [];
  let year = Number(first.slice(0, 4));
  let month = Number(first.slice(5, 7));
  while (`${year}-${String(month).padStart(2, '0')}` <= last) {
    months.push(`${year}-${String(month).padStart(2, '0')}-01`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const results = await Promise.all(
    months.map((value) => getPackageMonthlyCollections(workspaceId, value)),
  );
  if (results.some((result) => result?.status !== 'ok')) return null;
  const facts: RevenueFact[] = [];
  for (const result of results) {
    if (result?.status !== 'ok') continue;
    for (const row of result.collections)
      facts.push({
        event_id: row.event_id,
        amount_minor: row.amount_minor,
        currency: row.currency,
        fx: row.fx,
        day: cairoDateAt(row.recorded_at),
        recorded_at: row.recorded_at,
        package_id: row.package_id ?? null,
        client_id: row.client_id,
      });
  }
  return facts;
}
