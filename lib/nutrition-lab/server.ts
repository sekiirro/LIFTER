import 'server-only';

import { getActor } from '../auth/actor';
import { authorize, type Actor } from '../auth/authorize';
import { roleHasCapability } from '../auth/capabilities';
import { isUuid } from '../client-notes/validation';
import masterIntake from '../forms/master-intake-definition.json';
import { parseTagEntry } from '../forms/tag-entries';
import { namesPerson } from '../plan-discovery/reuse';
import { createSessionClient } from '../supabase/server';
import type {
  NutritionDocumentV1,
  NutritionMeal,
  NutritionQuantity,
} from '../plans/nutrition/types';
import { usablePresets, type CoachPresets } from './presets';
import type {
  CalculatorPreset,
  ClientNutritionProfile,
  CoachNutritionSettings,
  GoalKind,
  LabCatalogue,
  LabMemory,
  ProfileFact,
  PublishBlocker,
  RmrEquation,
} from './types';

export type ReadLabCatalogueResult =
  | { status: 'ok'; unchanged: true; version: string }
  | { status: 'ok'; catalogue: LabCatalogue }
  | { status: 'unavailable' };

export type ReadCoachSettingsResult =
  | { status: 'ok'; settings: CoachNutritionSettings; version: number }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

export type ReadPublishReadinessResult =
  { status: 'ok'; blockers: PublishBlocker[] } | { status: 'unavailable' };

const DEFAULT_COACH_SETTINGS: CoachNutritionSettings = {
  preset: null,
  swaps: {},
  favourites: [],
  quickActions: [],
  singleKeys: false,
};

const VALID_EQUATIONS = new Set<RmrEquation>([
  'mifflin',
  'ten-haaf',
  'cunningham-1991',
  'cunningham-1980',
  'harris',
]);
const VALID_GOALS = new Set<GoalKind>([
  'maintain',
  'recomp',
  'cut',
  'cut-hard',
  'bulk',
  'percent',
  'manual',
]);
const VALID_BLOCKERS = new Set<PublishBlocker>([
  'no_subscription',
  'intake_required',
  'empty_plan',
  'client_inactive',
  'not_permitted',
]);
const MAX_SETTINGS_BYTES = 65536;
const MAX_MEMORY_FOODS = 150;
const MAX_MEMORY_MEALS = 24;

function canReadGlobalCatalog(actor: Actor | null): boolean {
  if (!actor || actor.deleted === true || actor.role === null) return false;
  if (!roleHasCapability(actor.role, 'coaching_work')) return false;
  return actor.role === 'platform_owner' || actor.activeWorkspaceIds.length > 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringArray(value: unknown, maxLen: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxLen &&
    value.every((v) => typeof v === 'string' && v.length > 0 && v.length <= 120)
  );
}

function isValidPreset(value: unknown): value is CalculatorPreset {
  if (!isPlainObject(value)) return false;
  if (
    typeof value.equation !== 'string' ||
    !VALID_EQUATIONS.has(value.equation as RmrEquation)
  )
    return false;
  if (value.activityMethod !== 'split' && value.activityMethod !== 'multiplier')
    return false;
  if (
    !isPlainObject(value.protein) ||
    (value.protein.basis !== 'weight' && value.protein.basis !== 'lean') ||
    typeof value.protein.perKg !== 'number' ||
    !Number.isFinite(value.protein.perKg) ||
    value.protein.perKg < 0 ||
    value.protein.perKg > 10
  )
    return false;
  if (
    !isPlainObject(value.fat) ||
    (value.fat.basis !== 'weight' && value.fat.basis !== 'percent') ||
    typeof value.fat.value !== 'number' ||
    !Number.isFinite(value.fat.value) ||
    value.fat.value < 0 ||
    value.fat.value > 100
  )
    return false;
  if (!isPlainObject(value.goals)) return false;
  for (const [k, entry] of Object.entries(value.goals)) {
    if (!VALID_GOALS.has(k as GoalKind)) return false;
    if (!isPlainObject(entry)) return false;
    if (
      entry.mode !== 'pace' &&
      entry.mode !== 'percent' &&
      entry.mode !== 'kcal'
    )
      return false;
    if (typeof entry.value !== 'number' || !Number.isFinite(entry.value))
      return false;
  }
  return true;
}

