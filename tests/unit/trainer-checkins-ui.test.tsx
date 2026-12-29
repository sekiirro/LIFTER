// @vitest-environment happy-dom
import { existsSync } from 'node:fs';
import { act } from 'react';
import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MotionConfig } from 'motion/react';
import { describe, expect, it, vi } from 'vitest';
import { getMessages } from '../../lib/i18n';
import {
  TrainerCheckinsView,
  formatCairoDateTime,
  type TrainerCheckinsViewProps,
} from '../../components/workforce/TrainerCheckinsView';
import { ToastProvider } from '../../components/ui/Toast';
import type { TrainerCheckinRow } from '../../lib/workforce/types';
import TrainerCheckinsPage from '../../app/(app)/(gated)/workforce/check-ins/page';
import TrainerCheckinsLoading from '../../app/(app)/(gated)/workforce/check-ins/loading';
import {
  confirmTrainerFollowupAction,
  loadMoreTrainerCheckinsAction,
} from '../../app/(app)/workforce/check-ins/actions';

const TestToastProvider = ToastProvider as unknown as (props: {
  dismissLabel: string;
  children?: unknown;
}) => ReactElement;

function renderView(props: TrainerCheckinsViewProps) {
  const messages = getMessages(props.locale);
  return renderToStaticMarkup(
    createElement(
      ToastProvider as unknown as (p: {
        dismissLabel: string;
        children?: unknown;
      }) => ReactElement,
      { dismissLabel: messages['toast.dismiss'] ?? 'Dismiss' },
      createElement(TrainerCheckinsView, props),
    ),
  );
}

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  readTrainerCheckins: vi.fn(),
  confirmTrainerCheckinFollowup: vi.fn(),
  confirmTrainerFollowupAction: vi.fn(),
  confirmCheckinFollowups: vi.fn(),
  rejectCheckinFollowup: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/workforce/checkins', () => ({
  readTrainerCheckins: mocks.readTrainerCheckins,
  confirmTrainerCheckinFollowup: mocks.confirmTrainerCheckinFollowup,
  confirmCheckinFollowups: mocks.confirmCheckinFollowups,
  rejectCheckinFollowup: mocks.rejectCheckinFollowup,
  markAwaitingConfirmation: async (_: string, rows: unknown[]) => rows,
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));

const sampleCheckins: TrainerCheckinRow[] = [
  {
    client_id: 'client-1',
    assignment_id: 'assignment-1',
    client_name: 'Ahmed Youssef',
    phone_e164: '+201001234567',
    username_normalized: 'ahmed.y',
    telegram_username: 'ahmed_telegram',
    responsible_trainer_id: 'trainer-1',
    scheduled_at: '2026-11-20T08:00:00Z',
    submitted_at: '2026-11-20T09:30:00Z',
    followup_due_at: '2026-11-21T09:30:00Z',
    form_status: 'Submitted',
    followup_status: 'Pending',
    followup_actor_id: null,
    followup_at: null,
    answer_history: [{ answers: { workoutAdherence: 8 } }],
    followup_history: [
      {
        status: 'Pending',
        actor_user_id: null,
        occurred_at: '2026-11-20T09:30:00Z',
      },
    ],
  },
  {
    client_id: 'client-2',
    assignment_id: 'assignment-2',
    client_name: 'Sara Karim',
    phone_e164: '+201007654321',
    username_normalized: 'sara.k',
    telegram_username: 'sara_telegram',
    responsible_trainer_id: 'trainer-1',
    scheduled_at: '2026-11-18T08:00:00Z',
    submitted_at: '2026-11-18T09:00:00Z',
    followup_due_at: '2026-11-19T09:00:00Z',
    form_status: 'Submitted',
    followup_status: 'Late',
    followup_actor_id: null,
    followup_at: null,
    answer_history: [{ answers: { dietAdherence: 7 } }],
    followup_history: [
      {
        status: 'Pending',
        actor_user_id: null,
        occurred_at: '2026-11-18T09:00:00Z',
      },
      {
        status: 'Late',
        actor_user_id: null,
        occurred_at: '2026-11-19T09:00:00Z',
      },
    ],
  },
  {
    client_id: 'client-3',
    assignment_id: 'assignment-3',
    client_name: 'Omar Tarek',
    phone_e164: '+201009998888',
    username_normalized: 'omar.t',
    telegram_username: null,
    responsible_trainer_id: 'trainer-2',
    scheduled_at: '2026-11-22T08:00:00Z',
    submitted_at: null,
    followup_due_at: null,
    form_status: 'Awaiting Client',
    followup_status: 'Pending',
    followup_actor_id: null,
    followup_at: null,
    answer_history: [],
    followup_history: [],
  },
];

