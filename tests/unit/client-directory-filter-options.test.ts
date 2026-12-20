import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: vi.fn() }));
vi.mock('../../lib/supabase/server', () => ({ createSessionClient: vi.fn() }));

import { groupPackageVersions } from '../../lib/client-directory/filter-options';
import { toRequestFilters } from '../../lib/client-directory/table-filters';

describe('Package filter options (CT-FLT-1)', () => {
  it('groups package versions by name and purchased duration, stable order', () => {
    const groups = groupPackageVersions([
      { id: 'b2', name_en: 'Pro', duration_days: 90 },
      { id: 'a1', name_en: 'Basic', duration_days: 30 },
      { id: 'b1', name_en: 'Pro', duration_days: 90 },
      { id: 'b3', name_en: 'Pro', duration_days: 30 },
    ]);
    expect(groups.map((g) => [g.name, g.durationDays, g.versionIds])).toEqual([
      ['Basic', 30, ['a1']],
      ['Pro', 30, ['b3']],
      ['Pro', 90, ['b2', 'b1']],
    ]);
  });

  it('expands a group key to every version id in the request', () => {
    const state = {
      workspaceIds: [],
      status: [],
      packageIds: ['b2'],
      trainerIds: [],
      expiry: [],
      urgency: [],
    };
    expect(toRequestFilters(state, { b2: ['b2', 'b1'] })).toEqual({
      packageVersionIds: ['b2', 'b1'],
    });
  });
});
