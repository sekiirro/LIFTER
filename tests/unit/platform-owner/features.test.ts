import { describe, expect, it } from 'vitest';
import {
  defaultFeatureState,
  isFeatureEnabled,
  toggleFeature,
} from '../../../lib/platform-owner/features';

describe('workspace feature state', () => {
  it('preserves defaults when a key is absent and only disables explicit false', () => {
    const state = defaultFeatureState();
    expect(isFeatureEnabled(state, 'leaderboard')).toBe(true);
    expect(
      isFeatureEnabled({ ...state, leaderboard: false }, 'leaderboard'),
    ).toBe(false);
  });

  it('propagates required features when toggling a dependent feature', () => {
    const state = toggleFeature(
      { ...defaultFeatureState(), progress_tracking: false },
      'leaderboard',
      true,
    );
    expect(state.progress_tracking).toBe(true);
    expect(state.leaderboard).toBe(true);
  });
});
