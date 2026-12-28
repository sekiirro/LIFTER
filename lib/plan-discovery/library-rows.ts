/** Rows of `nutrition_plan_library` (migration 20270302002000) as the engine's plans. Runs on the web server only. */
import type { Macros } from '../nutrition-lab/types';
import { shortName } from './short';
import { slotOf } from './slots';
import type {
  FoodFact,
  Goal,
  PlanEntry,
  Plate,
  Source,
  VersionFacts,
} from './types';

type Four = [kcal: number, protein: number, carbs: number, fat: number];
type Named = { ar: string; en: string };
type MealRow = [
  id: string,
  name: Named,
  training: boolean,
  all: Four,
  foods: string[],
];
type VersionRow = {
  v: number;
  at: string;
  d: {
    i: number;
    n: Named | null;
    m: number;
    a: Four;
    r: [...Four, number] | null;
    p: MealRow[];
  }[];
  f: [id: string, version: number, onlyAlternative: boolean][];
  x: boolean;
  u: number;
};
type PlanRow = {
  id: string;
  name: string;
  rev?: number;
  goal: Goal | null;
  clientId?: string;
  tags?: string[];
  favourite?: boolean;
  archived?: boolean;
  uses?: number;
  usedAt?: string | null;
  versions: VersionRow[];
};
export type LibraryRows = {
  stamp?: string;
  plans: PlanRow[];
  foods: Record<string, Named & { words: string[] | null }>;
};

const macros = ([kcal, protein, carbs, fat]: readonly number[]): Macros => ({
  kcal: kcal!,
  protein: protein!,
  carbs: carbs!,
  fat: fat!,
});

export function entriesFrom(rows: LibraryRows, source: Source): PlanEntry[] {
  // One shared object per food and role, however many plans use it.
  const foods = new Map<string, FoodFact>();
  const food = (
    id: string,
    version: number,
    onlyAlternative: boolean,
  ): FoodFact[] => {
    const key = `${id}@${version}:${onlyAlternative}`;
    let known = foods.get(key);
    if (!known) {
      const name = rows.foods[`${id}@${version}`];
      if (!name) return [];
      known = {
        id,
        ar: name.ar,
        en: name.en,
        short: shortName(name),
        ...(name.words?.length ? { words: name.words } : {}),
        onlyAlternative,
      };
      foods.set(key, known);
    }
    return [known];
  };
  const plateOf = (
    [id, name, training, all, eaten]: MealRow,
    index: number,
    meals: MealRow[],
  ): Plate => ({
    id,
    name,
    slot: slotOf({ name }, index, meals.length),
    all: macros(all),
    foods: eaten,
    ...(training ? { trainingOnly: true as const } : {}),
  });
  const versionOf = (v: VersionRow): VersionFacts => {
    // A partial sum looks like a real one. With a food missing the totals are unknown, as in `versionFacts`.
    const days = v.d.map((d) =>
      v.u
        ? {
            index: d.i,
            name: d.n,
            all: macros([0, 0, 0, 0]),
            meals: d.m,
            rest: null,
          }
        : {
            index: d.i,
            name: d.n,
            all: macros(d.a),
            meals: d.m,
            rest: d.r ? { ...macros(d.r), meals: d.r[4] } : null,
            plates: d.p.map(plateOf),
          },
    );
    const mean = (key: keyof Macros) =>
      days.length
        ? days.reduce((sum, d) => sum + d.all[key], 0) / days.length
        : 0;
    return {
      version: v.v,
      at: v.at,
      days,
      average: {
        kcal: mean('kcal'),
        protein: mean('protein'),
        carbs: mean('carbs'),
        fat: mean('fat'),
      },
      foods: v.f.flatMap(([id, version, only]) => food(id, version, only)),
      alternatives: v.x,
      unreadable: v.u,
    };
  };
  return rows.plans.map((p) => {
    const versions = p.versions.map(versionOf);
    return {
      id: p.id,
      source,
      name: p.name,
      ...(p.clientId ? { client: { id: p.clientId, name: p.name } } : {}),
      goal: p.goal,
      tags: p.tags ?? [],
      favourite: p.favourite ?? false,
      archived: p.archived ?? false,
      ...(p.rev !== undefined ? { rev: p.rev } : {}),
      uses: p.uses ?? 0,
      usedAt:
        p.usedAt ?? (source === 'clients' ? (versions[0]?.at ?? null) : null),
      versions,
    };
  });
}