describe('Trainer Check-ins UI (T006 / FR-004, FR-005, FR-017, FR-029)', () => {
  it('renders the responsible trainer name in desktop and mobile views, not the UUID', () => {
    const trainerId = '11111111-1111-4111-8111-111111111111';
    const html = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [
        {
          ...sampleCheckins[0]!,
          responsible_trainer_id: trainerId,
          responsible_trainer_name: 'Trainer Amina',
        },
      ],
      confirmFollowup: vi.fn(),
    } as unknown as TrainerCheckinsViewProps);
    const text = html.replace(/<[^>]*>/g, ' ');

    expect(text).toContain('Trainer Amina');
    expect(text).not.toContain(trainerId);
  });

  it.each([
    ['en', 'Weekly check-ins', 'Mark as reviewed'],
    ['ar', 'المتابعات الأسبوعية', 'علّم إنه اتراجع'],
  ] as const)(
    'renders page title, fields, and action buttons in %s',
    (locale, expectedTitle, expectedBtn) => {
      const messages = getMessages(locale);
      const html = renderView({
        workspaceId: 'ws-1',
        locale,
        checkins: sampleCheckins,
        confirmFollowup: vi.fn(),
      });

      // Title
      expect(html).toContain(expectedTitle);

      // Queue controls and row facts (P14W-R rebuild: one flat list, no table columns)
      expect(html).toContain(messages['workforce.checkin.filter.formStatus']);
      expect(html).toContain(messages['s93.checkins.tabReview']);
      expect(html).toContain(messages['s93.checkins.tabReviewed']);
      expect(html).toContain(messages['s93.checkins.tabLate']);
      expect(html).toContain(messages['s93.checkins.trainerNone']);
      expect(html).toContain(expectedBtn);

      // Client data rows
      expect(html).toContain('Ahmed Youssef');
      expect(html).toContain('+201001234567');
      expect(html).toContain('ahmed.y');
      expect(html).toContain('@ahmed_telegram');

      // Status badges
      expect(html).toContain(
        messages['workforce.checkin.formStatus.submitted'],
      );
      // Awaiting-client rows cannot be reviewed, so they live under the All tab: render them alone.
      expect(
        renderView({
          workspaceId: 'ws-1',
          locale,
          checkins: [sampleCheckins[2]!],
          confirmFollowup: vi.fn(),
        }),
      ).toContain(messages['workforce.checkin.formStatus.awaitingClient']);
      expect(html).toContain(
        messages['workforce.checkin.followStatus.pending'],
      );
      expect(html).toContain(messages['workforce.checkin.followStatus.late']);

      // Late warning for late item
      expect(html).toContain(
        messages['workforce.checkin.lateWarning'].replace(/"/g, '&quot;'),
      );

      // Follow-up action button
      expect(html).toContain(expectedBtn);
    },
  );

  it('renders permission-denied state with no existence disclosure', () => {
    const en = getMessages('en');
    const ar = getMessages('ar');

    const enHtml = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [],
      denied: true,
      confirmFollowup: vi.fn(),
    });
    expect(enHtml).toContain(en['workforce.checkin.denied']);
    expect(enHtml).not.toContain('table');
    expect(enHtml).not.toContain('Ahmed Youssef');

    const arHtml = renderView({
      workspaceId: 'ws-1',
      locale: 'ar',
      checkins: [],
      denied: true,
      confirmFollowup: vi.fn(),
    });
    expect(arHtml).toContain(ar['workforce.checkin.denied']);
    expect(arHtml).not.toContain('table');
  });

  it('replaces prior workspace rows when the same view receives a new scope', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const confirmFollowup = vi.fn();

    await act(async () => {
      root.render(
        createElement(
          TestToastProvider,
          { dismissLabel: 'Dismiss' },
          createElement(TrainerCheckinsView, {
            key: JSON.stringify([
              'workspace-a',
              sampleCheckins
                .slice(0, 1)
                .map((row) => [row.assignment_id, row.followup_status]),
            ]),
            workspaceId: 'workspace-a',
            locale: 'en',
            checkins: [sampleCheckins[0]!],
            confirmFollowup,
          }),
        ),
      );
    });
    expect(host.textContent).toContain('Ahmed Youssef');

    await act(async () => {
      root.render(
        createElement(
          TestToastProvider,
          { dismissLabel: 'Dismiss' },
          createElement(TrainerCheckinsView, {
            key: JSON.stringify([
              'workspace-b',
              [
                [
                  sampleCheckins[2]!.assignment_id,
                  sampleCheckins[2]!.followup_status,
                ],
              ],
            ]),
            workspaceId: 'workspace-b',
            locale: 'en',
            checkins: [sampleCheckins[2]!],
            confirmFollowup,
          }),
        ),
      );
    });
    expect(host.textContent).toContain('Omar Tarek');
    expect(host.textContent).not.toContain('Ahmed Youssef');
    expect(host.textContent).not.toContain('+201001234567');

    await act(async () => {
      root.render(
        createElement(
          TestToastProvider,
          { dismissLabel: 'Dismiss' },
          createElement(TrainerCheckinsView, {
            key: JSON.stringify([
              'workspace-b',
              [
                [
                  sampleCheckins[1]!.assignment_id,
                  sampleCheckins[1]!.followup_status,
                ],
              ],
            ]),
            workspaceId: 'workspace-b',
            locale: 'en',
            checkins: [sampleCheckins[1]!],
            confirmFollowup,
          }),
        ),
      );
    });
    expect(host.textContent).toContain('Sara Karim');
    expect(host.textContent).not.toContain('Omar Tarek');

    await act(async () => root.unmount());
    host.remove();
  });

  it('loads and exposes a follow-up beyond the first check-in page', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const laterRow: TrainerCheckinRow = {
      ...sampleCheckins[0]!,
      assignment_id: 'assignment-101',
      client_id: 'client-101',
      client_name: 'Beyond first page',
      phone_e164: '+201001010101',
    };
    await act(async () => {
      root.render(
        createElement(
          TestToastProvider,
          { dismissLabel: 'Dismiss' },
          createElement(TrainerCheckinsView, {
            workspaceId: 'workspace-a',
            locale: 'en',
            checkins: [sampleCheckins[0]!],
            hasMore: true,
            onLoadMore: vi.fn().mockResolvedValue({
              status: 'ok',
              checkins: [laterRow],
            }),
            confirmFollowup: vi.fn(),
          }),
        ),
      );
    });
    const nextPage = host.querySelector('[data-testid="checkins-next-page"]');
    expect(nextPage).not.toBeNull();
    await act(async () => {
      nextPage?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.textContent).toContain('Beyond first page');
    expect(
      host.querySelector('[data-testid="followup-btn-assignment-101"]'),
    ).not.toBeNull();
    await act(async () => root.unmount());
    host.remove();
  });

  it('allows an authorized WO to invoke the existing follow-up completion RPC', async () => {
    mocks.actor.mockResolvedValue({
      role: 'workspace_owner',
      activeWorkspaceIds: ['ws-1'],
    });
    mocks.confirmTrainerCheckinFollowup.mockResolvedValue({ status: 'ok' });

    const result = await confirmTrainerFollowupAction({
      workspaceId: 'ws-1',
      assignmentId: 'assignment-1',
      currentFollowupStatus: 'Pending',
    });

    expect(result).toMatchObject({ status: 'ok' });
    expect(mocks.confirmTrainerCheckinFollowup).toHaveBeenCalledWith({
      workspaceId: 'ws-1',
      assignmentId: 'assignment-1',
      wasAlreadyFollowedUp: false,
    });
  });

  it('requests the next RPC page at the current row offset', async () => {
    mocks.actor.mockResolvedValue({
      role: 'trainer',
      activeWorkspaceIds: ['ws-1'],
    });
    mocks.readTrainerCheckins.mockResolvedValue({
      status: 'ok',
      checkins: [sampleCheckins[2]!],
    });

    const result = await loadMoreTrainerCheckinsAction(
      {
        workspaceId: 'ws-1',
        from: '2026-01-01',
        to: '2026-12-31',
      },
      100,
    );

    expect(mocks.readTrainerCheckins).toHaveBeenCalledWith({
      workspaceId: 'ws-1',
      from: '2026-01-01',
      to: '2026-12-31',
      limit: 100,
      offset: 100,
    });
    expect(result).toEqual({ status: 'ok', checkins: [sampleCheckins[2]] });
  });

  it('renders empty state when no check-ins exist', () => {
    const en = getMessages('en');
    const html = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [],
      confirmFollowup: vi.fn(),
    });
    expect(html).toContain(en['workforce.checkin.empty']);
  });

  it('renders error state with retry button', () => {
    const en = getMessages('en');
    const html = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [],
      error: true,
      confirmFollowup: vi.fn(),
    });
    expect(html).toContain(en['workforce.checkin.loadError']);
    expect(html).toContain(en['states.retry']);
  });

  it.each([
    ['en', 'Loading check-ins…'],
    ['ar', 'بنحمّل المتابعات…'],
  ] as const)(
    'renders the approved loading copy in %s',
    async (locale, expectedLoading) => {
      mocks.cookies.mockResolvedValue({ get: () => ({ value: locale }) });
      const messages = getMessages(locale);
      const html = renderToStaticMarkup(await TrainerCheckinsLoading());

      expect(html).toContain(expectedLoading);
      expect(html).toContain(messages['workforce.checkin.loading']);
      expect(html).toContain('data-testid="checkins-loading"');
    },
  );

  it('formats dates accurately in Africa/Cairo', () => {
    // 2026-11-20T08:00:00Z -> UTC+2 is 10:00
    const formattedEn = formatCairoDateTime('2026-11-20T08:00:00Z', 'en');
    expect(formattedEn).toContain('Nov');
    expect(formattedEn).toContain('20');
    expect(formattedEn).toContain('10:00');

    expect(formatCairoDateTime(null, 'en')).toBe('—');
    expect(formatCairoDateTime(undefined, 'en')).toBe('—');
  });

  describe('TrainerCheckinsPage server authorization', () => {
    it('gives a trainer their check-in list (the gym owner has a queue of their own: p14w-checkins-routing)', async () => {
      mocks.actor.mockResolvedValue({
        role: 'trainer',
        activeWorkspaceIds: ['ws-1'],
      });
      mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
      mocks.session.mockResolvedValue({
        from: () => ({
          select: () => ({
            order: () => ({
              in: () =>
                Promise.resolve({
                  data: [{ id: 'ws-1', name: 'Alpha Gym' }],
                  error: null,
                }),
            }),
          }),
        }),
      });
      mocks.readTrainerCheckins.mockResolvedValue({
        status: 'ok',
        checkins: sampleCheckins,
      });

      const page = await TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: 'ws-1' }),
      });
      const html = renderToStaticMarkup(page);

      expect(html).toContain('Weekly check-ins');
      expect(html).toContain('Ahmed Youssef');
      expect(html).not.toContain('followup-disputes');
    });

    it('denies Sales with no existence disclosure', async () => {
      mocks.actor.mockResolvedValue({
        role: 'sales',
        activeWorkspaceIds: ['ws-1'],
      });
      mocks.cookies.mockResolvedValue({
        get: () => ({ value: 'en' }),
      });

      const page = await TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: 'ws-1' }),
      });
      const html = renderToStaticMarkup(page);

      const en = getMessages('en');
      expect(html).toContain(en['workforce.checkin.denied']);
      expect(html).not.toContain('trainer-checkins-table');
    });

    it('allows Trainer and displays check-in queue', async () => {
      mocks.actor.mockResolvedValue({
        role: 'trainer',
        activeWorkspaceIds: ['ws-1'],
      });
      mocks.cookies.mockResolvedValue({
        get: () => ({ value: 'en' }),
      });
      mocks.session.mockResolvedValue({
        from: () => ({
          select: () => ({
            order: () => ({
              in: () =>
                Promise.resolve({
                  data: [{ id: 'ws-1', name: 'Alpha Gym' }],
                  error: null,
                }),
            }),
          }),
        }),
      });
      mocks.readTrainerCheckins.mockResolvedValue({
        status: 'ok',
        checkins: sampleCheckins,
      });

      const page = await TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: 'ws-1' }),
      });
      const html = renderToStaticMarkup(page);

      expect(html).toContain('Weekly check-ins');
      expect(html).toContain('Ahmed Youssef');
      expect(html).toContain('Sara Karim');
      expect(html).not.toContain('followup-disputes');
    });
  });
});

