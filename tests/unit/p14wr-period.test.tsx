// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  defaultTeamPeriod,
  isCurrentOrFuture,
  resolveTeamPeriod,
  shiftMonth,
} from '../../lib/team/period';
import { TeamView } from '../../components/team/TeamView';

describe('P14W-R period (S93-PO-17)', () => {
  it('defaults to the current calendar month in Cairo time', () => {
    // 2026-12-31T22:30Z is already 2027-01-01 in Cairo (UTC+2).
    expect(defaultTeamPeriod(new Date('2026-12-31T22:30:00Z'))).toEqual({
      start: '2027-01-01',
      end: '2027-01-31',
    });
    expect(defaultTeamPeriod(new Date('2026-12-08T10:00:00Z'))).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });
  });
  it('falls back on invalid or oversized periods and shifts months', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(resolveTeamPeriod('x', '2026-01-01', now).start).toBe('2026-12-01');
    expect(resolveTeamPeriod('2026-01-01', '2027-06-01', now).start).toBe(
      '2026-12-01',
    );
    expect(resolveTeamPeriod('2026-11-01', '2026-11-30', now).end).toBe(
      '2026-11-30',
    );
    expect(shiftMonth({ start: '2026-01-01', end: '2026-01-31' }, -1)).toEqual({
      start: '2025-12-01',
      end: '2025-12-31',
    });
    expect(isCurrentOrFuture(defaultTeamPeriod(now), now)).toBe(true);
  });
  it('renders four separate counts with the approved label and no combined total', () => {
    const html = renderToStaticMarkup(
      createElement(TeamView, {
        locale: 'en',
        period: { start: '2026-12-01', end: '2026-12-31' },
        periodNav: { prev: '/p', next: null, current: null },
        data: {
          workspaceName: 'W',
          workloadAvailable: true,
          members: [
            {
              id: 't1',
              name: 'Coach A',
              role: 'trainer',
              assignedClients: 1,
              completedPlans: 7,
              completedFollowUps: 0,
              latePlans: 0,
              lateFollowUps: 0,
            },
          ],
          periodWorkload: {
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            planScope: 'p',
            followupScope: 'f',
            rows: [
              {
                trainerUserId: 't1',
                completedPlans: 7,
                latePlans: 2,
                completedFollowups: 3,
                lateFollowups: 1,
              },
            ],
          },
        },
      }),
    );
    // 7 plans, 2 late plans, 3 check-ins, 1 late check-in stay four numbers.
    for (const [count, label] of [
      [7, 'Completed plans'],
      [2, 'Late plans'],
      [3, 'Completed check-ins'],
      [1, 'Late check-ins'],
    ] as const) {
      expect(html).toContain(label);
      expect(html).toContain(`>${count}<`);
    }
    expect(html).not.toContain('>13<');
    const ar = renderToStaticMarkup(
      createElement(TeamView, {
        locale: 'ar',
        period: { start: '2026-12-01', end: '2026-12-31' },
        periodNav: { prev: '/p', next: null, current: null },
        data: {
          workspaceName: 'W',
          workloadAvailable: true,
          members: [],
          periodWorkload: null,
        },
      }),
    );
    expect(ar).toContain('data-testid="team-period"');
    expect(ar).toContain('ديسمبر 2026');
    expect(ar).toContain('بتوقيت القاهرة');
    expect(ar).toContain('مش متاح');
  });
});
