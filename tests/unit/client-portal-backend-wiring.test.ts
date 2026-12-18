import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  projectClientPortalOverview,
  type SubscriptionSummary,
} from '../../lib/client-access/portal-projection';
import {
  projectClientNotices,
  renderableNotices,
} from '../../lib/client-access/notices-projection';
import { formsDirectory } from '../../lib/client-portal/forms';
import {
  contactHref,
  kitchenProjection,
  kitchenStatusFromPreparation,
  projectFormAssignments,
  projectPreparationStatus,
  projectSupportContact,
} from '../../lib/client-portal/projections';
import { notificationItems } from '../../lib/client-portal/notifications';
import {
  subscriptionView,
  termProgress,
} from '../../lib/client-portal/subscription';
import {
  todayActions,
  todaySubscription,
  unreadCount,
} from '../../lib/client-portal/today';
import { getMessages } from '../../lib/i18n';

const PLAN_ID = '11111111-1111-4111-8111-111111111111';
const NOTICE_ID = '22222222-2222-4222-8222-222222222222';
const sub = {
  status: 'active',
  effective_end_exclusive: '2027-01-31',
  overdue: false,
  startDate: '2026-12-01',
  packageName: 'Gold 3M',
  freezeUntil: null,
};

describe('CP-BG-09/12/04/05 overview projection', () => {
  it('ACTIVE projection carries name, milestones and subscription facts', () => {
    const out = projectClientPortalOverview({
      status: 'ok',
      displayName: ' Sara ',
      subscription: sub,
      plans: [],
      milestones: {
        tour_v1: { value: 'done', seenAt: '2026-12-02T10:00:00Z' },
        junk: {},
      },
    });
    expect(out.status).toBe('ok');
    if (out.status !== 'ok') return;
    expect(out.displayName).toBe('Sara');
    expect(out.milestones).toEqual({
      tour_v1: { value: 'done', seenAt: '2026-12-02T10:00:00Z' },
    });
    expect(out.subscription).toMatchObject({
      startDate: '2026-12-01',
      packageName: 'Gold 3M',
      freezeUntil: null,
    });
  });

  it('restricted projection stays exactly status + end + overdue (nameless)', () => {
    const out = projectClientPortalOverview({
      status: 'restricted',
      displayName: 'Sara',
      subscription: { ...sub, status: 'expired', overdue: false },
    });
    expect(out).toEqual({
      status: 'restricted',
      subscription: {
        status: 'expired',
        effectiveEndExclusive: '2027-01-31',
        overdue: false,
      },
    });
  });

  it('missing optional fields stay empty; malformed extras fail closed', () => {
    const base = {
      status: 'ok',
      subscription: {
        status: 'active',
        effective_end_exclusive: null,
        overdue: false,
      },
      plans: [],
    };
    const ok = projectClientPortalOverview(base);
    expect(ok).toMatchObject({
      status: 'ok',
      displayName: null,
      milestones: {},
    });
    expect(
      projectClientPortalOverview({
        ...base,
        subscription: { ...base.subscription, startDate: 'x' },
      }),
    ).toEqual({
      status: 'denied',
    });
  });
});

const row = (over: Record<string, unknown> = {}) => ({
  notice_id: NOTICE_ID,
  notice_kind: 'subscription_expiring_t3',
  created_at: '2026-12-10T10:00:00Z',
  read_at: null,
  expiry_date: '2026-12-13',
  dismissed_at: null,
  superseded_at: null,
  superseded_by: null,
  ...over,
});

