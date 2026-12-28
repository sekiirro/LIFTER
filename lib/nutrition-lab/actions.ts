'use server';

import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { isUuid } from '../client-notes/validation';
import { createSessionClient } from '../supabase/server';
import { usablePresets, validatePresets, type CoachPresets } from './presets';
import { validateCoachSettings } from './server';
import type { CoachNutritionSettings } from './types';

export type SaveCoachSettingsResult =
  | { status: 'ok'; settings: CoachNutritionSettings; version: number }
  | {
      status: 'stale_version';
      version: number;
      settings: CoachNutritionSettings | null;
    }
  | { status: 'invalid_input' }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

/**
 * Saves the signed-in coach's own nutrition settings for this workspace with
 * optimistic concurrency control (`expectedVersion = 0` for first save).
 */
export async function saveCoachSettings(
  workspaceId: string,
  settings: unknown,
  expectedVersion: number,
): Promise<SaveCoachSettingsResult> {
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

  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    return { status: 'invalid_input' };
  }

  const validated = validateCoachSettings(settings);
  if (!validated) {
    return { status: 'invalid_input' };
  }

  const { data, error } = await session.rpc('save_coach_nutrition_settings', {
    p_workspace_id: workspaceId,
    p_settings: validated,
    p_expected_version: expectedVersion,
  });

  if (error) {
    if (error.code === '42501') return { status: 'not_permitted' };
    if (error.code === '22023') return { status: 'invalid_input' };
    return { status: 'unavailable' };
  }
  if (!data || typeof data !== 'object') {
    return { status: 'unavailable' };
  }
  if (data.status === 'stale_version') {
    return {
      status: 'stale_version',
      version: Number(data.version) || 0,
      settings: (data.settings as CoachNutritionSettings | null) ?? null,
    };
  }
  if (data.status === 'ok' && Number.isSafeInteger(data.version)) {
    return {
      status: 'ok',
      settings: validated,
      version: data.version as number,
    };
  }
  return { status: 'unavailable' };
}

export type SaveCoachPresetsResult =
  | { status: 'ok'; version: number }
  | { status: 'stale_version'; version: number; presets: CoachPresets }
  | { status: 'invalid_input' }
  | { status: 'unavailable' };

/** Saves the signed-in coach's own calculator presets. `expectedVersion = 0` for the first time. */
export async function saveCoachPresets(
  presets: unknown,
  expectedVersion: number,
): Promise<SaveCoachPresetsResult> {
  const clean = validatePresets(presets);
  if (!clean || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0)
    return { status: 'invalid_input' };
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session) return { status: 'unavailable' };
  const { data, error } = await session.rpc('save_coach_calculator_presets', {
    p_goals: clean,
    p_expected_version: expectedVersion,
  });
  if (error || !data || typeof data !== 'object')
    return {
      status: error?.code === '22023' ? 'invalid_input' : 'unavailable',
    };
  const version = Number(data.version) || 0;
  return data.status === 'ok'
    ? { status: 'ok', version }
    : data.status === 'stale_version'
      ? { status: 'stale_version', version, presets: usablePresets(data.goals) }
      : { status: 'unavailable' };
}
