import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../app/(app)/(gated)/registration-approvals/page';
import Review from '../../app/(app)/(gated)/registration-approvals/[clientId]/page';
import PaymentPage from '../../app/(app)/(gated)/(finance)/payments/page';
import PaymentDetail from '../../app/(app)/(gated)/(finance)/payments/[subscriptionId]/page';
import Loading from '../../app/(app)/(gated)/registration-approvals/loading';
import PaymentLoading from '../../app/(app)/(gated)/(finance)/payments/loading';
import ClientStatusLoading from '../../app/(client)/account/status/loading';
import ErrorPage from '../../app/(app)/(gated)/registration-approvals/error';

const mock = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  notFound: vi.fn(),
  cachedActor: vi.fn(),
  registrations: vi.fn(),
  review: vi.fn(),
  approvalInbox: vi.fn(),
  approvalReview: vi.fn(),
  paymentQueue: vi.fn(),
  paymentsLedger: vi.fn(),
  paymentStatus: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  requireActor: mock.actor,
  getCachedActor: mock.cachedActor,
}));
vi.mock('../../lib/platform-owner/registration-approvals.server', () => ({
  readRegistrations: mock.registrations,
  readReview: mock.review,
}));
// The Arrival: the Platform Owner's page.
vi.mock('../../components/po/approvals/LiveApprovals', () => ({
  LiveApprovals: (props: { ws: string; find: string | null }) =>
    createElement('div', {
      'data-testid': 'arrival',
      'data-workspace': props.ws,
      'data-find': props.find ?? '',
    }),
}));
vi.mock('../../components/po/approval-detail/LiveReview', () => ({
  LiveReview: (props: { ws: string; story: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'po-review', 'data-workspace': props.ws },
      JSON.stringify(props.story),
    ),
}));
vi.mock('../../components/po/approvals/Arrival', () => ({
  OpeningApprovals: () => createElement('div', { 'data-testid': 'opening' }),
}));
vi.mock('next/headers', () => ({ cookies: mock.cookies }));
vi.mock('next/navigation', () => ({
  notFound: mock.notFound,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mock.session,
}));
vi.mock('../../lib/registration-approval/read', () => ({
  readRegistrationApprovalInbox: mock.approvalInbox,
  readRegistrationApprovalReview: mock.approvalReview,
  readWorkspacePaymentQueue: mock.paymentQueue,
  readWorkspacePaymentsLedgerPage: mock.paymentsLedger,
  readSubscriptionPaymentStatus: mock.paymentStatus,
}));
vi.mock('../../components/approvals/inbox/RegistrationInbox', () => ({
  RegistrationInbox: (props: { initialData: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'approval-queue' },
      JSON.stringify(props.initialData),
    ),
}));
vi.mock('../../components/registration-approval/ApprovalReview', () => ({
  ApprovalReview: (props: { item: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'approval-review' },
      JSON.stringify(props.item),
    ),
}));
// P9-2 (prompt3): owners and the Platform Owner get the workspace payments ledger board.
vi.mock('../../components/payments-wo/PaymentsBoard', () => ({
  PaymentsBoard: (props: {
    workspaceId: string;
    workspaces: unknown[];
    rows: unknown[];
  }) =>
    createElement('div', {
      'data-testid': 'payments-board',
      'data-workspace': props.workspaceId,
      'data-workspaces': String(props.workspaces.length),
      'data-rows': String(props.rows.length),
    }),
}));
vi.mock('../../components/registration-approval/PaymentQueue', () => ({
  PaymentQueue: (props: { items: unknown[] }) =>
    createElement(
      'div',
      { 'data-testid': 'payment-queue' },
      JSON.stringify(props.items),
    ),
}));
vi.mock('../../components/registration-approval/PaymentHistory', () => ({
  PaymentHistory: (props: { obligations: unknown[] }) =>
    createElement(
      'div',
      { 'data-testid': 'payment-history' },
      JSON.stringify(props.obligations),
    ),
}));
import { getMessages } from '../../lib/i18n';

