// @vitest-environment happy-dom
// The page: one-time address, server-driven table, filters and permissions.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  LinkListData,
  ListedLink,
} from '../../lib/registration-links/list-model';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('server-only', () => ({}));
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav }));
const actions = vi.hoisted(() => ({ issue: vi.fn(), list: vi.fn() }));
vi.mock('../../app/(app)/registration-links/actions', () => ({
  issueRegistrationLinkAction: actions.issue,
  listRegistrationLinksAction: actions.list,
}));
import { RegistrationLinksManager } from '../../components/registration-links/RegistrationLinksManager';
import { getMessages } from '../../lib/i18n';

const m = getMessages('en');
const ws = '00000000-0000-0000-0000-000000000001';
const other = '00000000-0000-0000-0000-000000000002';
const url = 'https://example.test/register/' + 'A'.repeat(43);
const now = '2026-01-01T12:00:00Z';
const link = (id: string, over: Partial<ListedLink> = {}): ListedLink => ({
  id,
  package_version_id: 'v',
  name_en: 'Plan',
  name_ar: 'Plan',
  market: 'Egypt',
  tier_rank: 1,
  duration_days: 30,
  price_minor: '1200',
  currency: 'USD',
  created_at: '2026-01-01T00:00:00Z',
  expires_at: '2026-01-02T00:00:00Z',
  valid_until: '2026-01-02T00:00:00Z',
  opened_at: null,
  consumed_at: null,
  status: 'valid',
  commission_rate_bp: null,
  installments: [],
  ...over,
});
const page = (items: ListedLink[], total = items.length): LinkListData => ({
  now,
  total,
  page: 1,
  pageSize: 12,
  counts: { all: total, valid: total, opened: 0, consumed: 0, expired: 0 },
  currencies: ['USD'],
  durations: [30],
  items,
});
const offer = {
  versionId: 'v',
  nameEn: 'Plan',
  nameAr: 'Plan',
  market: 'Egypt',
  tier: { ar: 'سيلفر', en: 'Silver' },
  tierRank: 1 as const,
  durationDays: 30,
  priceMinor: '1200',
  currency: 'USD',
  commissionBp: null,
};
let host: HTMLDivElement, root: Root;
let clipboard: { writeText: ReturnType<typeof vi.fn> };

async function mount(
  initial: LinkListData,
  canSeeCommission = false,
  preview = false,
) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      createElement(RegistrationLinksManager, {
        workspaceId: ws,
        workspaces: [
          { id: ws, name: 'A' },
          { id: other, name: 'B' },
        ],
        offers: [offer],
        initial,
        canSchedule: true,
        canSeeCommission,
        locale: 'en',
        preview,
      }),
    );
  });
}
const all = (label: string) =>
  [...host.querySelectorAll('button')].filter(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === label,
  );
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
};
const tab = (name: string) =>
  [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) =>
    t.textContent!.startsWith(name),
  )!;
const address = () =>
  host.querySelector<HTMLTextAreaElement>('textarea[readonly]');
async function issueOne() {
  await click(all(m['s93.rl.new'])[0]!);
  await click(all(m['s93.rl.confirm'])[0]!);
}

