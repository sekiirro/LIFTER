/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import WorkforceReportPage from '../../app/(app)/(gated)/workforce/report/page';
import { WorkforceReportView } from '../../components/workforce/WorkforceReportView';
import {
  WorkforceLedgerDisputeEntry,
  WORKFORCE_DISPUTE_REASON_LABELS,
} from '../../components/workforce/WorkforceLedgerDisputeEntry';
import {
  cairoCurrentMonth,
  isValidMonth,
  shiftMonth,
  fetchWorkforceReport,
} from '../../lib/workforce/report';
import type { WorkforceReportData } from '../../lib/workforce/report-types';
import { getMessages } from '../../lib/i18n';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));

const wsId = '00000000-0000-0000-0000-000000000001';
const trainerId = '11111111-1111-1111-1111-111111111111';
const salesId = '22222222-2222-2222-2222-222222222222';

const sampleReport: WorkforceReportData = {
  workspace_id: wsId,
  month: '2026-11-01',
  status: 'current',
  is_closed: false,
  snapshot: null,
  totals: [
    {
      staff_user_id: trainerId,
      role: 'trainer',
      display_name: 'Coach Ahmed',
      points: '-1.25',
      is_negative: true,
    },
    {
      staff_user_id: salesId,
      role: 'sales',
      display_name: 'Sales Rep Sara',
      points: '3.00',
      is_negative: false,
    },
  ],
  trainers: [
    {
      staff_user_id: trainerId,
      role: 'trainer',
      display_name: 'Coach Ahmed',
      points: '-1.25',
      is_negative: true,
    },
  ],
  sales: [
    {
      staff_user_id: salesId,
      role: 'sales',
      display_name: 'Sales Rep Sara',
      points: '3.00',
      is_negative: false,
    },
  ],
  ledger: [
    {
      id: 'entry-1',
      staff_user_id: trainerId,
      staff_role: 'trainer',
      staff_name: 'Coach Ahmed',
      category: 'earned',
      points: '1.00',
      effective_month: '2026-11-01',
      original_month: '2026-11-01',
      actor: null,
      recorded_at: '2026-11-05T12:00:00Z',
      reason_code: 'p7-activation-v1',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
    },
    {
      id: 'entry-2',
      staff_user_id: trainerId,
      staff_role: 'trainer',
      staff_name: 'Coach Ahmed',
      category: 'poAdjustment',
      points: '-2.25',
      effective_month: '2026-11-01',
      original_month: '2026-10-01',
      actor: null,
      recorded_at: '2026-11-06T14:30:00Z',
      reason_code: 'late-correction',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
    },
    {
      id: 'entry-3',
      staff_user_id: salesId,
      staff_role: 'sales',
      staff_name: 'Sales Rep Sara',
      category: 'refundReversal',
      points: '-1.00',
      effective_month: '2026-11-01',
      original_month: '2026-11-01',
      actor: null,
      recorded_at: '2026-11-07T10:00:00Z',
      reason_code: 'refund_reversal',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
    },
  ],
};

describe('workforce report helpers', () => {
  it('shiftMonth correctly shifts across boundaries', () => {
    expect(shiftMonth('2026-11', 1)).toBe('2026-12');
    expect(shiftMonth('2026-11', -1)).toBe('2026-10');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('isValidMonth validates YYYY-MM correctly', () => {
    expect(isValidMonth('2026-11')).toBe(true);
    expect(isValidMonth('2026-01')).toBe(true);
    expect(isValidMonth('2026-12')).toBe(true);
    expect(isValidMonth('2026-13')).toBe(false);
    expect(isValidMonth('2026-00')).toBe(false);
    expect(isValidMonth('invalid')).toBe(false);
    expect(isValidMonth(null)).toBe(false);
  });

  it('cairoCurrentMonth returns valid YYYY-MM format', () => {
    const month = cairoCurrentMonth();
    expect(isValidMonth(month)).toBe(true);
  });

  it('fetchWorkforceReport parses RPC response and errors', async () => {
    const mockClient = {
      rpc: vi.fn(),
    };

    mockClient.rpc.mockResolvedValueOnce({
      data: sampleReport,
      error: null,
    });
    const success = await fetchWorkforceReport(
      mockClient as unknown as SupabaseClient,
      wsId,
      '2026-11',
    );
    expect(success).toEqual({ status: 'ok', data: sampleReport });
    expect(mockClient.rpc).toHaveBeenCalledWith('p7_workforce_report', {
      p_workspace_id: wsId,
      p_month: '2026-11-01',
    });

    mockClient.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'not_permitted' },
    });
    const denied = await fetchWorkforceReport(
      mockClient as unknown as SupabaseClient,
      wsId,
      '2026-11',
    );
    expect(denied).toEqual({ status: 'denied' });

    mockClient.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'XX000', message: 'db_connection_error' },
    });
    const error = await fetchWorkforceReport(
      mockClient as unknown as SupabaseClient,
      wsId,
      '2026-11',
    );
    expect(error).toEqual({
      status: 'error',
      message: 'db_connection_error',
    });
  });
});