/** "Ctrl+Shift+S", "H", "F2", "Alt+ArrowUp": a key as lib/nutrition-lab/shortcuts.ts writes it. */
const KEY_SHAPE =
  /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:[^\s+]|[A-Za-z][A-Za-z0-9]{1,14})$/u;

export function validateCoachSettings(
  input: unknown,
): CoachNutritionSettings | null {
  if (!isPlainObject(input)) return null;
  const serialized = JSON.stringify(input);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_SETTINGS_BYTES) return null;

  let preset: CalculatorPreset | null = null;
  if (input.preset !== null && input.preset !== undefined) {
    if (!isValidPreset(input.preset)) return null;
    preset = input.preset;
  }

  if (!isPlainObject(input.swaps)) return null;
  const swapEntries = Object.entries(input.swaps);
  if (swapEntries.length > 300) return null;
  const swaps: Record<string, string[]> = {};
  for (const [foodId, list] of swapEntries) {
    if (!foodId || foodId.length > 120 || !isStringArray(list, 20)) return null;
    swaps[foodId] = [...new Set(list)];
  }

  if (!isStringArray(input.favourites, 200)) return null;
  if (!isStringArray(input.quickActions, 50)) return null;
  if (typeof input.singleKeys !== 'boolean') return null;
  /* Settings saved before keys could be changed have none. */
  const keys = input.keys ?? {};
  if (!isPlainObject(keys)) return null;
  const changed = Object.entries(keys);
  if (
    changed.length > 60 ||
    changed.some(
      ([id, key]) =>
        !/^[a-z][a-z-]{0,39}$/.test(id) ||
        (key !== null && (typeof key !== 'string' || !KEY_SHAPE.test(key))),
    )
  )
    return null;

  return {
    preset,
    swaps,
    favourites: [...new Set(input.favourites)],
    quickActions: [...input.quickActions],
    singleKeys: input.singleKeys,
    ...(changed.length
      ? { keys: Object.fromEntries(changed) as Record<string, string | null> }
      : {}),
  };
}

/**
 * Single round-trip catalogue reader for coaching staff. Returns
 * `{ status: 'ok', unchanged: true, version }` when the client already holds
 * the current version.
 */
export async function readLabCatalogue(
  knownVersion?: string,
): Promise<ReadLabCatalogueResult> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session || !canReadGlobalCatalog(actor)) {
    return { status: 'unavailable' };
  }
  const { data, error } = await session.rpc('nutrition_lab_catalogue', {
    p_known_version:
      typeof knownVersion === 'string' && knownVersion.trim()
        ? knownVersion.trim()
        : null,
  });
  if (error || !isPlainObject(data) || typeof data.version !== 'string') {
    return { status: 'unavailable' };
  }
  if (data.unchanged === true) {
    return { status: 'ok', unchanged: true, version: data.version };
  }
  if (!Array.isArray(data.foods)) {
    return { status: 'unavailable' };
  }
  return {
    status: 'ok',
    catalogue: {
      version: data.version,
      foods: data.foods as LabCatalogue['foods'],
    },
  };
}

/** Whose plan it is, however the join is written out. */
const clientOf = (root: unknown): string | null => {
  const one = (Array.isArray(root) ? root[0] : root) as {
    client_id?: unknown;
  } | null;
  return typeof one?.client_id === 'string' ? one.client_id : null;
};

/**
 * Names of clients this coach may work with, by id. The clients table is closed to signed-in roles, so this asks the
 * one function that may answer. null means it could not be read, and then nothing may be taken for nameless.
 */
export async function readClientNames(
  session: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  workspaceId: string,
  ids: string[],
): Promise<Map<string, string | null> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await session.rpc('nutrition_client_names', {
    p_workspace_id: workspaceId,
    p_client_ids: ids,
  });
  if (error || !Array.isArray(data)) return null;
  return new Map(
    (data as { client_id: string; name: string | null }[]).map((row) => [
      row.client_id,
      row.name,
    ]),
  );
}