const workspace = '00000000-0000-0000-0000-000000000001';
const client = '00000000-0000-0000-0000-000000000002';
const subscription = '00000000-0000-0000-0000-000000000003';
const defaultQuery = {
  workspaceId: workspace,
  status: 'pending-approval',
  search: '',
  packageName: null,
  currency: null,
  sort: 'oldest', // Pending default: waiting longest.
  page: 1,
};
const pending = {
  status: 'ok',
  totals: { pending: 1, approved: 0, rejected: 0 },
  items: [
    { client_id: client, name: 'Mina', price_minor: '120000', currency: 'EGP' },
  ],
};

const asPlatformOwner = () =>
  mock.actor.mockResolvedValue({
    userId: client,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  });
const asWorkspaceOwner = () =>
  mock.actor.mockResolvedValue({
    userId: client,
    role: 'workspace_owner',
    activeWorkspaceIds: [workspace],
  });

beforeEach(() => {
  vi.resetAllMocks();
  asPlatformOwner();
  mock.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mock.notFound.mockImplementation(() => {
    throw new Error('404');
  });
  mock.session.mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: workspace },
            error: null,
          }),
        }),
        order: () => ({
          in: async () => ({
            data: [{ id: workspace, name: 'Studio' }],
            error: null,
          }),
          then: (
            resolve: (value: {
              data: { id: string; name: string }[];
              error: null;
            }) => void,
          ) =>
            resolve({ data: [{ id: workspace, name: 'Studio' }], error: null }),
        }),
      }),
    }),
  });
  mock.approvalInbox.mockResolvedValue({ ...pending, page: 1 });
  mock.approvalReview.mockResolvedValue({
    status: 'ok',
    item: {
      ...pending.items[0],
      installments: [{ seq: 1, amount_minor: '120000', currency: 'EGP' }],
    },
  });
  mock.paymentQueue.mockResolvedValue({ status: 'ok', items: [] });
  mock.paymentStatus.mockResolvedValue({ status: 'ok', obligations: [] });
});

