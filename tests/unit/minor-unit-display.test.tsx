// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ApprovalQueue } from '../../components/registration-approval/ApprovalQueue';
import { PaymentQueue } from '../../components/registration-approval/PaymentQueue';
import { PaymentHistory } from '../../components/registration-approval/PaymentHistory';
import { PaymentConfirmation } from '../../components/registration-approval/PaymentConfirmation';
import { ApprovalReview } from '../../components/registration-approval/ApprovalReview';
import { RegistrationLinksManager } from '../../components/registration-links/RegistrationLinksManager';
import { IssueDialog } from '../../components/registration-links/IssueDialog';
import { PayrollManager } from '../../components/payroll/PayrollManager';
import { ToastProvider } from '../../components/ui/Toast';
import { getMessages } from '../../lib/i18n';

vi.mock('server-only', () => ({}));
vi.mock('../../app/(app)/registration-approvals/actions', () => ({
  approveRegistrationAction: vi.fn(),
  reconsiderRegistrationAction: vi.fn(),
  rejectRegistrationAction: vi.fn(),
  correctCollectionAction: vi.fn(),
  recordInstallmentAction: vi.fn(),
}));
vi.mock('../../app/(app)/registration-links/actions', () => ({
  issueRegistrationLinkAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const messages = getMessages('en');
const workspaceId = '00000000-0000-0000-0000-000000000001';
const subscriptionId = '00000000-0000-0000-0000-000000000003';
const clientId = '00000000-0000-0000-0000-000000000002';
const formatted = '1,500.00 EGP';
const markup = (element: React.ReactElement) => renderToStaticMarkup(element);
const expectation = (html: string) => {
  expect(html).toContain(formatted);
  expect(html).not.toContain('150000 EGP');
};

describe('minor-unit money display', () => {
  it('formats the payment queue price', () => {
    expectation(
      markup(
        createElement(PaymentQueue, {
          items: [
            {
              subscription_id: subscriptionId,
              client_id: clientId,
              name: 'Mina',
              package_name: 'Plan',
              approval_state: 'approved',
              payment_status: 'installment',
              price_minor: '150000',
              currency: 'EGP',
              unpaid_by_currency: [{ unpaid_minor: '150000', currency: 'EGP' }],
            },
          ],
          statusTotals: {
            all: 1,
            installment: 1,
            paid: 0,
            refunded: 0,
            notApproved: 0,
          },
          workspaceId,
          messages,
        }),
      ),
    );
  });
  it('formats the approval queue price', () => {
    expectation(
      markup(
        createElement(ApprovalQueue, {
          items: [
            {
              client_id: clientId,
              name: 'Mina',
              signup_time: '2026-10-02',
              approval_state: 'pending-approval',
              offer_version_label: 'Plan',
              price_minor: '150000',
              currency: 'EGP',
            },
          ],
          workspaceId,
          messages,
        }),
      ),
    );
  });
  it('formats payment history amounts', () => {
    const history = markup(
      createElement(PaymentHistory, {
        obligations: [
          {
            seq: 1,
            amount_minor: '150000',
            currency: 'EGP',
            due_on: null,
            paid: false,
            collected_on: null,
          },
        ],
        role: 'platform_owner',
        messages,
        locale: 'en',
        commissionEvents: [
          {
            installment_seq: 1,
            commission_minor: '150000',
            rate_bp: 1000,
            kind: 'collection',
          },
        ],
      }),
    );
    expectation(history);
    expect(history.match(/1,500\.00 EGP/g)?.length).toBe(2);
  });
  it('formats the payment confirmation amount', () => {
    expectation(
      markup(
        createElement(PaymentConfirmation, {
          amountMinor: '150000',
          currency: 'EGP',
          requestKey: '',
          onConfirm: vi.fn(),
          messages,
          locale: 'en',
        }),
      ),
    );
  });
  it('formats the read-only approval amount', () => {
    const item = {
      client_id: clientId,
      name: 'Mina',
      signup_time: '2026-10-02',
      approval_state: 'approved',
      offer_version_label: 'Plan',
      price_minor: '150000',
      currency: 'EGP',
      installments: [],
    };
    expectation(
      markup(
        createElement(ApprovalReview, {
          item,
          workspaceId,
          role: 'workspace_owner',
          messages,
          locale: 'en',
        }),
      ),
    );
  });
  const offer = {
    versionId: 'version',
    nameEn: 'Plan',
    nameAr: 'Plan',
    market: 'Egypt',
    tier: { ar: 'Tier', en: 'Tier' },
    tierRank: 1 as const,
    durationDays: 30,
    priceMinor: '150000',
    currency: 'EGP',
    commissionBp: null,
  };
  it('formats package and issued-link installment amounts', () => {
    const html = markup(
      createElement(RegistrationLinksManager, {
        workspaceId,
        workspaces: [{ id: workspaceId, name: 'Workspace' }],
        offers: [offer],
        initial: {
          now: '2026-01-01T00:00:00Z',
          total: 1,
          page: 1,
          pageSize: 12,
          counts: { all: 1, valid: 1, opened: 0, consumed: 0, expired: 0 },
          currencies: ['EGP'],
          durations: [30],
          items: [
            {
              id: 'link',
              package_version_id: 'version',
              name_en: 'Plan',
              name_ar: 'Plan',
              market: 'Egypt',
              tier_rank: 1,
              duration_days: 30,
              price_minor: '150000',
              currency: 'EGP',
              created_at: '2026-01-01T00:00:00Z',
              expires_at: '2026-01-02T00:00:00Z',
              valid_until: '2026-01-02T00:00:00Z',
              opened_at: null,
              consumed_at: null,
              status: 'valid',
              commission_rate_bp: null,
              installments: [],
            },
          ],
        },
        canSchedule: false,
        canSeeCommission: false,
        locale: 'en',
      }),
    );
    expect(html.match(/1,500\.00[\s\S]*?<em>EGP<\/em>/g)?.length).toBe(1);
    expect(html).not.toContain('150000 EGP');
  });
  it('formats total and price in the registration-link schedule preview', () => {
    const html = markup(
      createElement(IssueDialog, {
        workspaceId,
        offers: [offer],
        issuedRow: undefined,
        now: Date.now(),
        stamp: String,
        canSchedule: true,
        locale: 'en',
        onClose: vi.fn(),
        onIssued: vi.fn(),
        onOutdated: vi.fn(),
      }),
    );
    expect(html.match(/1,500\.00[\s\S]*?<em>EGP<\/em>/g)).toHaveLength(2);
    expect(html).not.toContain('150000');
  });
  it('formats payroll input and snapshot money displays', () => {
    const html = markup(
      <ToastProvider dismissLabel="Dismiss">
        <PayrollManager
          locale="en"
          messages={messages}
          initialEmployees={[
            { userId: clientId, displayName: 'Mina', role: 'trainer' },
          ]}
          initialMonth="2026-10"
          denied={false}
          initialPayrollMonth={{
            salary: null,
            inputs: [
              {
                id: 'input',
                category: 'incentive',
                amountMinor: '150000',
                currency: 'EGP',
                afterApproval: false,
              },
            ],
            snapshot: {
              id: 'snapshot',
              version: 1,
              amountMinor: '150000',
              currency: 'EGP',
            },
            approval: null,
          }}
        />
      </ToastProvider>,
    );
    expect(html).toContain('1,500.00 EGP');
    expect(html).not.toContain('1,500.00 EGP EGP');
  });
});