describe('the page of the queue', () => {
  it('keeps single-row tabs, visible form-status label, bdi around window dates, and no legacy CSS module', () => {
    expect(existsSync('components/workforce/TrainerCheckins.module.css')).toBe(
      false,
    );
    const html = renderView({
      workspaceId: 'ws-1',
      locale: 'ar',
      windowFrom: '2026-11-08',
      windowTo: '2026-12-22',
      windowToday: '2026-12-08',
      windowDays: 30,
      checkins: sampleCheckins,
      confirmFollowup: vi.fn(),
    });
    expect(html).toContain('<label for=');
    expect(html).toContain('<bdi>2026-11-08</bdi>');
    expect(html).toContain('<bdi>2026-12-22</bdi>');
    expect(html).not.toContain('flex-wrap overflow-x-visible');
  });

  it('disables stale row without red Retry button when confirmFollowup returns denied', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const originalAnimate = Element.prototype.animate;
    Element.prototype.animate =
      undefined as unknown as typeof Element.prototype.animate;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const confirmFollowup = vi.fn().mockResolvedValue({ status: 'denied' });

    try {
      await act(async () => {
        root.render(
          createElement(
            MotionConfig,
            { reducedMotion: 'always' },
            createElement(
              TestToastProvider,
              { dismissLabel: 'Dismiss' },
              createElement(TrainerCheckinsView, {
                workspaceId: 'ws-1',
                locale: 'en',
                checkins: [sampleCheckins[0]!],
                confirmFollowup,
              }),
            ),
          ),
        );
      });

      const rowBtnWrap = host.querySelector(
        `[data-testid="followup-btn-${sampleCheckins[0]!.assignment_id}"]`,
      );
      const rowBtn = rowBtnWrap?.querySelector('button');
      expect(rowBtn).not.toBeNull();

      await act(async () => {
        rowBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      const confirmBtn = Array.from(
        host.querySelectorAll('dialog[role="alertdialog"] button'),
      ).find((btn) => btn.textContent?.trim() === 'Confirm');
      expect(confirmBtn).toBeDefined();

      await act(async () => {
        confirmBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(confirmFollowup).toHaveBeenCalledOnce();
      const feedback = host.querySelector('[data-testid="review-feedback"]');
      expect(feedback?.textContent).toContain('This check-in changed');
      expect(feedback?.textContent).toContain('Refresh the list');
      expect(rowBtn?.getAttribute('data-loading-state')).toBe('idle');
      expect(rowBtn?.getAttribute('aria-label')).toBe('Mark as reviewed');
      expect(rowBtn?.hasAttribute('disabled')).toBe(true);
      expect(rowBtn?.className).not.toContain('destructive-fill');
    } finally {
      await act(async () => root.unmount());
      host.remove();
      Element.prototype.animate = originalAnimate;
      vi.unstubAllGlobals();
    }
  });
});

describe('a follow-up the platform owner answered', () => {
  const reported = sampleCheckins.slice(0, 2).map((row, i) => ({
    ...row,
    assignment_id: `reported-${i}`,
    form_status: 'Submitted' as const,
    submitted_at: '2026-12-24T09:00:00Z',
    followup_status: 'Followed Up' as const,
    followup_at: '2026-12-24T12:00:00Z',
  }));
  const base = {
    workspaceId: 'ws-1',
    locale: 'en' as const,
    confirmFollowup: vi.fn(),
  };

  it('that was rejected says so with the reason, and is not among the reviewed', () => {
    const html = renderView({
      ...base,
      checkins: [
        {
          ...reported[0]!,
          rejected_reason: 'Nobody <called> them',
          followup_history: [
            {
              status: 'Late',
              actor_user_id: null,
              occurred_at: '2026-12-25T09:00:00Z',
            },
          ],
        },
      ],
    });
    expect(html).toContain('Nobody &lt;called&gt; them');
    expect(html).toContain('Reviewed (0)');
    expect(html).toContain('Late (1)');
    expect(html).toContain('Needs review (0)');
    expect(html).not.toContain('data-testid="followup-btn-');
  });

  it('is recorded and confirmed at once when the platform owner presses, and is only recorded for anybody else', async () => {
    mocks.confirmCheckinFollowups.mockResolvedValue({ status: 'ok' });
    mocks.actor.mockResolvedValue({
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    const press = () =>
      confirmTrainerFollowupAction({
        workspaceId: 'ws-1',
        assignmentId: 'a',
        currentFollowupStatus: 'Followed Up',
      });
    await press();
    expect(mocks.confirmCheckinFollowups).toHaveBeenCalledWith('ws-1', ['a']);
    mocks.confirmCheckinFollowups.mockClear();
    mocks.actor.mockResolvedValue({
      role: 'trainer',
      activeWorkspaceIds: ['ws-1'],
    });
    await press();
    expect(mocks.confirmCheckinFollowups).not.toHaveBeenCalled();
  });
});
