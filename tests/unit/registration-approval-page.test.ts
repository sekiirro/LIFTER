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
import ReviewLoading from '../../app/(app)/(gated)/registration-approvals/[clientId]/loading';
import type { Ways } from '../../lib/platform-owner/registration-approvals';
import ErrorPage from '../../app/(app)/(gated)/registration-approvals/error';

const mock = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  notFound: vi.fn(),
  cachedActor: vi.fn(),
  registrations: vi.fn(),
  review: vi.fn(),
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
// The Arrival: one page for the Platform Owner and for whoever owns the gym.
vi.mock('../../components/po/approvals/LiveApprovals', () => ({
  LiveApprovals: (props: { ws: string; find: string | null; ways: Ways }) =>
    createElement('div', {
      'data-corrects': String(props.ways.correct),
      'data-testid': 'arrival',
      'data-workspace': props.ws,
      'data-find': props.find ?? '',
    }),
}));
vi.mock('../../components/po/approval-detail/LiveReview', () => ({
  LiveReview: (props: { ws: string; story: unknown; ways: Ways }) =>
    createElement(
      'div',
      {
        'data-testid': 'review',
        'data-workspace': props.ws,
        'data-corrects': String(props.ways.correct),
      },
      JSON.stringify(props.story),
    ),
}));
vi.mock('../../components/po/approvals/Arrival', () => ({
  OpeningApprovals: () => createElement('div', { 'data-testid': 'opening' }),
}));
vi.mock('../../components/po/approval-detail/ApprovalDetail', () => ({
  OpeningReview: () =>
    createElement('div', { 'data-testid': 'opening-review' }),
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
  readRegistrationApprovalQueue: vi.fn(),
  readWorkspacePaymentQueue: mock.paymentQueue,
  readWorkspacePaymentsLedgerPage: mock.paymentsLedger,
  readSubscriptionPaymentStatus: mock.paymentStatus,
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

const workspace = '00000000-0000-0000-0000-000000000001';
const client = '00000000-0000-0000-0000-000000000002';
const subscription = '00000000-0000-0000-0000-000000000003';
const firstList = {
  tab: 'pending',
  q: '',
  pkg: '',
  currency: '',
  sort: 'oldest', // Waiting longest first.
  page: 1,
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
        in: () => ({
          order: () => ({
            order: () => ({
              limit: async () => ({ data: [{ id: workspace }], error: null }),
            }),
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
  mock.paymentQueue.mockResolvedValue({ status: 'ok', items: [] });
  mock.paymentStatus.mockResolvedValue({ status: 'ok', obligations: [] });
});

describe('registration approval and payment pages', () => {
  it.each([
    ['the Platform Owner', asPlatformOwner, true],
    ['whoever owns the gym', asWorkspaceOwner, false],
  ] as const)(
    'gives %s the same list and the same review, and only LIFTER a way to correct',
    async (_, signIn, corrects) => {
      signIn();
      mock.registrations.mockReturnValue(new Promise(() => {}));
      mock.review.mockResolvedValue({ id: client });
      const list = renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({ workspace }) }),
      );
      expect(list).toContain('data-testid="arrival"');
      expect(list).toContain(`data-workspace="${workspace}"`);
      expect(list).toContain(`data-corrects="${corrects}"`);
      expect(mock.registrations).toHaveBeenCalledExactlyOnceWith(
        workspace,
        firstList,
        null,
      );
      const review = renderToStaticMarkup(
        await Review({
          params: Promise.resolve({ clientId: client }),
          searchParams: Promise.resolve({ workspace }),
        }),
      );
      expect(review).toContain('data-testid="review"');
      expect(review).toContain(`data-corrects="${corrects}"`);
      expect(mock.review).toHaveBeenCalledExactlyOnceWith(workspace, client);
    },
  );
  it('starts a gym owner in the gym the frame starts in, and in no gym that is not theirs', async () => {
    asWorkspaceOwner();
    mock.registrations.mockReturnValue(new Promise(() => {}));
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain(`data-workspace="${workspace}"`);
    mock.registrations.mockClear();
    await expect(
      Page({ searchParams: Promise.resolve({ workspace: subscription }) }),
    ).rejects.toThrow('404');
    expect(mock.registrations).not.toHaveBeenCalled();
  });
  it('tells a person who is not there from one who could not be read', async () => {
    const open = () =>
      Review({
        params: Promise.resolve({ clientId: client }),
        searchParams: Promise.resolve({ workspace }),
      });
    mock.review.mockResolvedValue({ id: client });
    const html = renderToStaticMarkup(await open());
    expect(html).toContain(`data-workspace="${workspace}"`);
    expect(html).toContain(client);
    // Nobody there is a 404; a read that failed is not, so the page can offer another try.
    mock.review.mockResolvedValue('missing');
    await expect(open()).rejects.toThrow('404');
    mock.review.mockResolvedValue(null);
    expect(renderToStaticMarkup(await open())).toContain('null');
  });
  it('gives a gym owner the payments of their own gym', async () => {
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
  it('starts the first answer before the page is sent, for exactly the list the address names', async () => {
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
  });
  it('shows the same opening to everybody', () => {
    expect(renderToStaticMarkup(Loading())).toContain('opening');
    expect(renderToStaticMarkup(ReviewLoading())).toContain('opening-review');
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
    expect(mock.registrations).not.toHaveBeenCalled();
    expect(mock.paymentQueue).not.toHaveBeenCalled();
  });
  it('uses the shared visually-hidden utility in the other loading shells', async () => {
    const shells = await Promise.all([PaymentLoading(), ClientStatusLoading()]);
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
      expect(mock.registrations).not.toHaveBeenCalled();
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
    expect(mock.review).not.toHaveBeenCalled();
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
    expect(mock.review).not.toHaveBeenCalled();
  });
  it('says nothing private when the page breaks', () => {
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
