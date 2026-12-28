/**
 * What the plan picker promises its host. Agreed with the Nutrition Lab session on 2026-12-24.
 * The picker draws content only: the host owns the window, undo, saving and shortcuts.
 */
import type { Macros } from '../nutrition-lab/types';
import type { NutritionSnapshotEntry } from '../plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../plans/nutrition/types';
import type { Condition, Goal, PlanEntry, SearchResult, Source } from './types';
import type { SearchOptions, Way } from './match';
import type { Suggestion } from './suggest';

export type PickedPlan = {
  /** Valid document, fresh ids, no private notes, no targets written for another person. */
  document: NutritionDocumentV1;
  /** Every food version the document uses: it may point at versions the live catalogue no longer lists. */
  entries: NutritionSnapshotEntry[];
  /** One plan, or several when the day was put together from different plans. */
  sources: { kind: Source; id: string; version: number; name: string }[];
  /**
   * `plan` takes the whole structure, only offered for an empty draft. `meals` is added to the open day.
   * `day` would replace the open day, so the picker never sends it for a draft that has food.
   */
  scope: 'plan' | 'day' | 'meals';
  /** Open the host's balance review as the next, separate step. The document is always the plan as it was written. */
  adjust: boolean;
};

export type PlanPickerProps = {
  workspaceId: string;
  clientId: string | null;
  /** With a goal, the picker opens already asking for it. */
  client?: {
    name: string;
    goal?: Goal | null;
    dislikes?: readonly string[];
    meals?: number;
  } | null;
  targets: Macros | null;
  draftIsEmpty: boolean;
  initialSource?: Source;
  locale: 'ar' | 'en';
  phone: boolean;
  /** False, now or later: the host could not take it. The picker then counts no use. The host closes its window. */
  onApply: (picked: PickedPlan) => boolean | void | Promise<boolean>;
  onClose: () => void;
  /** The host is making something of the plan that was chosen: its button says so, and cannot be pressed twice. */
  pending?: boolean;
};

/** Plans per 100 kcal, before any calorie condition: the shape of the library. */
export type ShelfStep = { value: number; count: number };
export type Plans = {
  result: SearchResult;
  /** How many each group really has. `result` may hold only the first page of them. */
  counts: Record<keyof SearchResult, number>;
  total: number;
};
/** What each choice in the filter would leave, with everything else that was asked as it is. */
export type Facets = {
  /** Plans the choices are counted from: everything in this library that is not in the archive. */
  pool: number;
  goals: Record<Goal, number>;
  /** By meals a day. */
  meals: Record<number, number>;
  /** Foods and how many plans have them, whatever was asked, so plates stay where they are. */
  foods: { food: string; n: number }[];
};
export type Words = {
  words: Suggestion[];
  /** Only when nothing was found. */
  ways: Way[];
  shelf: ShelfStep[];
  facets: Facets;
  /** Only when nothing was found and calories were asked for: the plan closest to them. */
  nearest: PlanEntry | null;
};
export type Answer = Plans & Words;
export type Ask = {
  conditions: readonly Condition[];
  options: SearchOptions;
  /** Language the suggested words are written in. */ lang: 'ar' | 'en';
  /** Plans per group to send back. A library already on the device ignores it. */ limit?: number;
};

/** A plan with everything needed to draw and copy it. `notes` counts what was left behind on the server, never what it said. */
export type PlanDocument = {
  document: NutritionDocumentV1;
  entries: NutritionSnapshotEntry[];
  notes: number;
};
/** The line under the page's title. */
export type LibrarySummary = {
  total: number;
  month: number;
  noGoal: number;
  archived: number;
};

/** Where plans come from. The interface never knows whether an answer was local or came from the server. */
export interface DiscoveryPort {
  readonly source: Source;
  /** Food words of this library, so "شوفان" is understood without "فيه". */
  readonly foods: ReadonlyMap<string, string>;
  /** Tags used in this workspace. */
  readonly tags: readonly string[];
  readonly summary?: LibrarySummary;
  /** Small libraries answer at once from facts already on the device; otherwise null. */
  now(ask: Ask): Plans | null;
  /** The next words for a library on the device. Asked for after the plans are on screen. */
  words?(ask: Ask, found: Plans): Words;
  ask(ask: Ask, signal: AbortSignal): Promise<Answer>;
  document(entry: PlanEntry, version: number): Promise<PlanDocument | null>;
}