function mealsFromDocument(doc: unknown): NutritionMeal[] {
  if (!isPlainObject(doc)) return [];
  if (doc.structure === 'single_day' && Array.isArray(doc.meals)) {
    return doc.meals as NutritionMeal[];
  }
  if (Array.isArray(doc.days)) {
    return doc.days.flatMap((d) =>
      isPlainObject(d) && Array.isArray(d.meals)
        ? (d.meals as NutritionMeal[])
        : [],
    );
  }
  return [];
}

function isValidQuantity(q: unknown): q is NutritionQuantity {
  if (!isPlainObject(q) || typeof q.value !== 'string') return false;
  if (!isPlainObject(q.unit)) return false;
  if (q.unit.kind === 'basis') {
    return q.unit.value === 'g' || q.unit.value === 'ml';
  }
  if (q.unit.kind === 'serving') {
    return typeof q.unit.unitKey === 'string' && q.unit.unitKey.length > 0;
  }
  return false;
}

/**
 * Coach's own recent foods (max 150) and distinct non-empty meals (max 24)
 * derived from nutrition drafts & revisions this coach edited in this
 * workspace. Never returns client names, client ids or plan ids.
 */
export async function readLabMemory(
  workspaceId: string,
): Promise<LabMemory | null> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !session ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'coaching_work', workspaceId)
  ) {
    return null;
  }

  const [draftsRes, revisionsRes] = await Promise.all([
    session
      .from('plan_drafts')
      .select('content, updated_at, plan_roots!inner(plan_kind, client_id)')
      .eq('workspace_id', workspaceId)
      .eq('updated_by', actor.userId)
      .eq('plan_roots.plan_kind', 'nutrition')
      .order('updated_at', { ascending: false })
      .limit(80),
    session
      .from('plan_revisions')
      .select('content, published_at, plan_roots!inner(client_id)')
      .eq('workspace_id', workspaceId)
      .eq('authored_by', actor.userId)
      .eq('plan_kind', 'nutrition')
      .order('published_at', { ascending: false })
      .limit(80),
  ]);

  if (draftsRes.error || revisionsRes.error) {
    return null;
  }

  const sources: { content: unknown; at: string; client: string | null }[] = [];
  for (const row of draftsRes.data ?? []) {
    if (typeof row.updated_at === 'string') {
      sources.push({
        content: row.content,
        at: row.updated_at,
        client: clientOf(row.plan_roots),
      });
    }
  }
  for (const row of revisionsRes.data ?? []) {
    if (typeof row.published_at === 'string') {
      sources.push({
        content: row.content,
        at: row.published_at,
        client: clientOf(row.plan_roots),
      });
    }
  }
  sources.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const names = await readClientNames(session, workspaceId, [
    ...new Set(sources.flatMap((source) => source.client ?? [])),
  ]);

  const foodMap = new Map<
    string,
    { quantity: NutritionQuantity; uses: number; lastUsedAt: string }
  >();
  const mealMap = new Map<string, LabMemory['meals'][number]>();

  for (const source of sources) {
    const doc = source.content as Partial<NutritionDocumentV1>;
    const meals = mealsFromDocument(doc);
    // These meals are offered for every client, so a meal called after one of them gets a plain name.
    const known = source.client ? names?.has(source.client) : false;
    const named = known ? namesPerson(names!.get(source.client!)!) : () => true;
    for (const [place, meal] of meals.entries()) {
      if (!isPlainObject(meal) || !Array.isArray(meal.items)) continue;
      const validItems: LabMemory['meals'][number]['items'] = [];
      for (const item of meal.items) {
        if (
          !isPlainObject(item) ||
          typeof item.foodId !== 'string' ||
          typeof item.foodVersion !== 'number' ||
          !isValidQuantity(item.quantity)
        )
          continue;

        const prev = foodMap.get(item.foodId);
        if (!prev) {
          foodMap.set(item.foodId, {
            quantity: item.quantity,
            uses: 1,
            lastUsedAt: source.at,
          });
        } else {
          prev.uses += 1;
          if (source.at > prev.lastUsedAt) {
            prev.lastUsedAt = source.at;
            prev.quantity = item.quantity;
          }
        }
        validItems.push({
          foodId: item.foodId,
          foodVersion: item.foodVersion,
          quantity: item.quantity,
        });
      }

      if (validItems.length === 0) continue;
      const said = {
        ar:
          isPlainObject(meal.name) && typeof meal.name.ar === 'string'
            ? meal.name.ar
            : '',
        en:
          isPlainObject(meal.name) && typeof meal.name.en === 'string'
            ? meal.name.en
            : '',
      };
      const { ar: nameAr, en: nameEn } = named(said)
        ? { ar: `وجبة ${place + 1}`, en: `Meal ${place + 1}` }
        : said;
      const sig = JSON.stringify({
        ar: nameAr.trim().toLowerCase(),
        en: nameEn.trim().toLowerCase(),
        items: validItems.map((i) => ({
          id: i.foodId,
          v: i.foodVersion,
          q: i.quantity,
        })),
      });
      if (!mealMap.has(sig) && mealMap.size < MAX_MEMORY_MEALS) {
        mealMap.set(sig, {
          name: { ar: nameAr, en: nameEn },
          items: validItems,
          usedAt: source.at,
        });
      }
    }
  }

  const foods = [...foodMap.entries()]
    .map(([foodId, entry]) => ({
      foodId,
      quantity: entry.quantity,
      uses: entry.uses,
      lastUsedAt: entry.lastUsedAt,
    }))
    .sort((a, b) =>
      b.uses !== a.uses
        ? b.uses - a.uses
        : a.lastUsedAt < b.lastUsedAt
          ? 1
          : -1,
    )
    .slice(0, MAX_MEMORY_FOODS);

  return {
    foods,
    meals: [...mealMap.values()].slice(0, MAX_MEMORY_MEALS),
  };
}

