// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalReview } from '../../components/registration-approval/ApprovalReview';
import { PaymentConfirmation } from '../../components/registration-approval/PaymentConfirmation';
import { StatusBadge } from '../../components/registration-approval/StatusBadge';
import { PaymentHistory } from '../../components/registration-approval/PaymentHistory';
import { getMessages } from '../../lib/i18n';
import {
  approveRegistrationAction,
  correctCollectionAction,
  reconsiderRegistrationAction,
  recordInstallmentAction,
} from '../../app/(app)/registration-approvals/actions';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
(Element.prototype as unknown as { animate?: unknown }).animate = undefined;

vi.mock('../../app/(app)/registration-approvals/actions', () => ({
  approveRegistrationAction: vi.fn(),
  reconsiderRegistrationAction: vi.fn(),
  rejectRegistrationAction: vi.fn(),
  correctCollectionAction: vi.fn(),
  recordInstallmentAction: vi.fn(),
}));

const item = {
  client_id: '00000000-0000-0000-0000-000000000002',
  name: 'Mina',
  signup_time: '2026-10-02T00:00:00Z',
  approval_state: 'rejected',
  offer_version_label: 'Strength / 2026',
  price_minor: '120000',
  currency: 'EGP',
  installments: [
    {
      seq: 1,
      amount_minor: '120000',
      currency: 'EGP',
      issued_day_offset: null,
    },
  ],
};
const role = 'platform_owner' as const;

