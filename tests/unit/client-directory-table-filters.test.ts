import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTERS,
  MAX_SEARCH_TOKENS,
  TRAINER_UNASSIGNED,
  activeFilterCount,
  addSearchToken,
  filterChips,
  normalizeToken,
  removeFilter,
  removeSearchToken,
  selectAllState,
  toRequestFilters,
  toggleAllVisible,
  toggleFilter,
  toggleSelected,
} from '../../lib/client-directory/table-filters';
import { parseClientDirectoryRequest } from '../../lib/client-directory/directory-v2';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const PKG = '11111111-1111-4111-8111-111111111111';
const TRN = '22222222-2222-4222-8222-222222222222';

describe('filters (CT-FLT-1)', () => {
  it('is multi-select per category and removable', () => {
    let state = toggleFilter(EMPTY_FILTERS, 'status', 'active');
    state = toggleFilter(state, 'status', 'frozen');
    state = toggleFilter(state, 'urgency', 'HIGH');
    expect(activeFilterCount(state)).toBe(3);
    expect(filterChips(state)).toEqual([
      { category: 'status', value: 'active' },
      { category: 'status', value: 'frozen' },
      { category: 'urgency', value: 'HIGH' },
    ]);
    state = toggleFilter(state, 'status', 'active');
    expect(state.status).toEqual(['frozen']);
    expect(removeFilter(state, 'urgency', 'HIGH').urgency).toEqual([]);
  });

  it('maps to the directory request: OR inside a category, AND between categories', () => {
    let state = toggleFilter(EMPTY_FILTERS, 'status', 'active');
    state = toggleFilter(state, 'status', 'pending');
    state = toggleFilter(state, 'packageIds', PKG);
    state = toggleFilter(state, 'expiry', 'expiringSoon');
    state = toggleFilter(state, 'urgency', 'MID');
    state = toggleFilter(state, 'status', 'other');
    const filters = toRequestFilters(state);
    expect(filters).toEqual({
      status: ['active', 'future', 'pending-approval', 'other'],
      packageVersionIds: [PKG],
      expiryBuckets: ['expiring_72h'],
      urgency: ['MID'],
    });
    expect(
      parseClientDirectoryRequest({
        workspaceId: WS,
        searchTokens: [],
        filters,
        sort: { field: 'urgency', direction: 'asc' },
        page: { limit: 50, cursor: null },
      }),
    ).not.toBeNull();
    expect(toRequestFilters(EMPTY_FILTERS)).toEqual({});
  });

  it('maps trainer UUIDs and unassigned sentinel to trainerIds + includeUnassigned', () => {
    let state = toggleFilter(EMPTY_FILTERS, 'trainerIds', TRN);
    state = toggleFilter(state, 'trainerIds', TRAINER_UNASSIGNED);
    const filters = toRequestFilters(state);
    expect(filters).toEqual({
      trainerIds: [TRN],
      includeUnassigned: true,
    });
    expect(
      parseClientDirectoryRequest({
        workspaceId: WS,
        searchTokens: [],
        filters,
        sort: { field: 'urgency', direction: 'asc' },
        page: { limit: 50, cursor: null },
      }),
    ).not.toBeNull();
    const onlyUnassigned = toRequestFilters(
      toggleFilter(EMPTY_FILTERS, 'trainerIds', TRAINER_UNASSIGNED),
    );
    expect(onlyUnassigned).toEqual({ includeUnassigned: true });
  });
});

describe('search tokens (CT-SRCH-1 / C08)', () => {
  it('keeps hyphens inside one token (no hyphen delimiter)', () => {
    expect(addSearchToken([], 'ahmed-ali')).toEqual(['ahmed-ali']);
    expect(normalizeToken('  Mary   Jane ')).toBe('Mary Jane');
  });

  it('ignores empty, duplicate (case-insensitive) and over-limit tokens', () => {
    expect(addSearchToken(['hana'], '   ')).toEqual(['hana']);
    expect(addSearchToken(['hana'], 'HANA')).toEqual(['hana']);
    expect(addSearchToken([], 'x'.repeat(101))).toEqual([]);
    const full = Array.from({ length: MAX_SEARCH_TOKENS }, (_, i) => `t${i}`);
    expect(addSearchToken(full, 'extra')).toEqual(full);
  });

  it('removes a token and the request accepts the result', () => {
    const tokens = addSearchToken(addSearchToken([], 'عمر'), 'omar');
    expect(removeSearchToken(tokens, 'عمر')).toEqual(['omar']);
    expect(
      parseClientDirectoryRequest({
        workspaceId: WS,
        searchTokens: tokens,
        filters: {},
        sort: { field: 'status', direction: 'desc' },
        page: { limit: 50, cursor: null },
      })?.searchTokens,
    ).toEqual(tokens);
  });
});

describe('selection (preserved across search, filter, paging)', () => {
  it('preserves page selections across page 1 → 2 → 1 and search/filter changes', () => {
    let selected = toggleSelected(new Set(), 'page-1-a');
    selected = toggleSelected(selected, 'page-1-b');

    // Moving to page 2 changes visible rows, not the selected-id set.
    selected = toggleSelected(selected, 'page-2-a');
    expect(selected.size).toBe(3);

    // Return to page 1: both checks remain selected, as does the off-page id.
    expect(selectAllState(selected, ['page-1-a', 'page-1-b'])).toBe('all');
    expect([...selected]).toEqual(['page-1-a', 'page-1-b', 'page-2-a']);

    // A search/filter presents a different result set without discarding picks.
    expect(selectAllState(selected, ['matching-client'])).toBe('none');
    expect(selected.size).toBe(3);
    selected = toggleSelected(selected, 'matching-client');
    expect(selected.size).toBe(4);
    expect([...selected]).toContain('page-1-a');
    expect([...selected]).toContain('page-2-a');
  });

  it('toggles all visible rows without clearing other-page selections', () => {
    let selected = toggleSelected(new Set(), 'off-page');
    expect(selectAllState(selected, ['a', 'b'])).toBe('none');
    selected = toggleAllVisible(selected, ['a', 'b']);
    expect(selectAllState(selected, ['a', 'b'])).toBe('all');
    expect([...selected].sort()).toEqual(['a', 'b', 'off-page']);
    selected = toggleAllVisible(selected, ['a', 'b']);
    expect([...selected]).toEqual(['off-page']);
    expect(selectAllState(selected, [])).toBe('none');
  });
});