/** Reads the signed-in coach's own nutrition settings for this workspace. */
export async function readCoachSettings(
  workspaceId: string,
): Promise<ReadCoachSettingsResult> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !session ||
    !isUuid(workspaceId) ||
    !authorize(actor, 'coaching_work', workspaceId)
  ) {
    return { status: 'not_permitted' };
  }

  const { data, error } = await session
    .from('coach_nutrition_settings')
    .select('settings, version')
    .eq('user_id', actor.userId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) return { status: 'unavailable' };
  if (!data) {
    return {
      status: 'ok',
      settings: {
        ...DEFAULT_COACH_SETTINGS,
        swaps: {},
        favourites: [],
        quickActions: [],
      },
      version: 0,
    };
  }
  const validated = validateCoachSettings(data.settings);
  if (!validated) {
    return {
      status: 'ok',
      settings: {
        ...DEFAULT_COACH_SETTINGS,
        swaps: {},
        favourites: [],
        quickActions: [],
      },
      version: Number(data.version) || 1,
    };
  }
  return {
    status: 'ok',
    settings: validated,
    version: Number(data.version),
  };
}

export type ReadCoachPresetsResult =
  | { status: 'ok'; presets: CoachPresets; version: number }
  | { status: 'unavailable' };

/** The signed-in coach's own calculator presets. They belong to the person: every workspace and every device has them. */
export async function readCoachPresets(): Promise<ReadCoachPresetsResult> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session) return { status: 'unavailable' };
  const { data, error } = await session
    .from('coach_calculator_presets')
    .select('goals, version')
    .eq('user_id', actor.userId)
    .maybeSingle();
  if (error) return { status: 'unavailable' };
  return {
    status: 'ok',
    presets: usablePresets(data?.goals),
    version: Number(data?.version ?? 0) || 0,
  };
}