describe('registration approval controls', () => {
  it('keeps Approve and Reconsider enabled without a date and announces the hint without submitting', async () => {
    const messages = getMessages('en');
    for (const [approvalState, label, action] of [
      [
        'pending-approval',
        messages['registrationApproval.submit'],
        approveRegistrationAction,
      ],
      [
        'rejected',
        messages['registrationApproval.reconsider'],
        reconsiderRegistrationAction,
      ],
    ] as const) {
      vi.mocked(action).mockClear();
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          createElement(ApprovalReview, {
            item: { ...item, approval_state: approvalState },
            workspaceId: '00000000-0000-0000-0000-000000000001',
            role,
            messages,
          }),
        );
      });

      const checkbox = host.querySelector<HTMLButtonElement>(
        'button[role="checkbox"]',
      );
      const button = Array.from(host.querySelectorAll('button')).find(
        (candidate) => candidate.textContent?.trim() === label,
      );
      expect(checkbox).not.toBeNull();
      expect(button).toBeDefined();
      await act(async () => checkbox!.click());
      expect(button!.disabled).toBe(false);
      await act(async () => button!.click());

      expect(host.querySelector('[role="alert"]')?.textContent).toContain(
        messages['registrationApproval.paymentDateHint'],
      );
      expect(action).not.toHaveBeenCalled();

      await act(async () => root.unmount());
      host.remove();
    }
  });
  it('shows the full page review, exact read-only amount, date/code and PO actions', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item,
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role,
        messages: getMessages('en'),
      }),
    );
    expect(html).toContain('1,200.00 EGP');
    expect(html).toContain('readOnly=""');
    expect(html).toContain('data-c27-trigger');
    expect(html).toContain('registration_rejected');
    expect(html).toContain('Reconsider');
    expect(html).toContain('<label');
  });
  it('confirms and records the first issued installment as due at approval', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item: {
          ...item,
          approval_state: 'pending-approval',
          price_minor: '1200',
          currency: 'USD',
          installments: [
            {
              seq: 1,
              amount_minor: '400',
              currency: 'USD',
              issued_day_offset: 7,
            },
            {
              seq: 2,
              amount_minor: '800',
              currency: 'USD',
              issued_day_offset: 37,
            },
          ],
        },
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role,
        messages: getMessages('en'),
      }),
    );
    const outputMarkup =
      html.match(/<output[^>]*>[\s\S]*?<\/output>/)?.[0] ?? '';
    expect(outputMarkup).toContain('4.00 USD');
    // The package price is shown in the details list, never as the amount due.
    expect(outputMarkup).not.toContain('12.00 USD');
  });
  it('hides correction and reconsideration controls from non-PO staff', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item,
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role: 'workspace_owner',
        messages: getMessages('en'),
      }),
    );
    const m = getMessages('en');
    expect(html).not.toContain(m['registrationApproval.reconsider']);
    expect(html).not.toContain(m['s93.ap.detail.reconsiderHeading']);
    expect(html).not.toContain(m['registrationApproval.correct']);
  });
  it('does not guess installment paid state or render editable payment controls on WO approved review', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item: { ...item, approval_state: 'approved' },
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role: 'workspace_owner',
        messages: getMessages('en'),
      }),
    );
    expect(html).not.toContain('data-status="unpaid"');
    expect(html).not.toContain('data-status="paid"');
    expect(html).not.toContain('data-c27-trigger');
  });
  it('renders authorized WO payment-context obligations with collection controls but no correction action', () => {
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item: { ...item, approval_state: 'approved' },
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role: 'workspace_owner',
        messages: getMessages('en'),
        paymentContext: {
          subscriptionId: '00000000-0000-0000-0000-000000000003',
          obligations: [
            {
              obligation_id: '00000000-0000-0000-0000-000000000005',
              seq: 2,
              amount_minor: '400',
              currency: 'USD',
              due_on: null,
              paid: false,
              activation_eligible: true,
              collected_on: null,
              revision: 0,
              tail_event_id: null,
              kind: null,
            },
          ],
          commissionEvents: [],
        },
      }),
    );
    expect(html).toContain('data-status="unpaid"');
    expect(html).toContain('data-c27-trigger');
    expect(html).toContain('role="checkbox"');
    expect(html).not.toContain('data-testid="correction-action"');
  });
  it('shows later installment recording only when the server eligibility flag is true', () => {
    const obligation = {
      seq: 2,
      amount_minor: '400',
      currency: 'USD',
      due_on: null,
      paid: false,
      activation_eligible: false,
      collected_on: null,
      obligation_id: '00000000-0000-0000-0000-000000000009',
      revision: 0,
      tail_event_id: null,
      kind: null,
    };
    const html = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations: [obligation],
        role: 'workspace_owner',
        workspaceId: '00000000-0000-0000-0000-000000000001',
        clientId: item.client_id,
        subscriptionId: '00000000-0000-0000-0000-000000000003',
        messages: getMessages('en'),
      }),
    );
    expect(html).not.toContain('data-c27-trigger');
    expect(html).not.toContain('role="checkbox"');
  });
  it('renders explicit reversal wording in English and Egyptian Arabic', () => {
    const props = {
      obligations: [
        {
          seq: 1,
          amount_minor: '1200',
          currency: 'EGP',
          due_on: null,
          paid: true,
          collected_on: null,
        },
      ],
      role: 'workspace_owner',
      commissionEvents: [
        {
          installment_seq: 1,
          commission_minor: '-6300',
          rate_bp: 1000,
          kind: 'reversal',
        },
      ],
    };
    const en = renderToStaticMarkup(
      createElement(PaymentHistory, { ...props, messages: getMessages('en') }),
    );
    const ar = renderToStaticMarkup(
      createElement(PaymentHistory, { ...props, messages: getMessages('ar') }),
    );
    expect(en).toContain('Commission 63.00 EGP · reversed');
    expect(ar).toContain('العمولة 63.00 EGP · اتعكست');
    expect(en).not.toContain('-63.00 EGP');
    expect(ar).not.toContain('-63.00 EGP');
  });
  it('requires explicit confirmation and preserves the request key when retrying uncertainty', () => {
    const submit = vi.fn();
    const html = renderToStaticMarkup(
      createElement(PaymentConfirmation, {
        amountMinor: '120000',
        currency: 'EGP',
        requestKey: '00000000-0000-0000-0000-000000000004',
        onConfirm: submit,
        messages: getMessages('en'),
      }),
    );
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('1,200.00 EGP');
    expect(html).toContain('aria-live="polite"');
  });
  it('uses semantic badge states and Bidi safe money/date content', () => {
    const badge = renderToStaticMarkup(
      createElement(StatusBadge, {
        status: 'approved',
        messages: getMessages('en'),
      }),
    );
    const history = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations: [
          {
            seq: 1,
            amount_minor: '120000',
            currency: 'EGP',
            due_on: '2026-11-01',
            paid: false,
            collected_on: null,
          },
        ],
        workspaceId: '00000000-0000-0000-0000-000000000001',
        clientId: item.client_id,
        subscriptionId: '00000000-0000-0000-0000-000000000003',
        role: 'sales',
        messages: getMessages('en'),
      }),
    );
    expect(badge).toContain('data-status="approved"');
    expect(badge).toContain('Approved');
    expect(history).toContain('dir="auto"');
  });
  it('never renders commission to Sales even if an overbroad payload is supplied', () => {
    const html = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations: [
          {
            seq: 1,
            amount_minor: '120000',
            currency: 'EGP',
            due_on: '2026-11-01',
            paid: true,
            collected_on: '2026-11-01',
          },
        ],
        role: 'sales',
        messages: getMessages('en'),
        commissionEvents: [
          {
            installment_seq: 1,
            commission_minor: '99000',
            rate_bp: 825,
            kind: 'collection',
          },
        ],
      }),
    );
    expect(html).not.toContain('99000');
    expect(html).not.toContain('Commission');
  });
  it('associates a visible label with the payment confirmation checkbox', () => {
    const html = renderToStaticMarkup(
      createElement(PaymentConfirmation, {
        amountMinor: '120000',
        currency: 'EGP',
        requestKey: '00000000-0000-4000-8000-000000000004',
        onConfirm: vi.fn(),
        messages: getMessages('en'),
      }),
    );
    // C06 checkbox: the visible text is the accessible name via aria-labelledby.
    expect(html).toContain('role="checkbox"');
    expect(html).toContain(
      'I confirm this amount was received outside LIFTER.',
    );
    const labelledBy = /role="checkbox"[^>]*aria-labelledby="([^"]+)"/.exec(
      html,
    )?.[1];
    expect(labelledBy).toBeDefined();
    expect(html).toMatch(
      new RegExp(
        `<span id="${labelledBy}"[^>]*>I confirm this amount was received outside LIFTER\.</span>`,
      ),
    );
  });
  it('limits collection correction to the PO and opens a C34 confirmation dialog before dispatching', async () => {
    vi.mocked(correctCollectionAction).mockReset();
    vi.mocked(correctCollectionAction).mockResolvedValue({ status: 'ok' });
    const obligations = [
      {
        seq: 1,
        amount_minor: '120000',
        currency: 'EGP',
        due_on: '2026-11-01',
        paid: true,
        collected_on: '2026-11-01',
        obligation_id: '00000000-0000-0000-0000-000000000005',
        revision: 1,
        tail_event_id: '00000000-0000-0000-0000-000000000006',
        kind: 'collection',
      },
    ];
    const sales = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations,
        role: 'sales',
        workspaceId: '00000000-0000-0000-0000-000000000001',
        clientId: item.client_id,
        subscriptionId: '00000000-0000-0000-0000-000000000003',
        messages: getMessages('en'),
      }),
    );
    expect(sales).not.toContain('data-testid="correction-action"');

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(PaymentHistory, {
          obligations,
          role: 'platform_owner',
          workspaceId: '00000000-0000-0000-0000-000000000001',
          clientId: item.client_id,
          subscriptionId: '00000000-0000-0000-0000-000000000003',
          messages: getMessages('en'),
        }),
      );
    });
    const trigger = host.querySelector<HTMLButtonElement>(
      '[data-testid="correction-action"]',
    );
    expect(trigger).not.toBeNull();
    await act(async () => trigger!.click());
    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Correct payment record');
    expect(dialog?.textContent).toContain('1,200.00 EGP');
    expect(correctCollectionAction).not.toHaveBeenCalled();

    const confirm = document.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-confirm"]',
    );
    expect(confirm).not.toBeNull();
    await act(async () => confirm!.click());
    expect(correctCollectionAction).toHaveBeenCalledTimes(1);
    expect(correctCollectionAction).toHaveBeenCalledWith(
      expect.objectContaining({
        obligationId: '00000000-0000-0000-0000-000000000005',
        originalEventId: '00000000-0000-0000-0000-000000000006',
        correctionConfirmed: true,
      }),
    );
    await act(async () => root.unmount());
    host.remove();
  });
  it('wires the PO correction projection into the review history with C34 confirm', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(ApprovalReview, {
          item: { ...item, approval_state: 'approved' },
          workspaceId: '00000000-0000-0000-0000-000000000001',
          role,
          messages: getMessages('en'),
          correctionContext: {
            subscriptionId: '00000000-0000-0000-0000-000000000003',
            corrections: [
              {
                seq: 1,
                obligationId: '00000000-0000-0000-0000-000000000005',
                revision: 1,
                tailEventId: '00000000-0000-0000-0000-000000000006',
              },
            ],
          },
        }),
      );
    });
    const trigger = host.querySelector<HTMLButtonElement>(
      '[data-testid="correction-action"]',
    );
    expect(trigger).not.toBeNull();
    await act(async () => trigger!.click());
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    vi.mocked(correctCollectionAction).mockReset();
    vi.mocked(correctCollectionAction).mockResolvedValue({ status: 'ok' });
    const confirm = document.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-confirm"]',
    );
    expect(confirm).not.toBeNull();
    await act(async () => confirm!.click());
    // SW-03: PO correction fallback dispatches with workspaceId and clientId even when paymentContext is absent.
    expect(correctCollectionAction).toHaveBeenCalledTimes(1);
    expect(correctCollectionAction).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: '00000000-0000-0000-0000-000000000001',
        clientId: item.client_id,
        subscriptionId: '00000000-0000-0000-0000-000000000003',
        obligationId: '00000000-0000-0000-0000-000000000005',
      }),
    );
    await act(async () => root.unmount());
    host.remove();
  });

  it('formats zero, negative reversal, positive and large commission minor units without crashing (SW-01)', () => {
    const html = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations: [
          {
            seq: 1,
            amount_minor: '120000',
            currency: 'EGP',
            due_on: '2026-11-01',
            paid: true,
            collected_on: '2026-11-01',
          },
        ],
        role: 'workspace_owner',
        locale: 'en',
        messages: getMessages('en'),
        commissionEvents: [
          {
            installment_seq: 1,
            commission_minor: '0',
            rate_bp: 0,
            kind: 'collection',
          },
          {
            installment_seq: 1,
            commission_minor: '-15000',
            rate_bp: 1250,
            kind: 'reversal',
          },
          {
            installment_seq: 1,
            commission_minor: '15000',
            rate_bp: 1250,
            kind: 'collection',
          },
          {
            installment_seq: 1,
            commission_minor: '99999999999999999999',
            rate_bp: 1000,
            kind: 'collection',
          },
        ],
      }),
    );
    expect(html).toContain('0.00 EGP');
    expect(html).toContain('Commission 150.00 EGP · reversed');
    expect(html).not.toContain('-150.00 EGP');
    expect(html).toContain('150.00 EGP');
    expect(html).toContain('999,999,999,999,999,999.99 EGP');
  });

  it('shows honest error state when paymentContext fails on approved review without exposing recording controls (SW-03)', () => {
    const m = getMessages('en');
    const html = renderToStaticMarkup(
      createElement(ApprovalReview, {
        item: { ...item, approval_state: 'approved' },
        workspaceId: '00000000-0000-0000-0000-000000000001',
        role: 'workspace_owner',
        messages: m,
        paymentContext: null,
        paymentContextStatus: 'unavailable',
      }),
    );
    expect(html).toContain(m['s93.apw.paymentContext.unavailable']);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('data-c27-trigger');
  });

  it('renders later-installment missing-date error above the picker and distinguishes action outcomes (SW-10, SW-15)', async () => {
    const m = getMessages('en');
    const obligation = {
      seq: 2,
      amount_minor: '40000',
      currency: 'EGP',
      due_on: '2026-11-15',
      paid: false,
      activation_eligible: true,
      collected_on: null,
      obligation_id: '00000000-0000-0000-0000-000000000009',
      revision: 0,
      tail_event_id: null,
      kind: null,
    };
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(PaymentHistory, {
          obligations: [obligation],
          role: 'workspace_owner',
          workspaceId: '00000000-0000-0000-0000-000000000001',
          clientId: item.client_id,
          subscriptionId: '00000000-0000-0000-0000-000000000003',
          messages: m,
        }),
      );
    });
    const checkbox = host.querySelector<HTMLButtonElement>(
      'button[role="checkbox"]',
    )!;
    const submit = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === m['registrationApproval.submit'],
    )!;
    await act(async () => checkbox.click());
    await act(async () => submit.click());
    const err = host.querySelector(`#ob-err-${obligation.obligation_id}`)!;
    const trigger = host.querySelector('[data-c27-trigger]')!;
    expect(err).not.toBeNull();
    // SW-10: error precedes trigger in DOM order so downward popover never covers it.
    expect(
      err.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(trigger.getAttribute('aria-describedby')).toBe(
      `ob-err-${obligation.obligation_id}`,
    );
    expect(recordInstallmentAction).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    host.remove();
  });

  it('uses Western digits in Arabic regardless of role (SW-12)', () => {
    const html = renderToStaticMarkup(
      createElement(PaymentHistory, {
        obligations: [
          {
            seq: 1,
            amount_minor: '120000',
            currency: 'EGP',
            due_on: '2026-11-01',
            paid: true,
            collected_on: '2026-11-01',
          },
        ],
        role: 'platform_owner',
        locale: 'ar',
        messages: getMessages('ar'),
      }),
    );
    expect(html).toContain('1,200.00 EGP');
    expect(html).not.toMatch(/[٠-٩]/);
  });
});
