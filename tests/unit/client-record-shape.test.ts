import { describe, expect, it } from 'vitest';
import {
  buildSeries,
  canMarkReviewed,
  checkinReview,
  defaultCheckin,
  displayName,
  filterRange,
  lifecycleStatusKey,
  measurementsOnCheckinDay,
  monthlyCounts,
  normalizeLifecycle,
  recordHref,
  remainingParts,
  resolveRecordTab,
  seriesSummary,
  tierStatusKey,
} from '../../lib/client-record/shape';
import { getMessages } from '../../lib/i18n';

const m = (id: string, type: string, on: string, value: number) => ({
  id,
  measurementType: type,
  value,
  unitEn: 'kg',
  unitAr: 'كجم',
  recordedOn: on,
  sourceKind: 'manual' as const,
  updatedAt: `${on}T00:00:00Z`,
  label: null,
});

describe('client record tabs and links', () => {
  it('resolves tabs, keeps the legacy forms deep link on Check-ins', () => {
    expect(resolveRecordTab(undefined)).toBe('overview');
    expect(resolveRecordTab('forms')).toBe('checkins');
    expect(resolveRecordTab('checkins')).toBe('checkins');
    expect(resolveRecordTab(['nutrition', 'x'])).toBe('nutrition');
    expect(resolveRecordTab('nope')).toBe('overview');
    expect(recordHref('abc')).toBe('/clients/abc');
    expect(recordHref('abc', 'checkins')).toBe('/clients/abc?tab=checkins');
    expect(
      recordHref('abc', 'progress', {
        workspaceId: 'ws-1',
        sort: 'urgency',
        dir: 'desc',
      }),
    ).toBe('/clients/abc?tab=progress&workspace=ws-1&sort=urgency&dir=desc');
    expect(recordHref('abc', 'overview', { workspaceId: 'ws-1' })).toBe(
      '/clients/abc?workspace=ws-1',
    );
  });
});

describe('client record status and tier mapping', () => {
  it('maps lifecycle and tier to design-system status keys', () => {
    expect(lifecycleStatusKey(normalizeLifecycle('active'))).toBe('active');
    expect(lifecycleStatusKey(normalizeLifecycle('pending_approval'))).toBe(
      'pending',
    );
    expect(lifecycleStatusKey(normalizeLifecycle('frozen'))).toBe('frozen');
    expect(lifecycleStatusKey(normalizeLifecycle('weird'))).toBeNull();
    expect(tierStatusKey(3)).toBe('packageHighest');
    expect(tierStatusKey(2)).toBe('packageMiddle');
    expect(tierStatusKey(1)).toBe('packageLowest');
    expect(tierStatusKey(null)).toBeNull();
  });
  it('shapes names and remaining time', () => {
    expect(
      displayName({
        firstName: ' Sara ',
        lastName: 'Adel',
        platformUsername: 'sa',
      }),
    ).toBe('Sara Adel');
    expect(
      displayName({ firstName: null, lastName: null, platformUsername: 'sa' }),
    ).toBe('sa');
    expect(
      remainingParts({
        lifecycle: 'active',
        remainingSeconds: 5 * 86_400 + 10,
        elapsedSeconds: null,
      }),
    ).toEqual({ kind: 'days', n: 5 });
    expect(
      remainingParts({
        lifecycle: 'expiring',
        remainingSeconds: 7_200,
        elapsedSeconds: null,
      }),
    ).toEqual({ kind: 'hours', n: 2 });
    expect(
      remainingParts({
        lifecycle: 'expired',
        remainingSeconds: null,
        elapsedSeconds: 3 * 86_400,
      }),
    ).toEqual({ kind: 'ago', n: 3 });
    expect(
      remainingParts({
        lifecycle: 'frozen',
        remainingSeconds: null,
        elapsedSeconds: null,
      }).kind,
    ).toBe('none');
  });
});