/** Side-effect-free publish readiness check using publish_nutrition_revision rules. */
export async function readPublishReadiness(
  planId: string,
): Promise<ReadPublishReadinessResult> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session || !isUuid(planId)) {
    return { status: 'ok', blockers: ['not_permitted'] };
  }
  const root = await session
    .from('plan_roots')
    .select('workspace_id')
    .eq('id', planId)
    .eq('plan_kind', 'nutrition')
    .maybeSingle();
  const workspaceId = root.data?.workspace_id;
  if (!isUuid(workspaceId) || !authorize(actor, 'coaching_work', workspaceId)) {
    return { status: 'ok', blockers: ['not_permitted'] };
  }
  const { data, error } = await session.rpc(
    'read_nutrition_publish_readiness',
    {
      p_plan_id: planId,
    },
  );
  if (error?.code === '42501')
    return { status: 'ok', blockers: ['not_permitted'] };
  if (error || !isPlainObject(data) || !Array.isArray(data.blockers)) {
    return { status: 'unavailable' };
  }
  const blockers = data.blockers.filter(
    (b): b is PublishBlocker =>
      typeof b === 'string' && VALID_BLOCKERS.has(b as PublishBlocker),
  );
  return { status: 'ok', blockers };
}

function fact<T>(
  value: T | null | undefined,
  source: 'intake' | 'checkin' | 'profile',
  at: string | null | undefined,
): ProfileFact<T> {
  if (value === null || value === undefined || !at) return null;
  return { value, source, at };
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function toNonEmptyText(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (isPlainObject(value)) {
    const detail =
      typeof value.detail === 'string'
        ? value.detail
        : typeof value.details === 'string'
          ? value.details
          : typeof value.text === 'string'
            ? value.text
            : null;
    if (detail && detail.trim()) return detail.trim();
    if (typeof value.value === 'boolean') return value.value ? 'yes' : 'no';
    if (typeof value.answer === 'boolean') return value.answer ? 'yes' : 'no';
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return null;
}

function parseGoal(
  raw: unknown,
): 'cutting' | 'extreme_cutting' | 'muscle_gain' | 'recomposition' | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'cutting' || v === 'cut') return 'cutting';
  if (v === 'extreme_cutting' || v === 'cut_fast' || v === 'aggressive_cut')
    return 'extreme_cutting';
  if (v === 'muscle_gain' || v === 'bulk' || v === 'bulk_fast' || v === 'gain')
    return 'muscle_gain';
  if (v === 'recomposition' || v === 'recomp') return 'recomposition';
  return null;
}

function parseActivity(
  raw: unknown,
): 'sedentary' | 'light' | 'moderate' | 'high' | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'sedentary' || v === 'light' || v === 'moderate' || v === 'high') {
    return v;
  }
  return null;
}

function parseBudget(raw: unknown): 'low' | 'medium' | 'high' | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'low' || v === 'medium' || v === 'high') return v;
  return null;
}

function parseClientGoalType(
  raw: unknown,
): 'fat_loss' | 'muscle_gain' | 'maintenance' | null {
  if (raw === 'fat_loss' || raw === 'muscle_gain' || raw === 'maintenance') {
    return raw;
  }
  return null;
}

function parseTagList(
  raw: unknown,
): { foodId: string | null; label: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { foodId: string | null; label: string }[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string' || !entry.trim()) continue;
    const parsed = parseTagEntry(entry);
    if (!parsed.label) continue;
    out.push({ foodId: parsed.id, label: parsed.label });
  }
  return out;
}

type Label = { ar: string; en: string };
const MASTER_FOODS = new Map<string, Label>(
  (() => {
    const question = masterIntake.questions.find(
      (item) => item.id === 'N08.foods',
    ) as { choices?: string[]; optionLabels?: Label[] } | undefined;
    return (question?.choices ?? []).map((choice, i): [string, Label] => [
      choice,
      question?.optionLabels?.[i] ?? { ar: choice, en: choice },
    ]);
  })(),
);

