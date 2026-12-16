// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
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
  listFollowupDisputesAction,
  loadMoreTrainerCheckinsAction,
  resolveFollowupDisputeAction,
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

function disputePanelText(html: string): string {
  const start = html.indexOf('data-testid="followup-disputes"');
  const end = html.indexOf('</section>', start);
  return html.slice(start, end).replace(/<[^>]*>/g, ' ');
}

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  readTrainerCheckins: vi.fn(),
  confirmTrainerCheckinFollowup: vi.fn(),
  confirmTrainerFollowupAction: vi.fn(),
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

  it('shows the separate dispute read projection only when supplied by the PO page', () => {
    const dispute = {
      dispute_id: 'dispute-1',
      assignment_id: 'assignment-1',
      workspace_id: 'ws-1',
      responsible_trainer_id: 'trainer-1',
      reason_code: 'follow_up_not_recorded',
      state: 'open',
      outcome: null,
      additional_amount: null,
      opened_at: '2026-11-20T09:30:00Z',
      resolved_at: null,
      opened_by_user_id: 'po-1',
      resolved_by_user_id: null,
    };
    const resolvedDispute = {
      ...dispute,
      dispute_id: 'dispute-2',
      assignment_id: 'assignment-2',
      reason_code: 'follow_up_not_recorded',
      state: 'resolved',
      outcome: 'falseFollowUp',
      opened_at: '2026-11-19T09:30:00Z',
      resolved_at: '2026-11-20T10:00:00Z',
      resolved_by_user_id: 'po-2',
    };
    const poView = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [],
      confirmFollowup: vi.fn(),
      disputes: [dispute, resolvedDispute],
      resolveDispute: vi.fn(),
    } as unknown as TrainerCheckinsViewProps);

    expect(poView).toContain('data-testid="followup-disputes"');
    expect(poView).toContain('dispute-1');
    expect(poView).toContain('Follow-up happened but was not recorded.');
    expect(poView).toContain('Disputed');
    const panel = disputePanelText(poView);
    for (const raw of [
      'no_contact',
      'follow_up_not_recorded',
      'assignment-1',
      'assignment-2',
      'ws-1',
      'trainer-1',
      'po-1',
      'po-2',
      'falseFollowUp',
      'open',
      'resolved',
    ]) {
      expect(panel).not.toContain(raw);
    }
    expect(poView).not.toContain('resolve-dispute-dispute-2');

    const trainerView = renderView({
      workspaceId: 'ws-1',
      locale: 'en',
      checkins: [],
      confirmFollowup: vi.fn(),
    });
    expect(trainerView).not.toContain('followup-disputes');
    expect(trainerView).not.toContain('dispute-1');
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
    it('allows Workspace Owner (WO) to access the workspace check-in queue', async () => {
      mocks.actor.mockResolvedValue({
        role: 'workspace_owner',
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

    it('loads dispute identifiers only for the Platform Owner page', async () => {
      mocks.actor.mockResolvedValue({
        role: 'platform_owner',
        activeWorkspaceIds: [],
      });
      mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
      const workspaceId = '44444444-4444-4444-8444-444444444444';
      const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
      mocks.session.mockResolvedValue({
        from: () => ({
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [{ id: workspaceId, name: 'Alpha Gym' }],
                error: null,
              }),
          }),
        }),
        rpc,
      });
      mocks.readTrainerCheckins.mockResolvedValue({
        status: 'ok',
        checkins: sampleCheckins,
      });
      const page = await TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: workspaceId }),
      });
      const html = renderToStaticMarkup(page);

      expect(rpc).toHaveBeenCalledWith('p7_list_followup_disputes', {
        p_workspace_id: workspaceId,
        p_limit: 51,
        p_after_opened_at: null,
        p_after_dispute_id: null,
      });
      expect(html).toContain('data-testid="followup-disputes"');
    });
  });
});