describe('CP-BG-13 superseded notices + PDN-S39-F15-01 deadline notice', () => {
  const superseded = projectClientNotices({
    status: 'ok',
    notices: [
      row({ superseded_at: '2026-12-11T00:00:00Z', superseded_by: 'renewal' }),
    ],
  });
  const facts = todaySubscription(
    { status: 'active', effectiveEndExclusive: '2026-12-14', overdue: false },
    '2026-12-12',
  );

  it('parses the superseded fields', () => {
    expect(superseded.status === 'ok' && superseded.notices[0]).toMatchObject({
      supersededAt: '2026-12-11T00:00:00Z',
      supersededBy: 'renewal',
    });
  });

  it('a superseded notice is never current, unread, actionable or listed in the inbox', () => {
    if (superseded.status !== 'ok') throw new Error('unreachable');
    const list = superseded.notices;
    // facts alone would still call it true (2 days left): only the backend flag removes it.
    expect(todayActions(list, 3, facts)).toEqual([]);
    expect(unreadCount(list)).toBe(0);
    expect(
      notificationItems(
        list,
        getMessages('en'),
        'en',
        new Date('2026-12-12T08:00:00Z'),
      ),
    ).toEqual([]);
    expect(renderableNotices(list)).toEqual([]);
  });

  it('a notice still matching the end date stays current', () => {
    const current = projectClientNotices({ status: 'ok', notices: [row()] });
    if (current.status !== 'ok') throw new Error('unreachable');
    expect(todayActions(current.notices, 3, facts)).toHaveLength(1);
    expect(unreadCount(current.notices)).toBe(1);
  });

  it('an unknown superseded_by value fails closed', () => {
    expect(
      projectClientNotices({
        status: 'ok',
        notices: [
          row({ superseded_at: '2026-12-11T00:00:00Z', superseded_by: 'x' }),
        ],
      }),
    ).toEqual({
      status: 'denied',
    });
  });

  it('renders checkin_submission_deadline with EN/AR copy and the check-in link', () => {
    const parsed = projectClientNotices({
      status: 'ok',
      notices: [
        row({ notice_kind: 'checkin_submission_deadline', expiry_date: null }),
      ],
    });
    if (parsed.status !== 'ok') throw new Error('deadline kind rejected');
    for (const locale of ['en', 'ar'] as const) {
      const items = notificationItems(
        parsed.notices,
        getMessages(locale),
        locale,
        new Date('2026-12-12T08:00:00Z'),
      );
      expect(items).toHaveLength(1);
      expect(items[0]!.href).toBe('/my-forms');
      expect(items[0]!.title.length).toBeGreaterThan(10);
    }
    expect(getMessages('ar')['checkin.deadline.body']).toMatch(/[؀-ۿ]/u);
    expect(todayActions(parsed.notices)[0]).toMatchObject({
      kind: 'checkin_submission_deadline',
      href: '/my-forms',
    });
  });
});

const prep = (over: Record<string, unknown> = {}) => ({
  status: 'preparing',
  firstSubmittedAt: '2026-12-08T09:00:00Z',
  deadlineAt: '2026-12-14T21:59:59Z',
  workingDayIndex: 3,
  workingDays: [
    { date: '2026-12-09', isFriday: false },
    { date: '2026-12-10', isFriday: false },
    { date: '2026-12-11', isFriday: true },
    { date: '2026-12-12', isFriday: false },
    { date: '2026-12-13', isFriday: false },
    { date: '2026-12-14', isFriday: false },
  ],
  deliveredKinds: [],
  ...over,
});
const plan = (kind: 'workout' | 'nutrition') => ({
  planId: PLAN_ID,
  kind,
  revisionNumber: 1,
  publishedAt: '2026-12-12T00:00:00Z',
});

describe('CP-BG-01/02 plan preparation status', () => {
  it('maps the server day window onto the kitchen projection', () => {
    const p = projectPreparationStatus(prep());
    expect(kitchenProjection(p)).toEqual({
      startDate: '2026-12-09',
      dayFiveDate: '2026-12-14',
      deadlineAt: '2026-12-14T21:59:59Z',
    });
    expect(kitchenStatusFromPreparation(p, [])).toEqual({
      kind: 'cooking',
      projection: kitchenProjection(p),
    });
  });

  it('overdue → burnt scene only when nothing is openable; partial keeps its plan', () => {
    const late = projectPreparationStatus(prep({ status: 'overdue' }));
    expect(kitchenStatusFromPreparation(late, [])).toEqual({ kind: 'overdue' });
    expect(kitchenStatusFromPreparation(late, [plan('workout')])).toMatchObject(
      { kind: 'partial', ready: 'workout' },
    );
  });

  it('failed/unknown read falls back to the data-free story, never a guessed burnt scene', () => {
    expect(projectPreparationStatus({ status: 'burnt' })).toBeNull();
    expect(projectPreparationStatus(prep({ workingDayIndex: 9 }))).toBeNull();
    expect(kitchenStatusFromPreparation(null, [])).toEqual({ kind: 'cooking' });
  });
});