beforeEach(() => {
  vi.resetAllMocks();
  clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
  Object.defineProperty(navigator, 'clipboard', {
    value: clipboard,
    configurable: true,
  });
  actions.issue.mockResolvedValue({ status: 'ok', linkId: 'new', link: url });
  actions.list.mockResolvedValue({
    status: 'ok',
    data: page([link('new'), link('old')]),
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('offers copy and open only for the link just issued, until dismissed', async () => {
  await mount(page([link('old')]));
  expect(address()).toBeNull();
  expect(all(m['registration.copy'])).toHaveLength(0);
  await issueOne();
  expect(address()!.value).toBe(url);
  expect(all(m['registration.copy'])).toHaveLength(1);
  await click(all(m['registration.copy'])[0]!);
  expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(url);
  expect(host.textContent).toContain(m['s93.rl.copied']);
  await click(all(m['s93.rl.done'])[0]!);
  expect(address()).toBeNull();
  expect(host.innerHTML).not.toContain(url);
  expect(all(m['registration.copy'])).toHaveLength(0);
});
it('selects the address when automatic copy fails', async () => {
  clipboard.writeText.mockRejectedValue(new Error('denied'));
  await mount(page([]));
  await issueOne();
  const select = vi.spyOn(address()!, 'select');
  await click(all(m['registration.copy'])[0]!);
  expect(select).toHaveBeenCalled();
  expect(host.textContent).toContain(m['s93.rl.copyFailed']);
});
it('drops the address when the workspace changes', async () => {
  await mount(page([]));
  await issueOne();
  const select = host.querySelector('select')!;
  await act(async () => {
    select.value = other;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(nav.push).toHaveBeenCalledExactlyOnceWith(
    `/registration-links?workspace=${other}`,
  );
  expect(address()).toBeNull();
});
it('shows schedule and commission only when provided', async () => {
  await mount(
    page([
      link('a', {
        commission_rate_bp: 1000,
        installments: [
          { seq: 1, amount_minor: '400', due_offset_days: 0 },
          { seq: 2, amount_minor: '800', due_offset_days: 30 },
        ],
      }),
    ]),
    true,
  );
  await click(host.querySelector<HTMLElement>('[data-link-id="a"]')!);
  expect(host.textContent).toContain('10.00%');
  expect(host.textContent).toContain('4.00 USD');
  expect(host.textContent).toContain('8.00 USD');
  await act(async () => root.unmount());
  host.remove();
  await mount(page([link('a')]));
  await click(host.querySelector<HTMLElement>('[data-link-id="a"]')!);
  expect(host.textContent).not.toContain(m['registration.rate']);
});
it('asks the server for page 1 of a status and ignores a late answer', async () => {
  let late!: (v: unknown) => void;
  actions.list.mockReturnValueOnce(new Promise((d) => (late = d)));
  actions.list.mockResolvedValueOnce({
    status: 'ok',
    data: page([link('second')]),
  });
  await mount(page([link('first')], 30));
  await click(tab(m['s93.rl.status.consumed']));
  await click(tab(m['s93.rl.status.expired']));
  expect(actions.list.mock.calls[1]![0]).toMatchObject({
    status: 'expired',
    page: 1,
    workspaceId: ws,
  });
  await act(async () => late({ status: 'ok', data: page([link('stale')]) }));
  expect(host.querySelector('[data-link-id="second"]')).not.toBeNull();
  expect(host.querySelector('[data-link-id="stale"]')).toBeNull();
});
it('pages on the server and offers a retry after a failure', async () => {
  actions.list.mockResolvedValueOnce({ status: 'unavailable' });
  await mount(page([link('a')], 30));
  await click(all(`${m['wo.page']} 2`)[0]!);
  expect(actions.list.mock.calls[0]![0]).toMatchObject({ page: 2 });
  expect(host.querySelector('[role="alert"]')!.textContent).toContain(
    m['registration.unavailable'],
  );
  await click(all(m['registration.reload'])[0]!);
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it('renders the real links list in preview without listing or issuing on clicks', async () => {
  const synthetic = page([
    link('demo-1'),
    link('demo-2', { status: 'opened' }),
  ]);
  await mount(synthetic, true, true);
  expect(host.querySelector('[data-link-id="demo-1"]')).not.toBeNull();
  expect(host.querySelector('[data-link-id="demo-2"]')).not.toBeNull();
  expect(all(m['s93.rl.new'])[0]?.disabled).toBe(true);
  await click(tab(m['s93.rl.status.consumed']));
  await click(host.querySelector('[data-link-id="demo-1"]')!);
  expect(actions.list).not.toHaveBeenCalled();
  expect(actions.issue).not.toHaveBeenCalled();
  expect(host.querySelector('dialog')).not.toBeNull();
  expect(host.textContent).toContain(m['s93.rl.details']);
});

it.each([
  ['E − 1 ms', -1, 'opened', true, false],
  ['E', 0, 'opened', false, true],
  ['G − 1 ms', 29 * 60_000 - 1, 'opened', false, true],
  ['G', 29 * 60_000, 'expired', false, false],
] as const)(
  'renders validity at %s',
  async (_, delta, status, ring, viewOnly) => {
    const expiry = Date.parse('2026-01-02T00:00:00Z');
    const opened = link('late-open', {
      opened_at: new Date(expiry - 60_000).toISOString(),
      valid_until: new Date(expiry + 29 * 60_000).toISOString(),
      status,
    });
    await mount({
      ...page([opened]),
      now: new Date(expiry + delta).toISOString(),
    });
    const row = host.querySelector('[data-link-id="late-open"]')!;
    expect(row.querySelector('svg circle') !== null).toBe(ring);
    expect(row.textContent?.includes(m['s93.rl.viewOnly'])).toBe(viewOnly);
  },
);
