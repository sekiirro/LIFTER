import { describe, expect, it } from 'vitest';
import {
  TEAM_PAGE_SIZE,
  attentionKnown,
  attentionPartial,
  hasKnownLate,
  matchesFilter,
  matchesQuery,
  normalizeRole,
  pageCount,
  parseTeamPageParam,
  scaleCounts,
  sortMembers,
  type TeamMember,
} from '../../lib/team/model';

const member = (over: Partial<TeamMember>): TeamMember => ({
  id: 'x',
  name: 'Name',
  role: 'trainer',
  assignedClients: 0,
  completedPlans: 0,
  completedFollowUps: 0,
  latePlans: 0,
  lateFollowUps: 0,
  ...over,
});

describe('team model', () => {
  it('normalizes unknown roles to other', () => {
    expect(normalizeRole('trainer')).toBe('trainer');
    expect(normalizeRole('sales')).toBe('sales');
    expect(normalizeRole('workspace_owner')).toBe('workspace_owner');
    expect(normalizeRole('reviewer')).toBe('other');
  });

  it('sorts late first, unknown late last, then name, unnamed after named', () => {
    const rows = [
      member({ id: 'a', name: 'Zed', latePlans: 0, lateFollowUps: 0 }),
      member({ id: 'b', name: 'Amy', latePlans: null, lateFollowUps: null }),
      member({ id: 'c', name: 'Bob', latePlans: 3, lateFollowUps: 0 }),
      member({ id: 'd', name: null, latePlans: 0, lateFollowUps: 0 }),
      member({ id: 'e', name: 'Ann', latePlans: 0, lateFollowUps: 0 }),
    ];
    expect(sortMembers(rows, 'en').map((r) => r.id)).toEqual([
      'c',
      'e',
      'a',
      'd',
      'b',
    ]);
  });

  it('filters by role and by known late work, never treating unknown as late', () => {
    const coach = member({ latePlans: 1, lateFollowUps: 1 });
    const unknown = member({ id: 'u', latePlans: null, lateFollowUps: null });
    const sales = member({
      id: 's',
      role: 'sales',
      latePlans: null,
      lateFollowUps: null,
    });
    expect(matchesFilter(coach, 'attention')).toBe(true);
    expect(matchesFilter(unknown, 'attention')).toBe(false);
    expect(matchesFilter(sales, 'sales')).toBe(true);
    expect(matchesFilter(sales, 'coaches')).toBe(false);
    expect(matchesFilter(sales, 'all')).toBe(true);
    expect(attentionKnown([unknown, sales])).toBe(false);
    expect(attentionKnown([unknown, coach])).toBe(true);
  });

  it('searches names case-insensitively with NFC folding and tolerates a missing name', () => {
    expect(matchesQuery(member({ name: 'Karim Mahmoud' }), ' karim ')).toBe(
      true,
    );
    expect(matchesQuery(member({ name: 'Karim' }), 'omar')).toBe(false);
    expect(matchesQuery(member({ name: 'José' }), 'JOSÉ')).toBe(true);
    expect(matchesQuery(member({ name: null }), '')).toBe(true);
    expect(matchesQuery(member({ name: null }), 'a')).toBe(false);
  });

  it('pages in tens and scales counts on one zero-based scale', () => {
    expect(TEAM_PAGE_SIZE).toBe(8);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(8)).toBe(1);
    expect(pageCount(9)).toBe(2);
    expect(scaleCounts([4, 2, null, 0])).toEqual([100, 50, 0, 0]);
    expect(scaleCounts([0, 0])).toEqual([0, 0]);
  });

  it('preserves readable latePlans when follow-ups are unavailable (SOL-03 / AR-P14W-2)', () => {
    const planOnlyLate = member({
      id: 'p1',
      name: 'Nour',
      latePlans: 3,
      lateFollowUps: null,
    });
    const planOnlyZero = member({
      id: 'p2',
      name: 'Omar',
      latePlans: 0,
      lateFollowUps: null,
    });
    const unknown = member({
      id: 'u1',
      name: 'Ali',
      latePlans: null,
      lateFollowUps: null,
    });
    expect(hasKnownLate(planOnlyLate)).toBe(true);
    expect(hasKnownLate(planOnlyZero)).toBe(false);
    expect(hasKnownLate(unknown)).toBeNull();
    expect(matchesFilter(planOnlyLate, 'attention')).toBe(true);
    expect(matchesFilter(planOnlyZero, 'attention')).toBe(false);
    expect(attentionKnown([planOnlyZero, unknown])).toBe(true);
    expect(
      attentionPartial([planOnlyZero, unknown], {
        plans: 'available',
        followUps: 'denied',
      }),
    ).toBe(true);
    expect(
      sortMembers([unknown, planOnlyZero, planOnlyLate], 'en').map((r) => r.id),
    ).toEqual(['p1', 'p2', 'u1']);
  });

  it('parses and clamps 1-based ?page= query parameter (SOL-09)', () => {
    expect(parseTeamPageParam(undefined, 5)).toBe(0);
    expect(parseTeamPageParam('abc', 5)).toBe(0);
    expect(parseTeamPageParam('0', 5)).toBe(0);
    expect(parseTeamPageParam('1', 5)).toBe(0);
    expect(parseTeamPageParam('3', 5)).toBe(2);
    expect(parseTeamPageParam('99', 5)).toBe(4);
    expect(parseTeamPageParam(['2', '4'], 5)).toBe(1);
  });
});