describe('CP-BG-03 support contact', () => {
  it('needs a usable Telegram handle or https URL', () => {
    expect(
      projectSupportContact({
        trainerDisplayName: 'Omar',
        telegramUsername: null,
        workspaceSupportUrl: null,
      }),
    ).toBeNull();
    expect(projectSupportContact({ status: 'invalid' })).toBeNull();
    expect(
      projectSupportContact({
        trainerDisplayName: 'Omar',
        telegramUsername: 'bad name',
        workspaceSupportUrl: 'http://x.test',
      }),
    ).toBeNull();
    const c = projectSupportContact({
      trainerDisplayName: 'Omar',
      telegramUsername: '@omar_coach',
      workspaceSupportUrl: null,
    });
    expect(contactHref(c)).toBe('https://t.me/omar_coach');
    expect(
      contactHref(
        projectSupportContact({
          trainerDisplayName: null,
          telegramUsername: null,
          workspaceSupportUrl: 'https://gym.test/help',
        }),
      ),
    ).toBe('https://gym.test/help');
    expect(contactHref(null)).toBeNull();
  });
});

const assignment = (id: string, over: Record<string, unknown> = {}) => ({
  assignmentId: id,
  title: { en: 'Weekly check-in', ar: 'متابعة أسبوعية' },
  kind: 'checkin',
  state: 'open',
  dueAt: '2026-12-20T10:00:00Z',
  submittedAt: null,
  ...over,
});
const A1 = '33333333-3333-4333-8333-333333333333';
const A2 = '44444444-4444-4444-8444-444444444444';
const A3 = '55555555-5555-4555-8555-555555555555';

describe('CP-BG-06 forms directory', () => {
  const list = projectFormAssignments([
    assignment(A2, {
      state: 'submitted',
      submittedAt: '2026-12-06T10:00:00Z',
      dueAt: '2026-12-06T09:00:00Z',
    }),
    assignment(A1),
    assignment(A3, { kind: 'intake', dueAt: null }),
  ]);
  const now = new Date('2026-12-12T09:00:00Z');

  it('lists open (soonest deadline first, no deadline last) then history', () => {
    const items = formsDirectory({
      intakeAssignmentId: null,
      notices: [],
      now,
      assignments: list,
    });
    expect(
      items.map((i) => (i.kind === 'assignment' ? i.assignmentId : i.kind)),
    ).toEqual([A1, A3, A2]);
    expect(items[0]).toMatchObject({ state: 'open', overdue: false });
  });

  it('flags an open form past its deadline', () => {
    const late = formsDirectory({
      intakeAssignmentId: null,
      notices: [],
      now: new Date('2026-12-21T09:00:00Z'),
      assignments: list,
    });
    expect(late[0]).toMatchObject({ assignmentId: A1, overdue: true });
  });

  it('rejects malformed rows; a failed read falls back to the legacy intake item', () => {
    expect(projectFormAssignments([{ assignmentId: 'nope' }])).toBeNull();
    expect(
      formsDirectory({
        intakeAssignmentId: A1,
        notices: [],
        now,
        assignments: null,
      }),
    ).toEqual([{ kind: 'intake', assignmentId: A1 }]);
  });

  it('renders titles per locale with open links and a history section', async () => {
    const { FormsDirectory } =
      await import('../../components/cp/forms/FormsDirectory');
    const items = formsDirectory({
      intakeAssignmentId: null,
      notices: [],
      now,
      assignments: list,
    });
    const html = renderToStaticMarkup(
      createElement(FormsDirectory, {
        locale: 'ar',
        messages: getMessages('ar'),
        items,
      }),
    );
    expect(html).toContain(`/forms/${A1}`);
    expect(html).not.toContain(`/forms/${A2}`);
    expect(html).toContain('متابعة أسبوعية');
  });
});