describe('registration approval and payment pages', () => {
  it('renders scoped queue and full review with read-only exact amount and explicit confirmation', async () => {
    asWorkspaceOwner();
    const queue = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace }) }),
    );
    expect(queue).toContain('data-testid="approval-queue"');
    expect(mock.approvalInbox).toHaveBeenCalledWith(defaultQuery);
    mock.session.mockClear();
    const review = renderToStaticMarkup(
      await Review({
        params: Promise.resolve({ clientId: client }),
        searchParams: Promise.resolve({ workspace }),
      }),
    );
    expect(review).toContain('data-testid="approval-review"');
    expect(review).toContain('120000');
    const membershipOrder = mock.session.mock.invocationCallOrder[0];
    const reviewOrder = mock.approvalReview.mock.invocationCallOrder[0];
    expect(membershipOrder).toBeDefined();
    expect(reviewOrder).toBeDefined();
    expect(membershipOrder!).toBeLessThan(reviewOrder!);
    expect(mock.review).not.toHaveBeenCalled();
  });
  it('gives the Platform Owner their own review, and never reads the Workspace Owner’s', async () => {
    const open = () =>
      Review({
        params: Promise.resolve({ clientId: client }),
        searchParams: Promise.resolve({ workspace }),
      });
    mock.review.mockResolvedValue({ id: client });
    const html = renderToStaticMarkup(await open());
    expect(html).toContain('data-testid="po-review"');
    expect(html).toContain(`data-workspace="${workspace}"`);
    expect(html).toContain(client);
    expect(mock.review).toHaveBeenCalledExactlyOnceWith(workspace, client);
    expect(mock.approvalReview).not.toHaveBeenCalled();
    // Nobody there is a 404; a read that failed is not, so the page can offer another try.
    mock.review.mockResolvedValue('missing');
    await expect(open()).rejects.toThrow('404');
    mock.review.mockResolvedValue(null);
    expect(renderToStaticMarkup(await open())).toContain('null');
  });
  it('passes validated inbox filters through and keeps workspace selection', async () => {
    const cursor = '00000000-0000-4000-8000-000000000004';
    mock.paymentQueue.mockResolvedValue({
      status: 'ok',
      items: [],
      next_cursor: cursor,
    });
    asWorkspaceOwner();
    const approvals = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace }) }),
    );
    // The workspace comes from the shell's own switcher, so the
    // page has no second in-page workspace picker; the inbox still reads the selected workspace.
    expect(approvals).toContain('data-testid="approval-queue"');
    expect(approvals).not.toContain(getMessages('en')['packages.select']);
    expect(mock.approvalInbox).toHaveBeenCalledWith(defaultQuery);

    await Page({
      searchParams: Promise.resolve({
        workspace,
        tab: 'approved',
        q: 'mona',
        currency: 'USD',
        sort: 'payment_low',
        page: '3',
      }),
    });
    expect(mock.approvalInbox).toHaveBeenLastCalledWith({
      ...defaultQuery,
      status: 'approved',
      search: 'mona',
      currency: 'USD',
      sort: 'payment_low',
      page: 3,
    });
    // Amounts are never ordered across currencies.
    await Page({
      searchParams: Promise.resolve({
        workspace,
        sort: 'payment_high',
        page: '-1',
      }),
    });
    expect(mock.approvalInbox).toHaveBeenLastCalledWith(defaultQuery);

    asPlatformOwner();
    // The layout draws Payments for the Platform Owner; a Workspace Owner gets the ledger of their own workspace.
    expect(
      await PaymentPage({ searchParams: Promise.resolve({ workspace }) }),
    ).toBeNull();
    expect(mock.paymentsLedger).not.toHaveBeenCalled();
    asWorkspaceOwner();
    mock.paymentsLedger.mockResolvedValue({ today: '2026-12-14', rows: [] });
    const payments = renderToStaticMarkup(
      await PaymentPage({ searchParams: Promise.resolve({ workspace }) }),
    );
    expect(payments).toContain('data-testid="payments-board"');
    expect(payments).toContain(`data-workspace="${workspace}"`);
    expect(mock.paymentsLedger).toHaveBeenCalledWith({
      workspaceId: workspace,
      tab: 'all',
      quick: null,
      page: 1,
      pageSize: 20,
    });
    expect(mock.paymentQueue).not.toHaveBeenCalled();
  });
  it('gives the Platform Owner The Arrival, with its first answer already on the way', async () => {
    const wait = new Promise(() => {}); // The page never waits for it.
    mock.registrations.mockReturnValue(wait);
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({
          workspace,
          tab: 'approved',
          q: 'mona',
          currency: 'USD',
          sort: 'payment_low',
          page: '3',
          review: client,
        }),
      }),
    );
    expect(html).toContain('data-testid="arrival"');
    // An address that says which list it wants gets that list; the person is only lit in it.
    expect(html).toContain(`data-find="${client}"`);
    expect(mock.registrations).toHaveBeenCalledExactlyOnceWith(
      workspace,
      {
        tab: 'approved',
        q: 'mona',
        pkg: '',
        currency: 'USD',
        sort: 'payment_low',
        page: 3,
      },
      null,
    );
    expect(mock.approvalInbox).not.toHaveBeenCalled();
    // A bare link to somebody finds them, wherever they are.
    const link = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ workspace, review: client }),
      }),
    );
    expect(link).toContain(`data-find="${client}"`);
    expect(mock.registrations.mock.lastCall![2]).toBe(client);
  });
  it('answers the old page’s address with The Arrival', async () => {
    mock.registrations.mockReturnValue(new Promise(() => {}));
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ workspace, view: 'legacy' } as {
          workspace: string;
        }),
      }),
    );
    expect(html).toContain('data-testid="arrival"');
    expect(mock.approvalInbox).not.toHaveBeenCalled();
  });
  it('keeps the Workspace Owner’s own page, and gives each its own skeleton', async () => {
    mock.actor.mockResolvedValue({
      userId: client,
      role: 'workspace_owner',
      activeWorkspaceIds: [workspace],
    });
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace }) }),
    );
    expect(html).toContain('data-testid="approval-queue"');
    expect(mock.registrations).not.toHaveBeenCalled();
    mock.cachedActor.mockResolvedValue({ role: 'platform_owner' });
    expect(renderToStaticMarkup(await Loading())).toContain('opening');
    mock.cachedActor.mockResolvedValue({ role: 'workspace_owner' });
    expect(renderToStaticMarkup(await Loading())).not.toContain('opening');
  });
  it('rejects malformed queue parameters before reading either queue', async () => {
    for (const bad of [
      { workspace: 'bad' },
      { workspace: [workspace, workspace] },
      { workspace, review: [client, client] },
    ])
      await expect(
        Page({ searchParams: Promise.resolve(bad) }),
      ).rejects.toThrow('404');
    expect(mock.registrations).not.toHaveBeenCalled();
    await expect(
      Page({ searchParams: Promise.resolve({ workspace, review: 'bad' }) }),
    ).rejects.toThrow('404');
    mock.actor.mockResolvedValue({
      userId: client,
      role: 'sales',
      activeWorkspaceIds: [workspace],
    });
    await expect(
      PaymentPage({
        searchParams: Promise.resolve({
          workspace,
          cursor: 'bad',
        }),
      }),
    ).rejects.toThrow('404');
    expect(mock.approvalInbox).not.toHaveBeenCalled();
    expect(mock.paymentQueue).not.toHaveBeenCalled();
  });
  it('uses the shared visually-hidden utility in all loading shells', async () => {
    const shells = await Promise.all([
      Loading(),
      PaymentLoading(),
      ClientStatusLoading(),
    ]);
    for (const shell of shells) {
      const html = renderToStaticMarkup(shell);
      expect(html).toContain('aria-busy="true"');
      expect(html).not.toContain('class="sr-only"');
      expect(html).toMatch(/class="[^"]*srOnly/);
    }
  });
  it.each(['sales', 'trainer', null])(
    'denies %s from approval queue before loading',
    async (role) => {
      mock.actor.mockResolvedValue({
        userId: client,
        role,
        activeWorkspaceIds: [workspace],
      });
      await expect(
        Page({ searchParams: Promise.resolve({ workspace }) }),
      ).rejects.toThrow('404');
      expect(mock.approvalInbox).not.toHaveBeenCalled();
    },
  );
  it('allows Sales payment list/detail while denying approval review', async () => {
    mock.actor.mockResolvedValue({
      userId: client,
      role: 'sales',
      activeWorkspaceIds: [workspace],
    });
    expect(
      renderToStaticMarkup(
        await PaymentPage({ searchParams: Promise.resolve({ workspace }) }),
      ),
    ).toContain('data-testid="payment-queue"');
    expect(
      renderToStaticMarkup(
        await PaymentDetail({
          params: Promise.resolve({ subscriptionId: subscription }),
          searchParams: Promise.resolve({ workspace, client }),
        }),
      ),
    ).toContain('data-testid="payment-history"');
    await expect(
      Review({
        params: Promise.resolve({ clientId: client }),
        searchParams: Promise.resolve({ workspace }),
      }),
    ).rejects.toThrow('404');
    expect(mock.approvalReview).not.toHaveBeenCalled();
  });
  it('returns generic notFound for a nonmember before reading the client review', async () => {
    mock.actor.mockResolvedValue({
      userId: client,
      role: 'workspace_owner',
      activeWorkspaceIds: [],
    });
    mock.session.mockResolvedValue({
      from: () => ({
        select: () => ({
          order: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    });
    await expect(
      Review({
        params: Promise.resolve({ clientId: client }),
        searchParams: Promise.resolve({ workspace }),
      }),
    ).rejects.toThrow('404');
    expect(mock.approvalReview).not.toHaveBeenCalled();
  });
  it('shows safe localized stale/network states and loading/error shells', async () => {
    asWorkspaceOwner();
    const page = () => Page({ searchParams: Promise.resolve({ workspace }) });
    mock.approvalInbox.mockResolvedValue({ status: 'not_permitted' });
    const queue = renderToStaticMarkup(await page());
    expect(queue).toContain(
      getMessages('en')['registrationApproval.notPermitted'],
    );
    expect(queue).not.toContain('manager');
    // An unreadable queue goes to the error page, which says nothing private.
    mock.approvalInbox.mockResolvedValue({ status: 'unavailable' });
    await expect(page()).rejects.toThrow('registration_approvals_unavailable');
    expect(renderToStaticMarkup(await Loading())).toContain('role="status"');
    const error = renderToStaticMarkup(
      createElement(ErrorPage, {
        reset: vi.fn(),
        error: new Error('private backend detail'),
      }),
    );
    expect(error).toContain('role="alert"');
    expect(error).not.toContain('private backend detail');
  });
});