/** The label the client saw, then the master form's own label, then the readable part of the code. */
function budgetFoodLabel(code: string, versionSnapshot: unknown): Label {
  const questions =
    isPlainObject(versionSnapshot) && Array.isArray(versionSnapshot.questions)
      ? versionSnapshot.questions
      : [];
  const question = questions.find(
    (item) => isPlainObject(item) && item.id === 'N08.foods',
  );
  if (isPlainObject(question) && Array.isArray(question.choices)) {
    const labels = question.optionLabels ?? question.choiceLabels;
    const label = Array.isArray(labels)
      ? labels[question.choices.indexOf(code)]
      : undefined;
    if (typeof label === 'string' && label.trim())
      return { ar: label.trim(), en: label.trim() };
    if (isPlainObject(label)) {
      const ar = typeof label.ar === 'string' ? label.ar.trim() : '';
      const en = typeof label.en === 'string' ? label.en.trim() : '';
      if (ar || en) return { ar: ar || en, en: en || ar };
    }
  }
  const known = MASTER_FOODS.get(code);
  if (known) return known;
  const plain = code
    .slice(code.indexOf(':') + 1)
    .replace(/[-_]+/g, ' ')
    .trim();
  return { ar: plain, en: plain };
}

function emptyProfile(): ClientNutritionProfile {
  return {
    assignmentId: null,
    formTitle: null,
    submittedAt: null,
    sex: null,
    dateOfBirth: null,
    ageYears: null,
    heightCm: null,
    weightKg: null,
    laterWeights: [],
    goal: null,
    clientGoalType: null,
    dailyActivity: null,
    wantedTrainingDays: null,
    sessionMinutes: null,
    otherSport: null,
    bodyFatPicture: null,
    mealCount: null,
    trainingTiming: null,
    weighing: null,
    hunger: null,
    budget: null,
    budgetFoods: [],
    liked: [],
    disliked: [],
    allergies: null,
    medication: null,
    chronic: null,
    job: null,
    typicalDay: null,
  };
}

/**
 * Single audited read of everything the lab needs about one client.
 * Writes exactly ONE `form.answer_viewed` audit row when an intake submission
 * exists. Returns nulls (never an error) when no master intake form exists.
 */