describe('WorkforceReportView', () => {
  const enMessages = getMessages('en');
  const arMessages = getMessages('ar');

  it('renders a ledger staff name without falling back to the staff UUID', () => {
    const report = {
      ...sampleReport,
      ledger: [
        {
          ...sampleReport.ledger[0]!,
          staff_name: null,
        },
      ],
    };
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
      }),
    );
    const text = html.replace(/<[^>]*>/g, ' ');

    expect(text).toContain('Coach Ahmed');
    expect(text).not.toContain(trainerId);
  });

  it('renders loading state', () => {
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: null,
        status: 'loading',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );
    expect(html).toContain('Loading workforce report…');
    expect(html).toContain('aria-busy="true"');
  });

  it('renders denied state in EN and AR', () => {
    const enHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: null,
        status: 'denied',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );
    expect(enHtml).toContain('You cannot view the workforce report.');

    const arHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: null,
        status: 'denied',
        locale: 'ar',
        messages: arMessages,
        currentMonth: '2026-11',
      }),
    );
    expect(arHtml).toContain('مش مسموح لك تشوف تقرير الفريق.');
  });

  it('renders error state with retry button', () => {
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: null,
        status: 'error',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );
    expect(html).toContain('Unable to load the workforce report. Try again.');
    expect(html).toContain('Retry');
  });

  it('renders empty state when no data exists', () => {
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: {
          workspace_id: wsId,
          month: '2026-11-01',
          status: 'current',
          is_closed: false,
          snapshot: null,
          totals: [],
          trainers: [],
          sales: [],
          ledger: [],
        },
        status: 'ok',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );
    expect(html).toContain('No workforce data for this month.');
  });

  it('renders open month with current badge, formula, totals, negative badge, and ledger in EN', () => {
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: sampleReport,
        status: 'ok',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );

    // Title & badge
    expect(html).toContain('Workforce report');
    expect(html).toContain('Current month');

    // Navigation
    expect(html).toContain('Previous month');
    expect(html).toContain('Next month');
    expect(html).toContain('2026-11');

    // Formula card
    expect(html).toContain(
      'Net points = earned + transformation/feedback − penalties + PO adjustments.',
    );
    expect(html).toContain('Refund reversals appear as entries in the ledger.');
    expect(html).toContain('Points are separate from salary.');

    // Staff totals
    expect(html).toContain('Trainer totals');
    expect(html).toContain('Sales totals');
    expect(html).toContain('Coach Ahmed');
    expect(html).toContain('-1.25');
    expect(html).toContain('Negative total');
    expect(html).toContain(
      'Negative totals are valid. They do not change salary.',
    );
    expect(html).toContain('Sales Rep Sara');
    expect(html).toContain('3.00');

    // Ledger
    expect(html).toContain('Ledger');
    expect(html).toContain('Earned');
    expect(html).toContain('PO adjustment');
    expect(html).toContain('Refund reversal');
    expect(html).toContain('Original month: 2026-10-01');
    expect(html).not.toContain('p7-activation-v1');
  });

  it('renders closed month badge and Arabic approved copy in AR', () => {
    const closedReport: WorkforceReportData = {
      ...sampleReport,
      is_closed: true,
      status: 'closed',
      snapshot: {
        id: 'snapshot-1',
        snapshot_version: 1,
        formula_version: 'p7-net-points-v1',
        source_watermark: '2026-11-01T00:00:00Z',
        totals: { [trainerId]: '-1.25', [salesId]: '3.00' },
        finalized_by: 'po-user-id',
        finalized_at: '2026-12-01T00:00:00Z',
      },
    };

    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: closedReport,
        status: 'ok',
        locale: 'ar',
        messages: arMessages,
        currentMonth: '2026-11',
      }),
    );

    expect(html).toContain('تقرير الفريق');
    expect(html).toContain('مقفول');
    expect(html).toContain('الشهر اللي فات');
    expect(html).toContain('الشهر الجاي');
    expect(html).toContain(
      'النقاط الصافية = المكتسبة + التحوّلات وآراء العملاء − الخصومات + تعديلات مالك المنصة.',
    );
    expect(html).toContain('عكس نقاط الاسترداد بيظهر كقيد في السجل.');
    expect(html).toContain('النقاط منفصلة عن المرتب.');
    expect(html).toContain('إجمالي المدرّبين');
    expect(html).toContain('إجمالي المبيعات');
    expect(html).toContain('إجمالي سالب');
    expect(html).toContain('الإجمالي السالب مقبول. مش بيغيّر المرتب.');
    expect(html).toContain('سجل النقاط');
    expect(html).toContain('المكتسبة');
    expect(html).toContain('تعديل مالك المنصة');
    expect(html).toContain('عكس نقاط الاسترداد');
    expect(html).toContain('الشهر الأصلي: 2026-10-01');
  });

  it('renders the approved transformationFeedback category label in EN and AR (S74-R44)', () => {
    const qualityReport: WorkforceReportData = {
      ...sampleReport,
      ledger: [
        {
          id: 'quality-transform',
          staff_user_id: trainerId,
          staff_role: 'trainer',
          staff_name: 'Coach Ahmed',
          category: 'transformationFeedback',
          points: '1.50',
          effective_month: '2026-11-01',
          original_month: null,
          actor: null,
          recorded_at: '2026-11-08T10:00:00Z',
          reason_code: 'transformation',
          reason: null,
          operation: null,
          original_entry_id: null,
          original_entry_kind: null,
        },
        {
          id: 'quality-feedback',
          staff_user_id: trainerId,
          staff_role: 'trainer',
          staff_name: 'Coach Ahmed',
          category: 'transformationFeedback',
          points: '-2.00',
          effective_month: '2026-11-01',
          original_month: null,
          actor: null,
          recorded_at: '2026-11-09T10:00:00Z',
          reason_code: 'feedback',
          reason: null,
          operation: null,
          original_entry_id: null,
          original_entry_kind: null,
        },
      ],
    };

    // Approved copy from specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md.
    expect(
      enMessages['workforce.report.ledger.category.transformationFeedback'],
    ).toBe('Transformation / feedback');
    expect(
      arMessages['workforce.report.ledger.category.transformationFeedback'],
    ).toBe('التحوّلات وآراء العملاء');

    const enHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: qualityReport,
        status: 'ok',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );
    expect(enHtml.match(/<td>Transformation \/ feedback<\/td>/g)).toHaveLength(
      2,
    );

    const arHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: qualityReport,
        status: 'ok',
        locale: 'ar',
        messages: arMessages,
        currentMonth: '2026-11',
      }),
    );
    expect(arHtml.match(/<td>التحوّلات وآراء العملاء<\/td>/g)).toHaveLength(2);
  });

  it('renders the ledger table wrapper as a named region with existing accessible name (S74-400-01)', () => {
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: sampleReport,
        status: 'ok',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
      }),
    );

    const accessibleName = enMessages['workforce.report.ledger.title'];
    expect(html).toContain('role="region"');
    expect(html).toContain(`aria-label="${accessibleName}"`);
    expect(html).toMatch(
      new RegExp(
        `<div[^>]*role="region"[^>]*aria-label="${accessibleName}"|<div[^>]*aria-label="${accessibleName}"[^>]*role="region"`,
      ),
    );
  });

  it('uses the five approved ledger dispute strings byte-for-byte in EN and AR', () => {
    const approved = {
      action: ['Dispute this entry', 'اعترض على القيد ده'],
      hint: [
        'An open dispute pauses deletion of the linked client record until it is resolved.',
        'الاعتراض المفتوح بيوقّف حذف سجل العميل المرتبط لحد ما يتقفل.',
      ],
      reason: ['Dispute reason', 'سبب الاعتراض'],
      status: ['Disputed', 'عليه اعتراض'],
      success: ['Dispute recorded.', 'اتسجل الاعتراض.'],
    } as const;
    const en = enMessages as unknown as Record<string, string>;
    const ar = arMessages as unknown as Record<string, string>;
    for (const [key, values] of Object.entries(approved)) {
      expect(en[`workforce.report.dispute.${key}`]).toBe(values[0]);
      expect(ar[`workforce.report.dispute.${key}`]).toBe(values[1]);
    }
  });

  it('uses the approved S73-PO-8 reason labels for all five controlled codes', () => {
    expect(WORKFORCE_DISPUTE_REASON_LABELS).toEqual({
      follow_up_not_recorded: {
        en: 'Follow-up happened but was not recorded.',
        ar: 'اتواصلت مع العميل بس المتابعة متسجلتش.',
      },
      recorded_time_incorrect: {
        en: 'Recorded follow-up time is wrong.',
        ar: 'وقت التواصل المتسجل غلط.',
      },
      client_unreachable: {
        en: 'Client was unreachable or contact details were wrong.',
        ar: 'معرفتش أوصل للعميل أو بيانات التواصل غلط.',
      },
      wrong_trainer_attributed: {
        en: 'Follow-up attributed to the wrong Trainer.',
        ar: 'التواصل المفروض يكون مع مدرب تاني.',
      },
      system_or_technical_issue: {
        en: 'System or technical issue.',
        ar: 'مشكلة في السيستم.',
      },
    });
  });

  it('renders the full approved dispute reason label in readable wrapping text when selected', () => {
    const renderSelected = (locale: 'en' | 'ar') => {
      const messages = locale === 'en' ? enMessages : arMessages;
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      act(() => {
        root.render(
          createElement(WorkforceLedgerDisputeEntry, {
            workspaceId: wsId,
            assignmentId: '44444444-4444-4444-4444-444444444444',
            isDisputed: false,
            locale,
            messages,
            openDispute: async () => ({ status: 'ok' }),
          }),
        );
      });
      const openButton = container.querySelector('button');
      act(() => {
        openButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      const select = container.querySelector('select');
      act(() => {
        if (select) {
          select.value = 'client_unreachable';
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      const html = container.innerHTML;
      act(() => {
        root.unmount();
      });
      container.remove();
      return html;
    };

    const enHtml = renderSelected('en');
    expect(enHtml).toContain('data-testid="dispute-selected-reason"');
    expect(enHtml).toContain(
      WORKFORCE_DISPUTE_REASON_LABELS.client_unreachable.en,
    );

    const arHtml = renderSelected('ar');
    expect(arHtml).toContain('data-testid="dispute-selected-reason"');
    expect(arHtml).toContain(
      WORKFORCE_DISPUTE_REASON_LABELS.client_unreachable.ar,
    );
  });

  it('shows the entry action only for an identified -0.5 check-in-delay row and keeps identifiers private', () => {
    const eligibleRow = {
      id: '33333333-3333-3333-3333-333333333333',
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed',
      category: 'checkinDelay' as const,
      points: '-0.50',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      reason_code: 'checkin_delay',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: '44444444-4444-4444-4444-444444444444',
      is_disputed: false,
    };
    const nonEligibleRow = {
      ...eligibleRow,
      id: '55555555-5555-5555-5555-555555555555',
      points: '-0.25',
      dispute_assignment_id: null,
    };
    const report: WorkforceReportData = {
      ...sampleReport,
      ledger: [eligibleRow, nonEligibleRow],
    };
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
        openWorkforceCheckinDispute: async () => ({ status: 'ok' }),
      }),
    );
    expect(html.match(/Dispute this entry/g)).toHaveLength(1);
    const ledgerHtml = html.slice(html.lastIndexOf('<tbody>'));
    const targetRow = [...ledgerHtml.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].find(
      ([, row]) => row?.includes('-0.50'),
    )?.[1];
    expect(targetRow).toBeDefined();
    expect(targetRow).not.toContain('checkin_delay');
    expect(targetRow).not.toContain(
      `<bdi dir="auto">${enMessages['workforce.report.ledger.reason.checkin_delay']}</bdi>`,
    );
    expect(targetRow).not.toContain(trainerId);
    expect(targetRow).not.toContain(eligibleRow.id);
    expect(targetRow).not.toContain(eligibleRow.dispute_assignment_id);
  });

  it('renders mobile-readable ledger table with ledgerTable and ledgerStaffCell classes', () => {
    const row = {
      id: '33333333-3333-3333-3333-333333333333',
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed Hassan',
      category: 'earned' as const,
      points: '10.00',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      reason_code: null,
      reason: 'Plan approved',
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: null,
      is_disputed: false,
    };
    const report: WorkforceReportData = {
      ...sampleReport,
      ledger: [row],
    };
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
      }),
    );
    // Ledger table must have the ledgerTable class for horizontal scrolling on mobile
    expect(html).toContain('_ledgerTable_');
    // Staff cell in ledger must have ledgerStaffCell class to prevent clipping
    expect(html).toContain('_ledgerStaffCell_');
  });

  it('renders dispute form in full-width row with colSpan and keeps action buttons at natural height', () => {
    const disputeEligibleRow = {
      id: '44444444-4444-4444-4444-444444444444',
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed',
      category: 'checkinDelay' as const,
      points: '-0.50',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      reason_code: 'checkin_delay',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: '55555555-5555-5555-5555-555555555555',
      is_disputed: false,
    };
    const report: WorkforceReportData = {
      ...sampleReport,
      ledger: [disputeEligibleRow],
    };
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
        openWorkforceCheckinDispute: async () => ({ status: 'ok' }),
      }),
    );
    // Action buttons must have rowAction class to enforce natural touch-target height
    expect(html).toContain('_rowAction_');
    // Dispute entry button must be rendered
    expect(html).toContain('Dispute this entry');
  });

  it('renders approved S73-PO-8 reason label when reason_code matches and leaves unapproved code unchanged', () => {
    const approvedCodeRow = {
      id: '11111111-1111-1111-1111-111111111111',
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed',
      category: 'poAdjustment' as const,
      points: '0.50',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      reason_code: 'follow_up_not_recorded',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: null,
      is_disputed: false,
    };
    const unapprovedCodeRow = {
      ...approvedCodeRow,
      id: '22222222-2222-2222-2222-222222222222',
      points: '-0.25',
      reason_code: 'checkin_delay',
    };
    const report: WorkforceReportData = {
      ...sampleReport,
      ledger: [approvedCodeRow, unapprovedCodeRow],
    };

    // EN check
    const enHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
      }),
    );
    expect(enHtml).toContain('Follow-up happened but was not recorded.');
    expect(enHtml).not.toContain('follow_up_not_recorded');
    // Unknown or mismatched codes never leak as raw codes.
    expect(enHtml).not.toContain('checkin_delay');

    // AR check
    const arHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'ar',
        messages: arMessages,
        currentMonth: '2026-11',
      }),
    );
    expect(arHtml).toContain('اتواصلت مع العميل بس المتابعة متسجلتش.');
    expect(arHtml).not.toContain('follow_up_not_recorded');
    expect(arHtml).not.toContain('checkin_delay');
  });

  it('renders approved automatic penalty reason labels in EN and AR without exposing raw codes', () => {
    const automaticRows = [
      {
        category: 'checkinDelay' as const,
        points: '-0.50',
        reason_code: 'checkin_delay',
        english: 'Check-in delay',
        arabic: 'تأخر التواصل',
      },
      {
        category: 'planDelay' as const,
        points: '-1.00',
        reason_code: 'plan_delay',
        english: 'Plan delay',
        arabic: 'تأخر الخطة',
      },
      {
        category: 'refundReversal' as const,
        points: '-1.00',
        reason_code: 'refund_reversal',
        english: 'Refund reversal',
        arabic: 'استرداد ملغي',
      },
    ];
    const ledger = automaticRows.map((row, index) => ({
      id: `${index}`,
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      reason: null,
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: null,
      is_disputed: false,
      ...row,
    }));
    const report: WorkforceReportData = { ...sampleReport, ledger };

    const enHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
      }),
    );
    const arHtml = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'ar',
        messages: arMessages,
        currentMonth: '2026-11',
      }),
    );

    for (const row of automaticRows) {
      expect(enHtml).toContain(row.english);
      expect(arHtml).toContain(row.arabic);
      expect(enHtml).not.toContain(row.reason_code);
      expect(arHtml).not.toContain(row.reason_code);
    }
  });

  it('keeps written notes and hides unknown ledger reason codes', () => {
    const rows = [
      {
        id: 'written',
        category: 'checkinDelay' as const,
        points: '-0.50',
        reason_code: 'checkin_delay',
        reason: 'Reviewed by the owner',
      },
      {
        id: 'unknown',
        category: 'poAdjustment' as const,
        points: '-0.25',
        reason_code: 'unapproved_internal_code',
        reason: null,
      },
    ].map((row) => ({
      staff_user_id: trainerId,
      staff_role: 'trainer' as const,
      staff_name: 'Coach Ahmed',
      effective_month: '2026-11-01',
      original_month: null,
      actor: null,
      recorded_at: '2026-11-08T10:00:00Z',
      operation: null,
      original_entry_id: null,
      original_entry_kind: null,
      dispute_assignment_id: null,
      is_disputed: false,
      ...row,
    }));
    const report: WorkforceReportData = { ...sampleReport, ledger: rows };
    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report,
        status: 'ok',
        locale: 'en',
        messages: enMessages,
        currentMonth: '2026-11',
      }),
    );

    expect(html).toContain('Reviewed by the owner');
    expect(html).not.toContain('unapproved_internal_code');
  });
});

