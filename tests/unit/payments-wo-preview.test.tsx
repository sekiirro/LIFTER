// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerRow } from '../../lib/registration-approval/ledger';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const dialogs = vi.hoisted(() => ({ record: vi.fn(), approval: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/payments',
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../components/payments-wo/Records', () => ({
  Records: ({
    items,
    onRecord,
    onReview,
  }: {
    items: { key: string; row: { name: string } }[];
    onRecord: (item: never) => void;
    onReview: (item: never) => void;
  }) => (
    <div>
      {items.map((item) => (
        <div key={item.key}>
          <span>{item.row.name}</span>
          <button type="button" onClick={() => onRecord(item as never)}>
            Record {item.row.name}
          </button>
          <button type="button" onClick={() => onReview(item as never)}>
            Review {item.row.name}
          </button>
        </div>
      ))}
    </div>
  ),
}));
vi.mock('../../components/payments-wo/RecordDialog', () => ({
  RecordDialog: (props: unknown) => {
    dialogs.record(props);
    return <div data-testid="record-dialog" />;
  },
}));
vi.mock('../../components/approvals/inbox/RegistrationModal', () => ({
  RegistrationModal: (props: unknown) => {
    dialogs.approval(props);
    return <div data-testid="approval-dialog" />;
  },
}));

import { PaymentsBoard } from '../../components/payments-wo/PaymentsBoard';
import { LocaleProvider } from '../../lib/i18n/LocaleProvider';

const approvedRow: LedgerRow = {
  client_id: '10000000-0000-4000-8000-000000000001',
  subscription_id: '50000000-0000-4000-8000-000000000001',
  name: 'Mariam Adel',
  approval_state: 'approved',
  registered_at: '2026-11-01T10:00:00Z',
  package_name: 'Strength · 12 weeks',
  price_minor: '125000',
  currency: 'EGP',
  obligations: [
    {
      obligation_id: 'demo-obligation',
      seq: 1,
      amount_minor: '125000',
      currency: 'EGP',
      due_on: '2026-12-20',
      paid: false,
      collected_on: null,
      revision: 0,
      tail_event_id: null,
      refunded_minor: '0',
      cancelled: false,
      payable: true,
    },
  ],
  events: [],
};
const pendingRow: LedgerRow = {
  ...approvedRow,
  client_id: '10000000-0000-4000-8000-000000000002',
  subscription_id: null,
  name: 'Nour Hassan',
  approval_state: 'pending-approval',
  obligations: [],
};

let root: Root;
let host: HTMLDivElement;

async function mount(preview: boolean) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider initialLocale="en">
        <PaymentsBoard
          today="2026-12-15"
          rows={[approvedRow, pendingRow]}
          workspaces={[
            { id: '00000000-0000-4000-8000-0000000000a1', name: 'Demo Studio' },
          ]}
          workspaceId="00000000-0000-4000-8000-0000000000a1"
          initialTab="all"
          locale="en"
          preview={preview}
        />
      </LocaleProvider>,
    );
  });
}

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  router.push.mockClear();
  router.refresh.mockClear();
  dialogs.record.mockClear();
  dialogs.approval.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host.remove();
});

const click = async (name: string) => {
  const button = [...host.querySelectorAll('button')].find((node) =>
    node.textContent?.includes(name),
  );
  await act(async () => button?.click());
};

describe('PaymentsBoard preview mode', () => {
  it('renders synthetic rows and keeps record/review actions inert', async () => {
    await mount(true);
    expect(host.textContent).toContain('Mariam Adel');
    expect(host.textContent).toContain('Nour Hassan');
    await click('Record Mariam');
    await click('Review Nour');
    expect(dialogs.record).not.toHaveBeenCalled();
    expect(dialogs.approval).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('keeps real mode interactive when preview is off', async () => {
    await mount(false);
    await click('Record Mariam');
    expect(host.querySelector('[data-testid="record-dialog"]')).not.toBeNull();
    expect(dialogs.record).toHaveBeenCalledOnce();
  });
});
