import { describe, expect, it } from 'vitest';
import { accessEnd } from '../../lib/client-record/shape';
import { expiryCard } from '../../lib/client-directory/expiry-card';
import type { ClientDirectoryRow } from '../../lib/client-directory/directory-v2';
import {
  DEFAULT_SORT,
  EXPIRY_SERIES,
  displayName,
  durationParts,
  durationUnits,
  expiryState,
  nextSort,
  packageTone,
  parseSortParams,
  statusKey,
  urgencyDetail,
} from '../../lib/client-directory/table-model';
import {
  clientsTableCopy,
  countUnit,
  fill,
  formatSpan,
} from '../../lib/client-directory/table-copy';

function row(overrides: Partial<ClientDirectoryRow> = {}): ClientDirectoryRow {
  return {
    clientId: '11111111-1111-4111-8111-111111111111',
    platformUsername: 'hana_f',
    telegramUsername: 'hana_tg',
    firstName: 'Hana',
    lastName: 'Fathy',
    lifecycleState: 'active',
    effectiveExpiry: '2027-01-20T22:00:00.000Z',
    remainingSeconds: 10 * 86_400,
    elapsedSeconds: null,
    resumptionDate: null,
    packageVersionId: null,
    packageName: 'Elite',
    packageTierRank: 3,
    purchasedDuration: 90,
    responsibleTrainerName: 'Coach A',
    isAssignedToMe: false,
    hasResponsibleTrainer: true,
    initialWorkoutDeliveredAt: null,
    initialNutritionDeliveredAt: null,
    joinedAt: '2026-11-01T10:00:00.000Z',
    urgency: 'LOW',
    pendingActivation: false,
    urgencyKind: null,
    urgencyDueAt: null,
    urgencyRemainingSeconds: null,
    urgencySourceAssignmentId: null,
    urgencySourceSubmissionId: null,
    ...overrides,
  };
}

describe('sort params', () => {
  it('defaults to most urgent first and ignores invalid input', () => {
    expect(parseSortParams({})).toEqual(DEFAULT_SORT);
    expect(parseSortParams({ sort: 'name', dir: 'desc' })).toEqual(
      DEFAULT_SORT,
    );
    expect(parseSortParams({ sort: ['status'] })).toEqual(DEFAULT_SORT);
  });

  it('parses a valid pair and treats unknown direction as ascending', () => {
    expect(parseSortParams({ sort: 'package', dir: 'desc' })).toEqual({
      field: 'package',
      direction: 'desc',
    });
    expect(parseSortParams({ sort: 'expiry', dir: 'sideways' })).toEqual({
      field: 'expiry',
      direction: 'asc',
    });
  });

  it('starts a new column ascending and reverses the active one', () => {
    expect(nextSort({ field: 'urgency', direction: 'asc' }, 'status')).toEqual({
      field: 'status',
      direction: 'asc',
    });
    expect(nextSort({ field: 'status', direction: 'asc' }, 'status')).toEqual({
      field: 'status',
      direction: 'desc',
    });
    expect(nextSort({ field: 'status', direction: 'desc' }, 'status')).toEqual({
      field: 'status',
      direction: 'asc',
    });
  });
});