describe('WorkforceReportPage server route', () => {
  const enMessages = getMessages('en');

  beforeEach(() => {
    mocks.actor.mockReset();
    mocks.cookies.mockReset();
    mocks.session.mockReset();
    mocks.from.mockReset();
    mocks.rpc.mockReset();

    mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
    mocks.from.mockReturnValue({
      select: () => ({
        order: () =>
          Promise.resolve({
            data: [{ id: wsId, name: 'Main Gym' }],
            error: null,
          }),
      }),
    });
    mocks.session.mockResolvedValue({
      from: mocks.from,
      rpc: mocks.rpc,
    });
  });

  it('denies trainer role with workforce.report.denied', async () => {
    mocks.actor.mockResolvedValue({
      userId: trainerId,
      role: 'trainer',
      activeWorkspaceIds: [wsId],
    });

    const page = await WorkforceReportPage({
      searchParams: Promise.resolve({ workspace: wsId }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain(enMessages['workforce.report.denied']);
  });

  it('denies workspace_owner role with workforce.report.denied', async () => {
    mocks.actor.mockResolvedValue({
      userId: 'wo-id',
      role: 'workspace_owner',
      activeWorkspaceIds: [wsId],
    });

    const page = await WorkforceReportPage({
      searchParams: Promise.resolve({ workspace: wsId }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain(enMessages['workforce.report.denied']);
  });

  it('denies sales role without exposing PO ledger actions', async () => {
    mocks.actor.mockResolvedValue({
      userId: salesId,
      role: 'sales',
      activeWorkspaceIds: [wsId],
    });

    const page = await WorkforceReportPage({
      searchParams: Promise.resolve({ workspace: wsId }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain(enMessages['workforce.report.denied']);
    expect(html).not.toContain(enMessages['workforce.report.dispute.action']);
  });

  it('allows platform_owner role and renders the report', async () => {
    mocks.actor.mockResolvedValue({
      userId: 'po-id',
      role: 'platform_owner',
      activeWorkspaceIds: [wsId],
    });
    mocks.rpc.mockImplementation((functionName: string) =>
      Promise.resolve({
        data: functionName === 'get_sales_funnel' ? [] : sampleReport,
        error: null,
      }),
    );

    const page = await WorkforceReportPage({
      searchParams: Promise.resolve({ workspace: wsId, month: '2026-11' }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Workforce report');
    expect(html).toContain('Coach Ahmed');
  });

  it('resolves a requested PO workspace beyond the first 1000 rows', async () => {
    const requestedWorkspaceId = '33333333-3333-3333-3333-333333333333';
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: requestedWorkspaceId, name: 'Workspace beyond row limit' },
      error: null,
    });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    mocks.actor.mockResolvedValue({
      userId: 'po-id',
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    mocks.from.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce({
          order: () =>
            Promise.resolve({
              data: [{ id: wsId, name: 'Main Gym' }],
              error: null,
            }),
        })
        .mockReturnValueOnce({ eq }),
    });
    mocks.rpc.mockImplementation((functionName: string) =>
      Promise.resolve({
        data: functionName === 'get_sales_funnel' ? [] : sampleReport,
        error: null,
      }),
    );

    const page = await WorkforceReportPage({
      searchParams: Promise.resolve({ workspace: requestedWorkspaceId }),
    });
    const html = renderToStaticMarkup(page);

    expect(eq).toHaveBeenCalledWith('id', requestedWorkspaceId);
    expect(html).toContain('Workforce report');
    expect(mocks.rpc).toHaveBeenCalledWith('p7_workforce_report', {
      p_workspace_id: requestedWorkspaceId,
      p_month: expect.stringMatching(/^\d{4}-\d{2}-01$/),
    });
  });

  it('WF-UUID-01: renders staff display names and no raw UUIDs in totals and sales tables (EN/AR)', () => {
    const uuidPattern =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    const testData: Array<{
      locale: 'en' | 'ar';
      trainerName: string;
      salesName: string;
    }> = [
      { locale: 'en', trainerName: 'Coach Ahmed', salesName: 'Sales Rep Sara' },
      { locale: 'ar', trainerName: 'كابتن أحمد', salesName: 'سارة مبيعات' },
    ];

    for (const { locale, trainerName, salesName } of testData) {
      const messages = getMessages(locale);
      const report: WorkforceReportData = {
        ...sampleReport,
        totals: [
          {
            staff_user_id: trainerId,
            role: 'trainer',
            display_name: trainerName,
            points: '5.00',
            is_negative: false,
          },
          {
            staff_user_id: salesId,
            role: 'sales',
            display_name: salesName,
            points: '8.00',
            is_negative: false,
          },
        ],
        trainers: [
          {
            staff_user_id: trainerId,
            role: 'trainer',
            display_name: trainerName,
            points: '5.00',
            is_negative: false,
          },
        ],
        sales: [
          {
            staff_user_id: salesId,
            role: 'sales',
            display_name: salesName,
            points: '8.00',
            is_negative: false,
          },
        ],
        ledger: [],
      };

      const html = renderToStaticMarkup(
        createElement(WorkforceReportView, {
          report,
          status: 'ok',
          locale,
          messages,
          currentMonth: '2026-11',
          salesFunnel: {
            status: 'ok',
            rows: [
              {
                month: '2026-11-01',
                sales_user_id: salesId,
                link_count: 5,
                registration_count: 3,
                approval_count: 2,
                first_payment_count: 2,
                acquisition_point_count: 2,
                acquisition_points: '2.00',
                refund_reversal_count: 0,
                refund_reversal_points: '0.00',
                point_deduction_count: 0,
                point_deduction_points: '0.00',
                po_adjustment_count: 0,
                po_adjustment_points: '0.00',
              },
            ],
          },
        }),
      );

      // Display names must be rendered
      expect(html).toContain(trainerName);
      expect(html).toContain(salesName);

      // Visible text in totals and sales tables must not contain raw UUID
      const visibleText = html.replace(/<[^>]+>/g, ' ');
      expect(visibleText).not.toMatch(uuidPattern);
    }
  });

  it('WF-UUID-01: renders no raw UUIDs in totals and sales tables when staff display name is null', () => {
    const uuidPattern =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    const reportWithoutNames: WorkforceReportData = {
      ...sampleReport,
      totals: [
        {
          staff_user_id: trainerId,
          role: 'trainer',
          display_name: null,
          points: '5.00',
          is_negative: false,
        },
        {
          staff_user_id: salesId,
          role: 'sales',
          display_name: null,
          points: '8.00',
          is_negative: false,
        },
      ],
      trainers: [
        {
          staff_user_id: trainerId,
          role: 'trainer',
          display_name: null,
          points: '5.00',
          is_negative: false,
        },
      ],
      sales: [
        {
          staff_user_id: salesId,
          role: 'sales',
          display_name: null,
          points: '8.00',
          is_negative: false,
        },
      ],
      ledger: [],
    };

    const html = renderToStaticMarkup(
      createElement(WorkforceReportView, {
        report: reportWithoutNames,
        status: 'ok',
        locale: 'en',
        messages: getMessages('en'),
        currentMonth: '2026-11',
        salesFunnel: {
          status: 'ok',
          rows: [
            {
              month: '2026-11-01',
              sales_user_id: salesId,
              link_count: 5,
              registration_count: 3,
              approval_count: 2,
              first_payment_count: 2,
              acquisition_point_count: 2,
              acquisition_points: '2.00',
              refund_reversal_count: 0,
              refund_reversal_points: '0.00',
              point_deduction_count: 0,
              point_deduction_points: '0.00',
              po_adjustment_count: 0,
              po_adjustment_points: '0.00',
            },
          ],
        },
      }),
    );

    // Visible text in rendered output must not contain raw UUID
    const visibleText = html.replace(/<[^>]+>/g, ' ');
    expect(visibleText).not.toMatch(uuidPattern);
  });
});
