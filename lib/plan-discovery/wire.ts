/**
 * Plans on their way to the browser. A library uses the same sixty foods again and again, so each food travels once and
 * plans point at it. Nothing private is in here to begin with: facts carry no notes, no targets and no contact details.
 */
import type { Answer } from './contract';
import type {
  FoodFact,
  Match,
  PlanEntry,
  Plate,
  SearchResult,
  VersionFacts,
} from './types';

type PackedVersion = Omit<VersionFacts, 'foods' | 'days'> & {
  f: number[];
  days: (Omit<VersionFacts['days'][number], 'plates'> & {
    plates?: (Omit<Plate, 'foods'> & { f: number[] })[];
  })[];
};
type PackedEntry = Omit<PlanEntry, 'versions'> & { versions: PackedVersion[] };
/** A match without its plan: which plan, and which of its versions. */
type PackedMatch = Omit<Match, 'entry' | 'version'> & { e: number; v: number };
export type PackedPlans = { foods: FoodFact[]; plans: PackedEntry[] };
export type PackedAnswer = Omit<Answer, 'result' | 'nearest'> &
  PackedPlans & {
    result: Record<keyof SearchResult, PackedMatch[]>;
    near: number | null;
  };

function packer() {
  const foods: FoodFact[] = [];
  const places = new Map<string, number>();
  const plans: PackedEntry[] = [];
  const known = new Map<PlanEntry, number>();
  const food = (f: FoodFact) => {
    const key = `${f.id}|${f.onlyAlternative}|${f.ar}|${f.en}`;
    let at = places.get(key);
    if (at === undefined) places.set(key, (at = foods.push(f) - 1));
    return at;
  };
  const plan = (entry: PlanEntry) => {
    let at = known.get(entry);
    if (at !== undefined) return at;
    known.set(entry, (at = plans.length));
    plans.push({
      ...entry,
      versions: entry.versions.map(({ foods: list, days, ...rest }) => ({
        ...rest,
        f: list.map(food),
        // A plate points into its own version's foods; one that is not there any more is dropped, as the drawing does.
        days: days.map(({ plates, ...day }) => ({
          ...day,
          ...(plates
            ? {
                plates: plates.map(({ foods: ids, ...plate }) => ({
                  ...plate,
                  f: ids
                    .map((id) => list.findIndex((x) => x.id === id))
                    .filter((i) => i >= 0),
                })),
              }
            : {}),
        })),
      })),
    });
    return at;
  };
  return { foods, plans, plan };
}
export function packPlans(entries: readonly PlanEntry[]): PackedPlans {
  const { foods, plans, plan } = packer();
  entries.forEach(plan);
  return { foods, plans };
}
export function unpackPlans({ foods, plans }: PackedPlans): PlanEntry[] {
  return plans.map(({ versions, ...entry }) => ({
    ...entry,
    versions: versions.map(({ f, days, ...rest }) => {
      const list = f.map((i) => foods[i]!);
      return {
        ...rest,
        foods: list,
        days: days.map(({ plates, ...day }) => ({
          ...day,
          ...(plates
            ? {
                plates: plates.map(({ f: ids, ...plate }) => ({
                  ...plate,
                  foods: ids.map((i) => list[i]!.id),
                })),
              }
            : {}),
        })),
      };
    }),
  }));
}
const GROUPS = ['matches', 'wider', 'noGoal', 'someDays', 'byName'] as const;
export function packAnswer({ result, nearest, ...rest }: Answer): PackedAnswer {
  const { foods, plans, plan } = packer();
  const packed = Object.fromEntries(
    GROUPS.map((group) => [
      group,
      result[group].map(({ entry, version, ...why }) => ({
        ...why,
        e: plan(entry),
        v: entry.versions.indexOf(version),
      })),
    ]),
  ) as PackedAnswer['result'];
  return {
    ...rest,
    result: packed,
    near: nearest ? plan(nearest) : null,
    foods,
    plans,
  };
}
export function unpackAnswer({
  foods,
  plans,
  result,
  near,
  ...rest
}: PackedAnswer): Answer {
  const entries = unpackPlans({ foods, plans });
  return {
    ...rest,
    result: Object.fromEntries(
      GROUPS.map((group) => [
        group,
        result[group].map(({ e, v, ...why }) => ({
          ...why,
          entry: entries[e]!,
          version: entries[e]!.versions[v]!,
        })),
      ]),
    ) as SearchResult,
    nearest: near === null ? null : entries[near]!,
  };
}