describe('status, package and expiry state', () => {
  it('keeps lifecycle distinctions', () => {
    expect(statusKey('pending_approval')).toBe('pending');
    expect(statusKey('active')).toBe('active');
    expect(statusKey('expiring')).toBe('expiring');
    expect(statusKey('expired')).toBe('expired');
    expect(statusKey('frozen')).toBe('frozen');
    expect(statusKey('awaiting_activation')).toBe('awaitingActivation');
    expect(statusKey('refunded')).toBe('refunded');
    expect(statusKey('something_else')).toBe('other');
  });

  it('colours tiers highest green, middle blue, lowest purple', () => {
    expect(packageTone(3)).toBe('green');
    expect(packageTone(2)).toBe('blue');
    expect(packageTone(1)).toBe('purple');
    expect(packageTone(null)).toBe('gray');
  });

  it('shows whole 30-day multiples as months and the rest as days', () => {
    expect(durationParts(90)).toEqual({ value: 3, unit: 'month' });
    expect(durationParts(30)).toEqual({ value: 1, unit: 'month' });
    expect(durationParts(45)).toEqual({ value: 45, unit: 'day' });
    expect(durationParts(null)).toBeNull();
    expect(durationParts(0)).toBeNull();
  });

  it('maps the five tooltip lifecycles and has a stable series for each', () => {
    expect(expiryState(row({ lifecycleState: 'active' }))).toBe('active');
    expect(expiryState(row({ lifecycleState: 'expiring' }))).toBe(
      'expiringSoon',
    );
    expect(expiryState(row({ lifecycleState: 'expired' }))).toBe('expired');
    expect(expiryState(row({ lifecycleState: 'frozen' }))).toBe('frozen');
    expect(expiryState(row({ lifecycleState: 'awaiting_activation' }))).toBe(
      'awaiting',
    );
    expect(expiryState(row({ lifecycleState: 'pending_approval' }))).toBe(
      'none',
    );
    const active = EXPIRY_SERIES.active;
    expect(active[active.length - 1]).toBeGreaterThan(active[0]!);
    const expiring = EXPIRY_SERIES.expiringSoon;
    expect(expiring[expiring.length - 1]).toBeLessThan(expiring[0]!);
    expect(EXPIRY_SERIES.expired.at(-1)).toBe(EXPIRY_SERIES.expired.at(-2));
    expect(new Set(EXPIRY_SERIES.awaiting).size).toBe(1);
  });
});

describe('urgency detail (CT-URG-4)', () => {
  it('uses remaining days, hours below one day, negative when overdue', () => {
    const plan = (seconds: number) =>
      urgencyDetail(
        row({ urgencyKind: 'plan', urgencyRemainingSeconds: seconds }),
      );
    expect(plan(3 * 86_400 + 5)).toEqual({
      kind: 'plan',
      value: 3,
      unit: 'day',
      overdue: false,
    });
    expect(plan(5 * 3_600)).toEqual({
      kind: 'plan',
      value: 5,
      unit: 'hour',
      overdue: false,
    });
    expect(plan(-2 * 86_400 - 100)).toEqual({
      kind: 'plan',
      value: -2,
      unit: 'day',
      overdue: true,
    });
    expect(plan(-3 * 3_600)).toEqual({
      kind: 'plan',
      value: -3,
      unit: 'hour',
      overdue: true,
    });
  });

  it('is a dash when nothing is due or activation is pending', () => {
    expect(urgencyDetail(row())).toEqual({ kind: null });
    expect(
      urgencyDetail(
        row({
          pendingActivation: true,
          urgencyKind: 'plan',
          urgencyRemainingSeconds: 10,
        }),
      ),
    ).toEqual({ kind: null });
  });

  it('keeps the review kind for the CHECK-INS | n layout', () => {
    expect(
      urgencyDetail(
        row({ urgencyKind: 'review', urgencyRemainingSeconds: 86_400 }),
      ),
    ).toMatchObject({ kind: 'review', value: 1, unit: 'day' });
  });
});

