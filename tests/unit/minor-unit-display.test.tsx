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
import { RegistrationLinkDialog } from '../../components/registration-links/RegistrationLinkDialog';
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
              approval_state: 'approved',
              price_minor: '150000',
              currency: 'EGP',
              unpaid_by_currency: [{ unpaid_minor: '150000', currency: 'EGP' }],
            },
          ],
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
          { installment_seq: 1, commission_minor: '150000', rate_bp: 1000 },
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
  it('formats package and issued-link installment amounts', () => {
    const version = {
      workspace_id: workspaceId,
      id: 'version',
      offer_id: 'offer',
      version: 1,
      market: 'Egypt',
      type: 'Year-round',
      name_ar: 'Plan',
      name_en: 'Plan',
      price_minor: '150000',
      currency: 'EGP',
      duration_days: 30,
      duration_months: 1,
      published_at: '2026-01-01T00:00:00Z',
      published_by: 'actor',
      tier_rank: 1 as const,
    };
    const html = markup(
      createElement(RegistrationLinksManager, {
        workspaceId,
        workspaces: [{ id: workspaceId, name: 'Workspace' }],
        data: {
          status: 'ok',
          offers: [version],
          links: [
            {
              workspace_id: workspaceId,
              id: 'link',
              package_version_id: 'version',
              created_by: 'actor',
              created_at: '2026-01-01T00:00:00Z',
              expires_at: '2026-02-01T00:00:00Z',
              opened_at: null,
              consumed_at: null,
              price_minor: '150000',
              currency: 'EGP',
              duration_days: 30,
              duration_months: 1,
              status: 'valid',
            },
          ],
          installments: [
            {
              workspace_id: workspaceId,
              link_id: 'link',
              seq: 1,
              amount_minor: '150000',
              due_offset_days: 0,
            },
          ],
        },
        canSchedule: false,
        locale: 'en',
      }),
    );
    expect(html.match(/1,500\.00 EGP/g)?.length).toBe(3);
    expect(html).not.toContain('150000 EGP');
  });
  it('formats total and price in the registration-link schedule preview', () => {
    expectation(
      markup(
        createElement(RegistrationLinkDialog, {
          workspaceId,
          versionId: 'version',
          tierLabel: 'Tier',
          priceMinor: '150000',
          currency: 'EGP',
          canSchedule: true,
          locale: 'en',
          onClose: vi.fn(),
        }),
      ),
    );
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
