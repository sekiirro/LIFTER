// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  approveRegistrationAction,
  registrationApprovalDetailAction,
  registrationApprovalInboxAction,
  rejectRegistrationAction,
} from '../../app/(app)/registration-approvals/actions';
import { RegistrationInbox } from '../../components/approvals/inbox/RegistrationInbox';
import { amountText } from '../../components/approvals/inbox/format';
import { COPY } from '../../components/approvals/studio/copy';
import { getMessages } from '../../lib/i18n';

vi.mock('../../app/(app)/registration-approvals/actions', () => ({
  approveRegistrationAction: vi.fn(),
  rejectRegistrationAction: vi.fn(),
  registrationApprovalDetailAction: vi.fn(),
  registrationApprovalInboxAction: vi.fn(),
}));

const WS = '00000000-0000-4000-8000-000000000001';
const ID = '00000000-0000-4000-8000-000000000101';
const m = getMessages('en');
const c = COPY.en;
const data = {
  status: 'ok' as const,
  page: 1,
  matched: 1,
  totals: { pending: 1, approved: 4, rejected: 2 },
  packages: ['Move Better'],
  currencies: ['EGP'],
  pending_first_payments: [{ currency: 'EGP', amount_minor: '42000' }],
  items: [
    {
      client_id: ID,
      name: 'Mona Adel',
      signup_time: '2026-01-01T10:00:00Z',
      approval_state: 'pending-approval',
      package_name: 'Move Better',
      first_amount_minor: '42000',
      currency: 'EGP',
    },
  ],
};
const detail = {
  client_id: ID,
  name: 'Mona Adel',
  signup_time: '2026-01-01T10:00:00Z',
  approval_state: 'pending-approval' as const,
  package_name: 'Move Better',
  price_minor: '84000',
  currency: 'EGP',
  installments: [
    { seq: 1, amount_minor: '42000', day_offset: 0 },
    { seq: 2, amount_minor: '42000', day_offset: 30 },
  ],
  receipt_date: null,
  subscription_id: null,
  has_record: true,
};

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
const view = () =>
  act(async () => {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(RegistrationInbox, {
        initialData: data,
        initialQuery: {
          workspaceId: WS,
          status: 'pending-approval',
          search: '',
          packageName: null,
          currency: null,
          sort: 'oldest',
          page: 1,
        },
        initialNow: Date.parse('2026-01-09T12:00:00Z'),
        messages: m,
        locale: 'en',
      }),
    );
  });
const all = (selector: string) =>
  Array.from(document.body.querySelectorAll<HTMLElement>(selector));
const button = (name: string | RegExp) => {
  const found = all('button').find((el) => {
    const label = el.getAttribute('aria-label') ?? el.textContent ?? '';
    return typeof name === 'string' ? label === name : name.test(label);
  });
  if (!found) throw new Error(`no button ${String(name)}`);
  return found as HTMLButtonElement;
};
const click = (el: HTMLElement) => act(async () => el.click());
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.mocked(registrationApprovalDetailAction).mockResolvedValue({
    status: 'ok',
    item: detail,
  });
  vi.mocked(registrationApprovalInboxAction).mockResolvedValue({
    ...data,
    items: [],
    matched: 0,
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const openReview = async () => {
  await click(all(`[data-open="${ID}"]`)[0]!);
};
const act_ = (name: 'approve' | 'reject') => all(`[data-act=${name}]`)[0]!;
const goButton = () => all('[role=dialog] .btn.go')[0] as HTMLButtonElement;
const chooseToday = () => click(all('[role=dialog] .qchip')[0]!);
const checkbox = () => document.querySelector<HTMLInputElement>('#ra-dConf')!;
const openApprove = async () => {
  await openReview();
  await click(act_('approve'));
};

describe('registration inbox', () => {
  it('formats minor units exactly', () => {
    expect(amountText('900719925474099301')).toBe('9,007,199,254,740,993.01');
  });

  it('shows server totals, separate currencies and the waiting time', async () => {
    data.pending_first_payments.push({ currency: 'USD', amount_minor: '1500' });
    await view();
    data.pending_first_payments.pop();
    expect(all('[role=tab]').map((t) => t.textContent)).toContain('Approved4');
    expect(all('.tot').map((t) => t.textContent)).toEqual([
      '420.00 EGP',
      '15.00 USD',
    ]);
    expect(text()).toContain('8 days');
    expect(all('[data-act]')).toHaveLength(0); // no row approve/reject
  });

  it('opens the dialog without approving and requires date and confirmation', async () => {
    await view();
    await openApprove();
    expect(checkbox().checked).toBe(false);
    expect(all('[role=dialog] .qchip[aria-pressed=true]')).toHaveLength(0);
    await click(checkbox());
    expect(goButton().getAttribute('aria-disabled')).toBe('true');
    await click(goButton());
    expect(approveRegistrationAction).not.toHaveBeenCalled();
    await chooseToday();
    expect(goButton().getAttribute('aria-disabled')).toBeNull();
    expect(approveRegistrationAction).not.toHaveBeenCalled();
  });

  it('keeps the approval action and its loading label available during submission', async () => {
    let finish!: (result: { status: 'unavailable' }) => void;
    vi.mocked(approveRegistrationAction).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await view();
    await openApprove();
    expect(all('[role=dialog] .dfield > .hint')).toHaveLength(0);
    await chooseToday();
    await click(checkbox());
    await click(goButton());

    expect(goButton().classList.contains('busy')).toBe(true);
    expect(goButton().getAttribute('aria-disabled')).toBe('true');
    expect(goButton().textContent).toContain(c.d_busyB);

    await act(async () => finish({ status: 'unavailable' }));
    expect(goButton().classList.contains('busy')).toBe(false);
  });

  it('keeps the entries after a failure and retries with the same request key', async () => {
    vi.mocked(approveRegistrationAction)
      .mockResolvedValueOnce({ status: 'unavailable' })
      .mockResolvedValueOnce({
        status: 'ok',
        receipt: { collected_on: '2026-01-09' },
      } as never);
    await view();
    await openApprove();
    await chooseToday();
    await click(checkbox());
    await click(goButton());
    expect(text()).toContain(c.f_uncertainT);
    expect(all('.succ')).toHaveLength(0);
    await click(goButton());
    expect(all('.succ h2')[0]?.textContent).toBe(c.s_title);
    const [first, second] = vi.mocked(approveRegistrationAction).mock.calls;
    expect(second![0]).toEqual(first![0]);
    expect(first![0]).toMatchObject({
      expectedAmountMinor: '42000',
      currency: 'EGP',
      collectedOn: '2026-01-09',
      paymentConfirmed: true,
    });
    await act(() => new Promise((done) => setTimeout(done, 350)));
    expect(registrationApprovalInboxAction).toHaveBeenCalled();
  });

  it('confirms a rejection first and keeping the registration changes nothing', async () => {
    await view();
    await openReview();
    await click(act_('reject'));
    expect(document.querySelector('[role=alertdialog] input')).toBeNull();
    await click(button(c.r_keep!));
    await act(() => new Promise((done) => setTimeout(done, 250)));
    expect(document.querySelector('[role=alertdialog]')).toBeNull();
    expect(rejectRegistrationAction).not.toHaveBeenCalled();
  });
});