describe('names and copy helpers', () => {
  it('uses first + last, falling back to the platform username', () => {
    expect(displayName(row())).toBe('Hana Fathy');
    expect(displayName(row({ firstName: null, lastName: null }))).toBe(
      'hana_f',
    );
    expect(displayName(row({ lastName: '  ' }))).toBe('Hana');
  });

  it('splits seconds into days, hours and minutes', () => {
    expect(durationUnits(2 * 86_400 + 5 * 3_600 + 125)).toEqual({
      days: 2,
      hours: 5,
      minutes: 2,
    });
    expect(durationUnits(-5)).toEqual({ days: 0, hours: 0, minutes: 0 });
  });

  it('formats spans with Western digits and Egyptian Arabic units', () => {
    const en = clientsTableCopy('en');
    const ar = clientsTableCopy('ar');
    expect(formatSpan({ days: 2, hours: 5, minutes: 9 }, en, 'en')).toBe(
      '2 days 5 hours',
    );
    expect(formatSpan({ days: 0, hours: 1, minutes: 30 }, en, 'en')).toBe(
      '1 hour 30 minutes',
    );
    expect(formatSpan({ days: 0, hours: 0, minutes: 0 }, en, 'en')).toBe(
      '1 minute',
    );
    expect(countUnit(1, ar.units.day, 'ar')).toBe('يوم');
    expect(countUnit(2, ar.units.day, 'ar')).toBe('يومين');
    expect(countUnit(5, ar.units.day, 'ar')).toBe('5 أيام');
    expect(countUnit(12, ar.units.day, 'ar')).toBe('12 يوم');
    expect(formatSpan({ days: 2, hours: 5, minutes: 0 }, ar, 'ar')).toBe(
      'يومين و5 ساعات',
    );
  });

  it('fills placeholders and leaves unknown ones intact', () => {
    expect(fill('in {a} on {b}', { a: 3 })).toBe('in 3 on {b}');
  });

  it('keeps every tooltip card placeholder from the PO register', () => {
    const en = clientsTableCopy('en').tooltip;
    expect(en.active.body).toContain('{remaining_days}');
    expect(en.active.body).toContain('{expiry_date}');
    expect(en.expiringSoon.body).toContain('{remaining_time}');
    expect(en.expired.body).toContain('{elapsed_time}');
    expect(en.frozen.body).toContain('{resumption_date}');
    expect(en.awaiting.title).toBe('Awaiting Activation');
    const ar = clientsTableCopy('ar').tooltip;
    expect(ar.active.title).toBe('اشتراك نشط');
    expect(ar.expiringSoon.title).toBe('الاشتراك قرب ينتهي');
    expect(ar.awaiting.body).toContain('نظام التغذية والتمرين');
  });
});

describe('the card behind a client’s expiry', () => {
  // Access is over at midnight in Cairo, when 1 January begins.
  const over = '2026-12-31T22:00:00.000Z';
  const say = (
    lifecycleState: string,
    now: string,
    locale: 'en' | 'ar' = 'en',
  ) => {
    const r = row({ lifecycleState, effectiveExpiry: over });
    return expiryCard(
      r,
      expiryState(r),
      clientsTableCopy(locale),
      locale,
      (value) =>
        value
          ? new Date(value).toLocaleDateString('en-CA', {
              timeZone: 'Africa/Cairo',
            })
          : '—',
      now,
    ).body;
  };
  it('gives the last day and the days left that the client’s file gives', () => {
    const now = '2026-12-20T10:00:00Z';
    expect(accessEnd(over, now)!.left).toBe(12);
    expect(say('active', now)).toBe(
      "The client's subscription has 12 days left. The last day is 2026-12-31.",
    );
    expect(say('expiring', '2026-12-30T21:00:00Z')).toContain(
      'has 2 days left. The last day is 2026-12-31.',
    );
    expect(say('expiring', '2026-12-29T10:00:00Z', 'ar')).toContain(
      'فاضل 3 أيام في اشتراك العميل، وآخر يوم 2026-12-31.',
    );
  });
  it('says today on the last day and on the day after, then counts the days', () => {
    expect(say('expiring', '2026-12-31T08:00:00Z')).toContain(
      'Today, 2026-12-31, is the last day',
    );
    expect(say('expired', '2027-01-01T08:00:00Z')).toBe(
      "The client's subscription expired today. The last day was 2026-12-31.",
    );
    expect(say('expired', '2027-01-08T08:00:00Z')).toBe(
      "The client's subscription expired 7 days ago. The last day was 2026-12-31.",
    );
  });
});