describe('progress series', () => {
  const rows = [
    m('2', 'weight', '2026-11-10', 80),
    m('1', 'weight', '2026-10-01', 84),
    m('3', 'waist', '2026-11-12', 90),
  ];
  it('groups by metric, sorts ascending and summarises', () => {
    const series = buildSeries(rows);
    expect(series.map((s) => s.type)).toEqual(['weight', 'waist']);
    expect(series[0]!.points.map((p) => p.on)).toEqual([
      '2026-10-01',
      '2026-11-10',
    ]);
    expect(seriesSummary(series[0]!.points)).toEqual({
      latest: 80,
      change: -4,
      entries: 2,
    });
    expect(seriesSummary([])).toBeNull();
  });
  it('filters by range and counts per month', () => {
    const now = new Date('2026-11-15T00:00:00Z');
    const pts = buildSeries(rows)[0]!.points;
    expect(filterRange(pts, '30', now)).toHaveLength(1);
    expect(filterRange(pts, 'all', now)).toHaveLength(2);
    const counts = monthlyCounts(rows, now, 3);
    expect(counts.map((c) => c.key)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(counts.map((c) => c.value)).toEqual([0, 1, 2]);
  });
});

describe('check-in review state (CT-URG-7)', () => {
  const base = {
    assignmentId: 'a',
    scheduledAt: '2026-11-01T10:00:00Z',
    followupDueAt: null,
    formStatus: 'Submitted',
  };
  it('keeps the stored Followed Up value and exposes Reviewed copy', () => {
    expect(
      checkinReview({ submittedAt: 'x', followupStatus: 'Followed Up' }),
    ).toBe('reviewed');
    expect(
      checkinReview({ submittedAt: null, followupStatus: 'Pending' }),
    ).toBe('none');
    expect(canMarkReviewed({ submittedAt: 'x', followupStatus: 'Late' })).toBe(
      true,
    );
    expect(
      canMarkReviewed({ submittedAt: 'x', followupStatus: 'Followed Up' }),
    ).toBe(false);
    for (const locale of ['en', 'ar'] as const) {
      const msg = getMessages(locale);
      expect(msg['workforce.checkin.followStatus.followedUp']).toBe(
        locale === 'en' ? 'Reviewed' : 'اتراجع',
      );
      expect(msg['workforce.checkin.followUp.action']).toBe(
        locale === 'en' ? 'Mark as reviewed' : 'علّم إنه اتراجع',
      );
      expect(msg['workforce.checkin.column.followedUpAt']).toBe(
        locale === 'en' ? 'Reviewed at' : 'وقت المراجعة',
      );
    }
  });
  it('selects the newest awaiting-review check-in by default', () => {
    const rows = [
      {
        ...base,
        assignmentId: 'old',
        submittedAt: 's',
        followupStatus: 'Pending',
        scheduledAt: '2026-10-01T00:00:00Z',
      },
      {
        ...base,
        assignmentId: 'new',
        submittedAt: 's',
        followupStatus: 'Followed Up',
        scheduledAt: '2026-11-08T00:00:00Z',
      },
    ];
    expect(defaultCheckin(rows)?.assignmentId).toBe('old');
    expect(defaultCheckin([])).toBeNull();
  });
  it('matches measurements to the Cairo day of submission', () => {
    const ms = [
      m('1', 'weight', '2026-11-02', 80),
      m('2', 'weight', '2026-11-03', 79),
    ];
    expect(
      measurementsOnCheckinDay('2026-11-02T22:30:00Z', ms).map((x) => x.id),
    ).toEqual(['2']);
    expect(measurementsOnCheckinDay(null, ms)).toEqual([]);
  });
});

describe('expiryPhrase', () => {
  const words = {
    expiresIn: 'Expires in {d}',
    expiredAgo: 'Expired {d} ago',
    expiresToday: 'Expires today',
    expiredToday: 'Expired today',
  };
  const day = 86_400;
  it('says "Expired 3 days ago", never "Expires in", for expired clients', async () => {
    const { expiryPhrase } = await import('../../lib/client-record/shape');
    const out = expiryPhrase(
      {
        lifecycle: 'expired',
        remainingSeconds: null,
        elapsedSeconds: 3 * day,
      },
      'en',
      words,
    );
    expect(out?.text).toBe('Expired 3 days ago');
    expect(out?.tone).toBe('danger');
  });
  it('says "Expires in N days" for active clients and nothing for others', async () => {
    const { expiryPhrase } = await import('../../lib/client-record/shape');
    expect(
      expiryPhrase(
        {
          lifecycle: 'active',
          remainingSeconds: 29 * day,
          elapsedSeconds: day,
        },
        'en',
        words,
      )?.text,
    ).toBe('Expires in 29 days');
    expect(
      expiryPhrase(
        { lifecycle: 'other', remainingSeconds: null, elapsedSeconds: null },
        'en',
        words,
      ),
    ).toBeNull();
  });
});