describe('T037 PO follow-up dispute resolution', () => {
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const disputeId = '22222222-2222-4222-8222-222222222222';
  const idempotencyKey = '33333333-3333-4333-8333-333333333333';

  it('keeps dispute listing and resolution PO-only', async () => {
    mocks.actor.mockResolvedValue({ role: 'trainer' });
    const rpc = vi.fn();
    mocks.session.mockResolvedValue({ rpc });

    expect(await listFollowupDisputesAction(workspaceId)).toEqual({
      status: 'denied',
    });
    expect(
      await resolveFollowupDisputeAction({
        workspaceId,
        disputeId,
        outcome: 'valid',
        additionalAmount: null,
        idempotencyKey,
      }),
    ).toEqual({ status: 'denied' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('bounds PO dispute pages and sends the T036 keyset cursor', async () => {
    mocks.actor.mockResolvedValue({ role: 'platform_owner' });
    const rows = Array.from({ length: 51 }, (_, index) => ({
      dispute_id: `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
      assignment_id: '55555555-5555-4555-8555-555555555555',
      workspace_id: workspaceId,
      responsible_trainer_id: null,
      reason_code: 'follow_up_not_recorded',
      state: 'open',
      outcome: null,
      additional_amount: null,
      opened_at: '2026-11-20T09:30:00Z',
      resolved_at: null,
      opened_by_user_id: '66666666-6666-4666-8666-666666666666',
      resolved_by_user_id: null,
    }));
    const rpc = vi.fn().mockResolvedValue({ data: rows, error: null });
    mocks.session.mockResolvedValue({ rpc });

    const result = await listFollowupDisputesAction(workspaceId, {
      afterOpenedAt: '2026-11-21T09:30:00Z',
      afterDisputeId: disputeId,
    });

    expect(result).toMatchObject({ status: 'ok', hasMore: true });
    expect(result.disputes).toHaveLength(50);
    expect(rpc).toHaveBeenCalledWith('p7_list_followup_disputes', {
      p_workspace_id: workspaceId,
      p_limit: 51,
      p_after_opened_at: '2026-11-21T09:30:00Z',
      p_after_dispute_id: disputeId,
    });
  });

  it.each([
    ['valid', null],
    ['falseFollowUp', null],
    ['additionalPenalty', '1.20'],
  ] as const)(
    'submits the approved %s resolution through T036',
    async (outcome, amount) => {
      mocks.actor.mockResolvedValue({ role: 'platform_owner' });
      const rpc = vi.fn().mockResolvedValue({
        data: { status: 'ok' },
        error: null,
      });
      mocks.session.mockResolvedValue({ rpc });

      const result = await resolveFollowupDisputeAction({
        workspaceId,
        disputeId,
        outcome,
        additionalAmount: outcome === 'additionalPenalty' ? '1.2' : amount,
        idempotencyKey,
      });

      expect(result).toEqual({ status: 'ok' });
      expect(rpc).toHaveBeenCalledWith('resolve_workforce_checkin_dispute', {
        p_workspace_id: workspaceId,
        p_dispute_id: disputeId,
        p_outcome: outcome,
        p_additional_amount: amount,
        p_idempotency_key: idempotencyKey,
      });
    },
  );

  it.each(['0', '100000000.00', '-1.00', '1.234', '01.00'])(
    'rejects a T013 deduction amount outside the canonical range: %s',
    async (amount) => {
      mocks.actor.mockResolvedValue({ role: 'platform_owner' });
      const rpc = vi.fn();
      mocks.session.mockResolvedValue({ rpc });
      await expect(
        resolveFollowupDisputeAction({
          workspaceId,
          disputeId,
          outcome: 'additionalPenalty',
          additionalAmount: amount,
          idempotencyKey,
        }),
      ).resolves.toEqual({ status: 'invalid_input' });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['missing_checkin_penalty', 'missing_checkin_penalty'],
    ['already_resolved', 'already_resolved'],
    ['transport failure', 'error'],
  ] as const)(
    'preserves the T036 refusal/result status: %s',
    async (rpcStatus, expected) => {
      mocks.actor.mockResolvedValue({ role: 'platform_owner' });
      const rpc = vi
        .fn()
        .mockResolvedValue(
          rpcStatus === 'transport failure'
            ? { data: null, error: { code: 'XX000' } }
            : { data: { status: rpcStatus }, error: null },
        );
      mocks.session.mockResolvedValue({ rpc });
      const result = await resolveFollowupDisputeAction({
        workspaceId,
        disputeId,
        outcome: 'valid',
        additionalAmount: null,
        idempotencyKey,
      });
      expect(result).toEqual({ status: expected });
    },
  );

  it.each([
    [
      'en',
      'Resolve follow-up dispute',
      'Valid follow-up',
      'False follow-up',
      'Additional penalty (optional)',
      'Your decision closes the dispute.',
      'Resolve this dispute?',
      'Dispute resolved.',
      'This dispute was already resolved.',
      'Could not resolve the dispute. Try again.',
      'Only the Platform Owner can resolve follow-up disputes.',
    ],
    [
      'ar',
      'اقفل اعتراض التواصل',
      'التواصل صحيح',
      'التواصل مش صحيح',
      'خصم إضافي (اختياري)',
      'قرارك بيقفل الاعتراض.',
      'تقفل الاعتراض ده؟',
      'اتقفل الاعتراض.',
      'الاعتراض ده اتقفل خلاص.',
      'مقدرناش نقفل الاعتراض. حاول تاني.',
      'مالك المنصة بس اللي يقدر يقفل اعتراضات التواصل.',
    ],
  ] as const)(
    'uses the byte-exact approved ten keys in %s',
    (locale, ...expected) => {
      const messages = getMessages(locale);
      const keys = [
        'workforce.checkin.dispute.resolveTitle',
        'workforce.checkin.dispute.resolve.valid',
        'workforce.checkin.dispute.resolve.falseFollowUp',
        'workforce.checkin.dispute.resolve.additionalPenalty',
        'workforce.checkin.dispute.resolve.hint',
        'workforce.checkin.dispute.resolve.confirmTitle',
        'workforce.checkin.dispute.resolve.success',
        'workforce.checkin.dispute.resolve.duplicate',
        'workforce.checkin.dispute.resolve.error',
        'workforce.checkin.dispute.resolve.denied',
      ] as const;
      expect(keys.map((key) => messages[key])).toEqual(expected);
    },
  );
});

describe('T037 dispute panel shows approved labels only (UI-01..03)', () => {
  // Byte-exact from specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md
  // section "S73-PO-8 — follow-up dispute reason codes" and its CB-05 REUSE rows.
  const REASON_CODES = [
    {
      code: 'follow_up_not_recorded',
      en: 'Follow-up happened but was not recorded.',
      ar: 'اتواصلت مع العميل بس المتابعة متسجلتش.',
    },
    {
      code: 'recorded_time_incorrect',
      en: 'Recorded follow-up time is wrong.',
      ar: 'وقت التواصل المتسجل غلط.',
    },
    {
      code: 'client_unreachable',
      en: 'Client was unreachable or contact details were wrong.',
      ar: 'معرفتش أوصل للعميل أو بيانات التواصل غلط.',
    },
    {
      code: 'wrong_trainer_attributed',
      en: 'Follow-up attributed to the wrong Trainer.',
      ar: 'التواصل المفروض يكون مع مدرب تاني.',
    },
    {
      code: 'system_or_technical_issue',
      en: 'System or technical issue.',
      ar: 'مشكلة في السيستم.',
    },
  ] as const;

  const dispute = {
    dispute_id: '22222222-2222-4222-8222-222222222222',
    assignment_id: '55555555-5555-4555-8555-555555555555',
    workspace_id: '11111111-1111-4111-8111-111111111111',
    responsible_trainer_id: '66666666-6666-4666-8666-666666666666',
    reason_code: 'follow_up_not_recorded',
    state: 'open' as const,
    outcome: null,
    additional_amount: null,
    opened_at: '2026-11-20T09:30:00Z',
    resolved_at: null,
    opened_by_user_id: '77777777-7777-4777-8777-777777777777',
    resolved_by_user_id: null,
  };
  const resolvedDispute = {
    ...dispute,
    dispute_id: '88888888-8888-4888-8888-888888888888',
    state: 'resolved' as const,
    outcome: 'falseFollowUp' as const,
    additional_amount: '1.20',
    resolved_at: '2026-11-21T09:30:00Z',
    resolved_by_user_id: '99999999-9999-4999-8999-999999999999',
  };

  function panelText(locale: 'en' | 'ar'): string {
    return disputePanelText(
      renderView({
        workspaceId: dispute.workspace_id,
        locale,
        checkins: [],
        confirmFollowup: async () => ({ status: 'ok' }),
        disputes: [dispute, resolvedDispute],
        resolveDispute: async () => ({ status: 'ok' }),
      }),
    );
  }

  it.each([
    ['en', 'Follow-up happened but was not recorded.', 'Disputed', 'Opened'],
    ['ar', 'اتواصلت مع العميل بس المتابعة متسجلتش.', 'عليها اعتراض', 'تم فتحه'],
  ] as const)(
    'renders no UUIDs, no raw reason/status codes and approved labels in %s',
    (locale, approvedReason, approvedStatus, approvedOpened) => {
      const text = panelText(locale);
      expect(text).not.toMatch(
        /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i,
      );
      for (const { code } of REASON_CODES) expect(text).not.toContain(code);
      expect(text).not.toMatch(/\bopen\b|\bresolved\b/i);
      expect(text).not.toContain('falseFollowUp');
      expect(text).not.toContain('additionalPenalty');
      expect(text).toContain(approvedReason);
      expect(text).toContain(approvedStatus);
      expect(text).toContain(approvedOpened);
    },
  );

  it.each([
    ['en', 'Reason'],
    ['ar', 'السبب'],
  ] as const)('uses an approved reason field label in %s', (locale, label) => {
    expect(panelText(locale)).toContain(label);
  });

  it('ships all five S73-PO-8 reason-code labels byte-exact in EN and AR', () => {
    const approval = readFileSync(
      'specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md',
      'utf8',
    ).split('\n');
    const en = getMessages('en') as Record<string, string>;
    const ar = getMessages('ar') as Record<string, string>;
    for (const { code, en: enText, ar: arText } of REASON_CODES) {
      const key = `workforce.checkin.dispute.reason.${code}`;
      expect(en[key]).toBe(enText);
      expect(ar[key]).toBe(arText);
      expect(
        approval.some((row) => row.includes(enText) && row.includes(arText)),
      ).toBe(true);
    }
  });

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
