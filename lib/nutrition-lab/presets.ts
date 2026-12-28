/** A coach's own starting points in the calculator: one for each goal they changed, and the method they start with. Pure, for the browser and the server. */
import type { GoalSetting } from './energy';
import type { CalculatorPreset, RmrEquation } from './types';

export const PRESET_GOALS = [
  'cut-hard',
  'cut',
  'recomp',
  'maintain',
  'bulk',
] as const;
export type PresetGoal = (typeof PRESET_GOALS)[number];
export type PresetRules = {
  setting: GoalSetting;
  protein: CalculatorPreset['protein'];
  fat: CalculatorPreset['fat'];
};
export type PresetMethod = Pick<
  CalculatorPreset,
  'equation' | 'activityMethod'
>;
export type CoachPresets = Partial<Record<PresetGoal, PresetRules>> & {
  method?: PresetMethod;
};

export const PRESET_EQUATIONS: readonly RmrEquation[] = [
  'mifflin',
  'ten-haaf',
  'cunningham-1991',
  'cunningham-1980',
  'harris',
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const within = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= low &&
  value <= high;

/* Wider than the calculator lets a coach go, so nothing they made is refused; tight enough that nothing else gets in. */
const REACH = {
  kcal: [-5000, 5000],
  percent: [-90, 200],
  pace: [-10, 10],
} as const;

function rulesOf(input: unknown): PresetRules | null {
  if (!isObject(input)) return null;
  const { setting, protein, fat } = input;
  if (!isObject(setting) || !isObject(protein) || !isObject(fat)) return null;
  const { mode, value } = setting;
  if (mode !== 'kcal' && mode !== 'percent' && mode !== 'pace') return null;
  const [low, high] = REACH[mode];
  if (!within(value, low, high)) return null;
  if (!within(protein.perKg, 0, 10) || !within(fat.value, 0, 100)) return null;
  if (protein.basis !== 'weight' && protein.basis !== 'lean') return null;
  if (fat.basis !== 'weight' && fat.basis !== 'percent') return null;
  return {
    setting: { mode, value },
    protein: { basis: protein.basis, perKg: protein.perKg },
    fat: { basis: fat.basis, value: fat.value },
  };
}

function methodOf(input: unknown): PresetMethod | null {
  if (!isObject(input)) return null;
  const { equation, activityMethod } = input;
  const known = PRESET_EQUATIONS.find((entry) => entry === equation);
  if (!known) return null;
  if (activityMethod !== 'split' && activityMethod !== 'multiplier')
    return null;
  return { equation: known, activityMethod };
}

/** Only what a preset is made of. Null when something in it is not one. */
export function validatePresets(input: unknown): CoachPresets | null {
  if (!isObject(input)) return null;
  const presets: CoachPresets = {};
  for (const [goal, rules] of Object.entries(input)) {
    if (goal === 'method') {
      const method = methodOf(rules);
      if (!method) return null;
      presets.method = method;
      continue;
    }
    if (!(PRESET_GOALS as readonly string[]).includes(goal)) return null;
    const clean = rulesOf(rules);
    if (!clean) return null;
    presets[goal as PresetGoal] = clean;
  }
  return presets;
}

/** What can be used of presets that were kept somewhere a person can change, for example on the device. */
export function usablePresets(input: unknown): CoachPresets {
  if (!isObject(input)) return {};
  const presets: CoachPresets = {};
  for (const goal of PRESET_GOALS) {
    const clean = rulesOf(input[goal]);
    if (clean) presets[goal] = clean;
  }
  const method = methodOf(input.method);
  if (method) presets.method = method;
  return presets;
}
