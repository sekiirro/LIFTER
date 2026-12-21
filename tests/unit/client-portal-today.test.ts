import { describe, expect, it } from 'vitest';
import {
  dayPart,
  journeyState,
  latestPlan,
  perDayMacros,
  progressHighlight,
  todayActions,
  todayBase,
  todaySubscription,
  todayWorkout,
  unreadCount,
} from '../../lib/client-portal/today';
import type { ClientNotice } from '../../lib/client-access/notices-projection';
import type { ComputedValues } from '../../lib/plans/nutrition/macros';
import type { ProgressMeasurement } from '../../lib/progress-coaching/types';

const plan = (
  kind: 'workout' | 'nutrition',
  id: string,
  at: string,
  rev = 1,
) => ({
  planId: id,
  kind,
  revisionNumber: rev,
  publishedAt: at,
});
const m = (kcal: string, protein: string, carbs: string, fat: string) => ({
  kcal,
  protein,
  carbs,
  fat,
});

describe('client portal Today model (D-TODAY-1)', () => {
  it('greets by the Cairo hour', () => {
    expect(dayPart(new Date('2026-12-13T05:00:00Z'))).toBe('morning'); // 07:00 Cairo
    expect(dayPart(new Date('2026-12-13T12:00:00Z'))).toBe('afternoon'); // 14:00
    expect(dayPart(new Date('2026-12-13T20:30:00Z'))).toBe('evening'); // 22:30
    expect(dayPart(new Date('2026-12-13T01:00:00Z'))).toBe('evening'); // 03:00
  });

  it('counts covered days left only for an active subscription', () => {
    const active = {
      status: 'active' as const,
      effectiveEndExclusive: '2026-12-20',
      overdue: false,
    };
    expect(todaySubscription(active, '2026-12-13')).toMatchObject({
      lastDay: '2026-12-19',
      daysLeft: 7,
      labelKey: 'client.portal.subscriptionStatus.active',
    });
    expect(
      todaySubscription(
        { ...active, effectiveEndExclusive: '2026-12-14' },
        '2026-12-13',
      ).daysLeft,
    ).toBe(1);
    expect(
      todaySubscription({ ...active, status: 'frozen' }, '2026-12-13').daysLeft,
    ).toBeNull();
    expect(
      todaySubscription(
        {
          status: 'awaiting_activation',
          effectiveEndExclusive: null,
          overdue: false,
        },
        '2026-12-13',
      ),
    ).toMatchObject({ lastDay: null, daysLeft: null });
  });

  it('restricts access unless active and not overdue', () => {
    const now = new Date('2026-12-13T08:00:00Z');
    expect(
      todayBase(now, {
        status: 'active',
        effectiveEndExclusive: '2027-01-01',
        overdue: false,
      }).access,
    ).toBe('granted');
    expect(
      todayBase(now, {
        status: 'active',
        effectiveEndExclusive: '2027-01-01',
        overdue: true,
      }).access,
    ).toBe('restricted');
    expect(
      todayBase(now, {
        status: 'expired',
        effectiveEndExclusive: '2026-12-01',
        overdue: false,
      }).today,
    ).toBe('2026-12-13');
  });

  it('hands off to the kitchen until both plans are delivered', () => {
    const w = plan('workout', 'w', '2026-12-08T10:00:00Z');
    const n = plan('nutrition', 'n', '2026-12-09T10:00:00Z');
    expect(journeyState('granted', [])).toEqual({ kind: 'cooking' });
    expect(journeyState('granted', [w])).toEqual({
      kind: 'partial',
      ready: 'workout',
    });
    expect(journeyState('granted', [n])).toEqual({
      kind: 'partial',
      ready: 'nutrition',
    });
    expect(journeyState('granted', [w, n])).toEqual({ kind: 'plan' });
    expect(journeyState('restricted', [])).toEqual({ kind: 'plan' });
    expect(
      journeyState('restricted', [], {
        status: 'awaiting_activation',
        overdue: false,
      }),
    ).toEqual({ kind: 'cooking' });
    expect(
      journeyState('restricted', [], {
        status: 'awaiting_activation',
        overdue: true,
      }),
    ).toEqual({ kind: 'plan' });
    expect(
      journeyState('restricted', [], {
        status: 'frozen',
        overdue: false,
      }),
    ).toEqual({ kind: 'plan' });
  });

  it('picks the newest plan of a kind and counts training days', () => {
    const older = plan('workout', 'a', '2026-11-01T10:00:00Z');
    const newer = plan('workout', 'b', '2026-12-01T10:00:00Z', 3);
    expect(latestPlan([older, newer], 'workout')?.planId).toBe('b');
    expect(latestPlan([older], 'nutrition')).toBeNull();
    const days = [
      { kind: 'session' as const, items: [] },
      { kind: 'rest' as const, items: [] },
      { kind: 'session' as const, items: [] },
    ];
    expect(todayWorkout(newer, days)).toMatchObject({
      revision: 3,
      sessions: 2,
      rest: 1,
    });
    expect(todayWorkout(newer, null)).toMatchObject({
      sessions: null,
      rest: null,
    });
  });

  it('shows the single day or the average day, never a guessed value', () => {
    const base = {
      schemaVersion: 1,
      algorithmVersion: 1,
      items: {},
      meals: {},
    } as const;
    const single = {
      ...base,
      days: { d: m('1850', '140', '180', '62') },
      totals: m('1850', '140', '180', '62'),
    } as ComputedValues;
    expect(perDayMacros(single)).toEqual({
      perDay: { kcal: 1850, protein: 140, carbs: 180, fat: 62 },
      dayCount: 1,
    });
    const week = {
      ...base,
      days: {
        a: m('2000', '150', '200', '60'),
        b: m('2200', '170', '230', '70'),
      },
      totals: m('4200', '320', '430', '130'),
    } as ComputedValues;
    expect(perDayMacros(week)).toEqual({
      perDay: { kcal: 2100, protein: 160, carbs: 215, fat: 65 },
      dayCount: 2,
    });
    expect(
      perDayMacros({
        ...single,
        totals: m('x', '1', '1', '1'),
      } as ComputedValues).perDay,
    ).toBeNull();
    expect(perDayMacros(null)).toEqual({ perDay: null, dayCount: 0 });
  });

  it('highlights the most recently recorded measurement with its history', () => {
    const row = (
      type: string,
      value: number,
      on: string,
    ): ProgressMeasurement => ({
      id: `${type}${on}`,
      measurementType: type,
      value,
      unitEn: 'kg',
      unitAr: 'كجم',
      recordedOn: on,
      sourceKind: 'manual',
      updatedAt: on,
      label: null,
    });
    expect(progressHighlight([])).toBeNull();
    const result = progressHighlight([
      row('weight', 90, '2026-11-01'),
      row('waist', 80, '2026-11-20'),
      row('weight', 88.6, '2026-12-06'),
      row('weight', 89.1, '2026-11-15'),
    ]);
    expect(result).toMatchObject({
      measurementType: 'weight',
      latest: 88.6,
      delta: -1.4,
      series: [90, 89.1, 88.6],
    });
    expect(progressHighlight([row('waist', 80, '2026-11-20')])).toMatchObject({
      delta: null,
      series: [80],
    });
  });

  it('lists unread notices with approved copy, newest first, max three', () => {
    const notice = (
      kind: ClientNotice['kind'],
      createdAt: string,
      read = false,
      dismissed = false,
    ): ClientNotice => ({
      noticeId: `${kind}${createdAt}`,
      kind,
      createdAt,
      readAt: read ? createdAt : null,
      expiryDate: null,
      dismissedAt: dismissed ? createdAt : null,
    });
    const list = [
      notice('workout_delivered', '2026-12-01T10:00:00Z'),
      notice('checkin_reminder_day_of', '2026-12-13T08:00:00Z'),
      notice('subscription_expiring_t1', '2026-12-12T08:00:00Z'),
      notice('food_replacement_resolved', '2026-12-10T08:00:00Z'),
      notice('nutrition_delivered', '2026-12-11T08:00:00Z', true),
      notice('subscription_expired', '2026-12-11T09:00:00Z', false, true),
    ];
    const actions = todayActions(list);
    expect(actions.map((a) => a.kind)).toEqual([
      'checkin_reminder_day_of',
      'subscription_expiring_t1',
      'food_replacement_resolved',
    ]);
    expect(actions.map((a) => a.href)).toEqual([
      '/my-forms',
      '/subscription',
      '/plans/nutrition',
    ]);
    expect(unreadCount(list)).toBe(4);
  });

  it('keeps subscription notices off Today once the current facts contradict them', () => {
    const notice = (kind: ClientNotice['kind']): ClientNotice => ({
      noticeId: kind,
      kind,
      createdAt: '2026-12-07T08:00:00Z',
      readAt: null,
      expiryDate: null,
      dismissedAt: null,
    });
    const list = [
      notice('subscription_expiring_t3'),
      notice('subscription_expired'),
      notice('workout_delivered'),
    ];
    const kinds = (facts: Parameters<typeof todayActions>[2]) =>
      todayActions(list, 3, facts).map((a) => a.kind);
    // Renewed / adjusted: 62 days left → neither expiry notice asks for action.
    expect(
      kinds({
        labelKey: null,
        status: 'active',
        lastDay: '2027-02-13',
        daysLeft: 62,
      }),
    ).toEqual(['workout_delivered']);
    // Genuinely ending soon → the expiring notice stays; "expired" is still contradicted.
    expect(
      kinds({
        labelKey: null,
        status: 'active',
        lastDay: '2026-12-16',
        daysLeft: 3,
      }),
    ).toEqual(['subscription_expiring_t3', 'workout_delivered']);
    // Ended → only the expired notice remains true.
    expect(
      kinds({
        labelKey: null,
        status: 'expired',
        lastDay: '2026-12-05',
        daysLeft: null,
      }),
    ).toEqual(['subscription_expired', 'workout_delivered']);
    // No facts (legacy callers) → unchanged behaviour.
    expect(kinds(undefined)).toHaveLength(3);
  });
});
