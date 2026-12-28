import 'server-only';
import { getActor } from '../auth/actor';
import { canReadDirectory } from './query';
import { createSessionClient } from '../supabase/server';
import { isUuid } from '../client-access/portal-projection';

/** One Package filter option: every package version that shares a name + purchased duration. */
export type PackageFilterGroup = {
  key: string;
  name: string;
  durationDays: number;
  versionIds: string[];
};
export type TrainerFilterOption = {
  id: string;
  name: string;
  /** Where they coach, when the list spans workspaces; a client can only be given a coach of their own workspace. */
  workspaceIds?: string[];
};
export type ClientFilterOptions =
  | {
      status: 'ok';
      packages: PackageFilterGroup[];
      /** PO-DECISION-NEEDED P04b-2: no WO-readable trainer list exists (staff_profiles RLS is self/PO only). */
      trainers: TrainerFilterOption[];
    }
  | { status: 'not_permitted' | 'invalid_input' | 'unavailable' };

/** Groups raw package versions by name + duration; stable order: name, then duration. */
export function groupPackageVersions(
  versions: { id: string; name_en: string; duration_days: number }[],
): PackageFilterGroup[] {
  const groups = new Map<string, PackageFilterGroup>();
  for (const version of versions) {
    const key = `${version.name_en}\u0000${version.duration_days}`;
    const group = groups.get(key);
    if (group) group.versionIds.push(version.id);
    else
      groups.set(key, {
        key: version.id,
        name: version.name_en,
        durationDays: version.duration_days,
        versionIds: [version.id],
      });
  }
  return [...groups.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.durationDays - b.durationDays,
  );
}

/**
 * The list's own Package options that belong to one package, whatever its versions are called: what Home's "clients by
 * package" opens. An empty list: this gym has no such package. null: could not be read.
 */
export async function packageOptions(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  workspaceId: string,
  packageId: string,
): Promise<PackageFilterGroup[] | null> {
  const offers = await client
    .from('package_offers')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('package_id', packageId);
  if (offers.error || !offers.data) return null;
  if (!offers.data.length) return [];
  const versions = await client
    .from('package_versions')
    .select('id,name_en,duration_days,offer_id')
    .eq('workspace_id', workspaceId);
  if (versions.error || !versions.data) return null;
  const mine = new Set(offers.data.map((o) => o.id));
  const ids = new Set(
    versions.data.filter((v) => mine.has(v.offer_id)).map((v) => v.id),
  );
  return groupPackageVersions(versions.data).filter((g) =>
    g.versionIds.some((id) => ids.has(id)),
  );
}

export async function loadClientFilterOptions(
  input: unknown,
): Promise<ClientFilterOptions> {
  const workspaceId =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>).workspaceId
      : null;
  if (typeof workspaceId !== 'string' || !isUuid(workspaceId))
    return { status: 'invalid_input' };
  const actor = await getActor();
  if (!actor || !canReadDirectory(actor, workspaceId))
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client
    .from('package_versions')
    .select('id,name_en,duration_days')
    .eq('workspace_id', workspaceId);
  if (error || !data) return { status: 'unavailable' };
  return {
    status: 'ok',
    packages: groupPackageVersions(data),
    trainers: [],
  };
}
