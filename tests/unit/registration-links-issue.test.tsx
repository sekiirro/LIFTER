// @vitest-environment happy-dom
// Behaviour of the link confirmation dialog: payment terms, permission,
// one request per confirmation and failure handling.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('server-only', () => ({}));
const actions = vi.hoisted(() => ({ issue: vi.fn() }));
vi.mock('../../app/(app)/registration-links/actions', () => ({
  issueRegistrationLinkAction: actions.issue,
}));
import { IssueDialog } from '../../components/registration-links/IssueDialog';
import { getMessages } from '../../lib/i18n';

const m = getMessages('en');
const ws = '00000000-0000-0000-0000-000000000001';
const versionId = '00000000-0000-0000-0000-000000000002';
const url = 'https://example.test/register/' + 'A'.repeat(43);
const offer = {
  versionId,
  nameEn: 'Plan',
  nameAr: 'Plan',
  market: 'Egypt',
  tier: { ar: 'جولد', en: 'Gold' },
  tierRank: 2 as const,
  durationDays: 30,
  priceMinor: '1200',
  currency: 'EGP',
  commissionBp: null,
};
let host: HTMLDivElement, root: Root;
const spies = { onClose: vi.fn(), onIssued: vi.fn(), onOutdated: vi.fn() };

async function mount(canSchedule = true) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      createElement(IssueDialog, {
        workspaceId: ws,
        offers: [offer],
        issuedRow: undefined,
        now: Date.now(),
        stamp: String,
        canSchedule,
        locale: 'en',
        ...spies,
      }),
    );
  });
}
const inputs = () => [...host.querySelectorAll('input')];
async function set(el: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      'value',
    )!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true,
      }),
    );
  });
}
const mode = (value: 'split' | 'custom') =>
  click(button(m[value === 'split' ? 's93.rl.paySplit' : 's93.rl.payCustom']));
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === label,
  )!;
const create = () => button(m['s93.rl.confirm']);
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
};
const sent = () => actions.issue.mock.calls[0]![0];

beforeEach(() => {
  vi.resetAllMocks();
  actions.issue.mockResolvedValue({
    status: 'ok',
    linkId: versionId,
    link: url,
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('hides payment editing without the permission and issues full price', async () => {
  await mount(false);
  expect(host.querySelector('select')).toBeNull();
  expect(inputs()).toHaveLength(0);
  await click(create());
  expect(sent()).toMatchObject({
    workspaceId: ws,
    packageVersionId: versionId,
    installments: null,
  });
  expect(sent().requestKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(spies.onIssued).toHaveBeenCalledExactlyOnceWith(versionId);
});
it('derives the exact remainder and the 30-day offset for a split', async () => {
  await mount();
  await mode('split');
  await set(inputs()[0]!, '4');
  await click(create());
  expect(sent().paymentTerms).toEqual({
    upfrontAmountMinor: '400',
    totalPaymentCount: 2,
    installments: [
      { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
      { seq: 2, amountMinor: '800', dueOffsetDays: 30 },
    ],
  });
});
it('requires the full-payment choice for a full-price upfront', async () => {
  await mount();
  await mode('split');
  await set(inputs()[0]!, '12.00');
  await click(create());
  expect(actions.issue).not.toHaveBeenCalled();
});
it.each(['', '0', '12.01', '4.001', 'abc'])(
  'blocks the upfront amount %j',
  async (value) => {
    await mount();
    await mode('split');
    await set(inputs()[0]!, value);
    await click(create());
    expect(actions.issue).not.toHaveBeenCalled();
  },
);
it('validates sum and order of custom installments before issuing', async () => {
  await mount();
  await mode('custom');
  await set(inputs()[0]!, '4');
  await click(create());
  await set(inputs()[2]!, '8');
  await set(inputs()[3]!, '0');
  await click(create());
  expect(host.textContent).toContain(m['s93.rl.errOrder']);
  await set(inputs()[3]!, '45');
  await set(inputs()[2]!, '7.99');
  await click(create());
  expect(host.textContent).toContain(m['s93.rl.errSum']);
  await set(inputs()[2]!, '8');
  await click(create());
  expect(sent().paymentTerms.installments).toEqual([
    { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
    { seq: 2, amountMinor: '800', dueOffsetDays: 45 },
  ]);
});
it('removes a row without rewriting the others', async () => {
  await mount();
  await mode('custom');
  await set(inputs()[0]!, '4');
  await click(button(m['s93.rl.add']));
  await click(button(`${m['s93.rl.remove']} 3`));
  expect(inputs().map((i) => i.value)).toEqual(['4', '0', '', '']);
  expect(inputs()[1]?.disabled).toBe(true);
});
it('sends one request for repeated clicks', async () => {
  let resolve!: (v: unknown) => void;
  actions.issue.mockReturnValue(new Promise((d) => (resolve = d)));
  await mount();
  const target = create();
  await click(target);
  await click(target);
  expect(actions.issue).toHaveBeenCalledTimes(1);
  expect(target.getAttribute('aria-busy')).toBe('true');
  await act(async () =>
    resolve({ status: 'ok', linkId: versionId, link: url }),
  );
});
it('keeps the request key when retrying a failed request', async () => {
  actions.issue.mockRejectedValueOnce(new Error('private provider detail'));
  await mount();
  await click(create());
  expect(host.textContent).toContain(m['s93.rl.uncertain']);
  expect(host.textContent).not.toContain('private provider detail');
  await click(create());
  expect(actions.issue.mock.calls[1]![0].requestKey).toBe(sent().requestKey);
});
it.each([
  ['duplicate', 's93.rl.duplicate', 1],
  ['stale_terms', 'registration.stale_terms', 1],
  ['not_permitted', 'registration.not_permitted', 0],
  ['invalid_input', 'registration.invalid_input', 0],
] as const)('reports %s without a success', async (status, key, refreshes) => {
  actions.issue.mockResolvedValue({ status });
  await mount();
  await click(create());
  expect(host.querySelector('[role="alert"]')!.textContent).toBe(m[key]);
  expect(spies.onIssued).not.toHaveBeenCalled();
  expect(spies.onOutdated).toHaveBeenCalledTimes(refreshes);
});
it('cancels without issuing', async () => {
  await mount();
  await click(button(m['registration.close']));
  expect(actions.issue).not.toHaveBeenCalled();
  expect(spies.onClose).toHaveBeenCalled();
});