export async function readClientNutritionProfile(
  workspaceId: string,
  clientId: string,
): Promise<ClientNutritionProfile | null> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !session ||
    !isUuid(workspaceId) ||
    !isUuid(clientId) ||
    !authorize(actor, 'coaching_work', workspaceId) ||
    !authorize(actor, 'read_form_answers', workspaceId)
  ) {
    return null;
  }

  const { data, error } = await session.rpc('read_client_nutrition_profile', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  if (error) return null;
  if (!data || !isPlainObject(data)) return emptyProfile();

  const submittedAt =
    typeof data.submittedAt === 'string' ? data.submittedAt : null;
  const answers = isPlainObject(data.answers) ? data.answers : {};
  const dob = typeof data.dateOfBirth === 'string' ? data.dateOfBirth : null;
  const clientGoal = parseClientGoalType(data.clientGoalType);
  const clientGoalAt =
    typeof data.clientGoalUpdatedAt === 'string'
      ? data.clientGoalUpdatedAt
      : null;

  const laterWeights: { kg: number; at: string }[] = [];
  if (Array.isArray(data.laterWeights)) {
    for (const row of data.laterWeights) {
      if (!isPlainObject(row) || typeof row.at !== 'string') continue;
      const kg = toFiniteNumber(row.raw);
      if (kg !== null && kg > 20 && kg < 400) {
        laterWeights.push({ kg, at: row.at });
      }
    }
  }

  const sexRaw =
    typeof answers.B06 === 'string' ? answers.B06.toLowerCase() : null;
  const sexValue: 'male' | 'female' | null =
    sexRaw === 'male' || sexRaw === 'female' ? sexRaw : null;

  const bodyFatMatch =
    typeof answers.N12 === 'string'
      ? /^(?:male|female)-(\d{1,2})$/i.exec(answers.N12.trim())
      : null;
  const bodyFatNum = bodyFatMatch ? Number(bodyFatMatch[1]) : null;

  const budgetFoods = Array.isArray(answers['N08.foods'])
    ? answers['N08.foods']
        .filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        )
        .map((code) => budgetFoodLabel(code, data.versionSnapshot))
    : [];

  const detailFor = (id: string) =>
    answers[`${id}.details`] ?? answers[`${id}.detail`] ?? answers[id];

  const hungerVal = toFiniteNumber(answers.N11);
  const mealCountVal = toFiniteNumber(answers['N07.meal_count']);
  const wantedDaysVal = toFiniteNumber(answers.T03);
  const sessionMinVal = toFiniteNumber(answers.T04);
  const heightVal = toFiniteNumber(answers.N02);
  const weightVal = toFiniteNumber(answers.B04);
  const ageVal = toFiniteNumber(answers.B02);

  return {
    assignmentId:
      typeof data.assignmentId === 'string' ? data.assignmentId : null,
    formTitle: typeof data.formTitle === 'string' ? data.formTitle : null,
    submittedAt,
    sex: fact(sexValue, 'intake', submittedAt),
    dateOfBirth: fact(dob, 'profile', dob),
    ageYears: fact(
      ageVal !== null && ageVal > 0 && ageVal < 130 ? ageVal : null,
      'intake',
      submittedAt,
    ),
    heightCm: fact(
      heightVal !== null && heightVal > 50 && heightVal < 280
        ? heightVal
        : null,
      'intake',
      submittedAt,
    ),
    weightKg: fact(
      weightVal !== null && weightVal > 20 && weightVal < 400
        ? weightVal
        : null,
      'intake',
      submittedAt,
    ),
    laterWeights,
    goal: fact(
      parseGoal(answers.T01) ?? parseGoal(answers.N01),
      'intake',
      submittedAt,
    ),
    clientGoalType: fact(clientGoal, 'profile', clientGoalAt),
    dailyActivity: fact(parseActivity(answers.N03), 'intake', submittedAt),
    wantedTrainingDays: fact(
      wantedDaysVal !== null &&
        Number.isInteger(wantedDaysVal) &&
        wantedDaysVal >= 1 &&
        wantedDaysVal <= 7
        ? wantedDaysVal
        : null,
      'intake',
      submittedAt,
    ),
    sessionMinutes: fact(
      sessionMinVal !== null && sessionMinVal > 0 && sessionMinVal <= 600
        ? sessionMinVal
        : null,
      'intake',
      submittedAt,
    ),
    otherSport: fact(toNonEmptyText(detailFor('T05')), 'intake', submittedAt),
    bodyFatPicture: fact(
      bodyFatNum !== null && Number.isFinite(bodyFatNum) ? bodyFatNum : null,
      'intake',
      submittedAt,
    ),
    mealCount: fact(
      mealCountVal !== null &&
        Number.isInteger(mealCountVal) &&
        mealCountVal >= 1 &&
        mealCountVal <= 12
        ? mealCountVal
        : null,
      'intake',
      submittedAt,
    ),
    trainingTiming: fact(
      toNonEmptyText(answers['N07.training_timing']),
      'intake',
      submittedAt,
    ),
    weighing: fact(toNonEmptyText(answers.N10), 'intake', submittedAt),
    hunger: fact(
      hungerVal !== null && hungerVal >= 0 && hungerVal <= 10
        ? hungerVal
        : null,
      'intake',
      submittedAt,
    ),
    budget: fact(parseBudget(answers.N08), 'intake', submittedAt),
    budgetFoods,
    liked: parseTagList(answers['N09.liked']),
    disliked: parseTagList(answers['N09.disliked']),
    allergies: fact(toNonEmptyText(detailFor('N04')), 'intake', submittedAt),
    medication: fact(toNonEmptyText(detailFor('N05')), 'intake', submittedAt),
    chronic: fact(toNonEmptyText(detailFor('B03')), 'intake', submittedAt),
    job: fact(toNonEmptyText(answers.B05), 'intake', submittedAt),
    typicalDay: fact(toNonEmptyText(answers.N06), 'intake', submittedAt),
  };
}