describe('CP-BG-12 subscription facts', () => {
  const summary: SubscriptionSummary = {
    status: 'active',
    effectiveEndExclusive: '2027-01-01',
    overdue: false,
    startDate: '2026-12-01',
    packageName: 'Gold 3M',
    freezeUntil: '2026-12-20',
  };
  it('exposes start date, package, freeze end and term progress', () => {
    const v = subscriptionView(summary, [], getMessages('en'), '2026-12-16');
    expect(v).toMatchObject({
      startDate: '2026-12-01',
      packageName: 'Gold 3M',
      freezeUntil: '2026-12-20',
      termProgress: 48,
    });
  });
  it('progress needs a start date and clamps to 0–100', () => {
    expect(
      termProgress(
        { startDate: null, effectiveEndExclusive: '2027-01-01' },
        '2026-12-16',
      ),
    ).toBeNull();
    expect(termProgress(summary, '2026-11-01')).toBe(0);
    expect(termProgress(summary, '2027-03-01')).toBe(100);
    expect(
      subscriptionView(
        { ...summary, startDate: undefined },
        [],
        getMessages('en'),
        '2026-12-16',
      ).termProgress,
    ).toBeNull();
  });
});

describe('CP-BG-04/05 markMilestoneSeen', () => {
  it('only sends the two allowed milestone shapes to client_mark_milestone_seen', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });
    vi.resetModules();
    vi.doMock('../../lib/supabase/server', () => ({
      createSessionClient: async () => ({ rpc }),
    }));
    const { markMilestoneSeen } =
      await import('../../lib/client-portal/milestones');
    expect(await markMilestoneSeen('tour_v1', 'done')).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('client_mark_milestone_seen', {
      p_kind: 'tour_v1',
      p_value: 'done',
    });
    expect(await markMilestoneSeen('tour_v1', 'today')).toEqual({ ok: false });
    expect(await markMilestoneSeen('other', 'done')).toEqual({ ok: false });
    expect(
      await markMilestoneSeen('plans_ready', `${PLAN_ID}:${PLAN_ID}`),
    ).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(2);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    expect(await markMilestoneSeen('tour_v1', 'done')).toEqual({ ok: false });
    vi.doUnmock('../../lib/supabase/server');
  });
});

describe('CP-BG-03/09 views', () => {
  it('burnt scene shows "contact coach" only with a usable contact', async () => {
    const { KitchenExperience } =
      await import('../../components/cp/kitchen/KitchenExperience');
    const render = (
      contact: Parameters<typeof KitchenExperience>[0]['contact'],
    ) =>
      renderToStaticMarkup(
        createElement(KitchenExperience, {
          locale: 'en',
          status: { kind: 'overdue' },
          now: '2026-12-15T09:00:00Z',
          contact,
        }),
      );
    expect(render(null)).not.toContain('Message your coach on Telegram');
    const withContact = render(
      projectSupportContact({
        trainerDisplayName: 'Omar',
        telegramUsername: 'omar_coach',
        workspaceSupportUrl: null,
      }),
    );
    expect(withContact).toContain('Message your coach on Telegram');
    expect(withContact).toContain('https://t.me/omar_coach');
  });

  it('Today greets by name only on the active projection', async () => {
    const { TodayView } = await import('../../components/cp/today/TodayView');
    const { todayBase } = await import('../../lib/client-portal/today');
    const base = todayBase(new Date('2026-12-15T07:00:00Z'), {
      status: 'active',
      effectiveEndExclusive: '2027-01-31',
      overdue: false,
    });
    const render = (
      displayName: string | null,
      access: 'granted' | 'restricted',
    ) =>
      renderToStaticMarkup(
        createElement(TodayView, {
          locale: 'en',
          messages: getMessages('en'),
          model: {
            ...base,
            access,
            displayName,
            workout: null,
            nutrition: null,
            progress: null,
            actions: [],
          },
        }),
      );
    expect(render('Sara', 'granted')).toContain('<bdi>Sara</bdi>');
    expect(render(null, 'granted')).not.toContain('<bdi>');
    expect(render('Sara', 'restricted')).not.toContain('Sara');
  });
});
