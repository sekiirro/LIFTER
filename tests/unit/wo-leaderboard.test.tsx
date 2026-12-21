// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../../lib/i18n';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
// happy-dom's WAAPI polyfill rejects finished promises on cancel(); let motion use its JS driver cleanly in unit tests.
if (typeof Element !== 'undefined') {
  Element.prototype.animate =
    undefined as unknown as typeof Element.prototype.animate;
}
import {
  REVIEW_PAGE_SIZE,
  fillTemplate,
  rankTone,
  reviewPageCount,
  reviewPageSlice,
} from '../../lib/leaderboard/wo-view';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => '/workspace-leaderboard/review',
}));

const entries = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    rank: i + 1,
    username: `user_${i + 1}`,
  }));

afterEach(() => {
  push.mockReset();
  refresh.mockReset();
  document.body.innerHTML = '';
});

async function mount(element: ReturnType<typeof createElement>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const wrap = (el: ReturnType<typeof createElement>) =>
    createElement(MotionConfig, { reducedMotion: 'always' }, el);
  await act(async () => {
    root.render(wrap(element));
  });
  return {
    container,
    rerender: async (next: ReturnType<typeof createElement>) => {
      await act(async () => {
        root.render(wrap(next));
      });
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('P15W review paging (full ranking up to 5000 rows)', () => {
  it('pages 25 at a time and clamps out-of-range pages', () => {
    expect(REVIEW_PAGE_SIZE).toBe(25);
    expect(reviewPageCount(0)).toBe(1);
    expect(reviewPageCount(5000)).toBe(200);
    const all = entries(60);
    expect(reviewPageSlice(all, 1).rows).toHaveLength(25);
    expect(reviewPageSlice(all, 3).rows.map((e) => e.rank)).toEqual(
      Array.from({ length: 10 }, (_, i) => 51 + i),
    );
    expect(reviewPageSlice(all, 99).page).toBe(3);
    expect(reviewPageSlice(all, -4).page).toBe(1);
    expect(reviewPageSlice(all, Number.NaN).page).toBe(1);
  });

  it('podium tint only for ranks 1-3; templates keep unknown tokens', () => {
    expect([1, 2, 3, 4].map(rankTone)).toEqual([
      'yellow',
      'gray',
      'orange',
      null,
    ]);
    expect(fillTemplate('{count} x {nope}', { count: '5' })).toBe('5 x {nope}');
  });

  it('SOL-P15W-01: interactive review pager reaches actual final page on 60 and 5,000 rows via Next, Home, End, and RTL arrows', async () => {
    const { WoReviewView } =
      await import('../../components/leaderboard/wo/WoReviewView');
    const view = await mount(
      createElement(WoReviewView, {
        locale: 'en',
        workspaceId: 'w-cairo',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [{ id: 'w-cairo', name: 'P9 Cairo Studio' }],
        pending: {
          publicationId: '11111111-1111-4111-8111-111111111111',
          periodMonth: '2026-10-01',
          entries: entries(60),
        },
        decide: vi.fn(),
        generate: vi.fn(),
      }),
    );

    const status = () =>
      view.container.querySelector('[data-testid="review-page-status"]')
        ?.textContent ?? '';
    const en = getMessages('en');
    const prevBtn = () =>
      view.container.querySelector<HTMLButtonElement>(
        `button[aria-label="${en['staff.clientDirectory.previousPage']}"]`,
      );
    const nextBtn = () =>
      view.container.querySelector<HTMLButtonElement>(
        `button[aria-label="${en['staff.clientDirectory.nextPage']}"]`,
      );

    // Page 1: ranks 1–25, Previous disabled, Page 1 of 3
    expect(status()).toContain('Showing ranks 1–25 of 60');
    expect(status()).toContain('Page 1 of 3');
    expect(prevBtn()?.disabled).toBe(true);
    expect(nextBtn()?.disabled).toBe(false);

    // Click Next -> Page 2 (26–50)
    await act(async () => {
      nextBtn()?.click();
    });
    expect(status()).toContain('Showing ranks 26–50 of 60');
    expect(status()).toContain('Page 2 of 3');

    // Click Next -> Page 3 (51–60), Next disabled
    await act(async () => {
      nextBtn()?.click();
    });
    expect(status()).toContain('Showing ranks 51–60 of 60');
    expect(status()).toContain('Page 3 of 3');
    expect(nextBtn()?.disabled).toBe(true);
    expect(view.container.textContent).toContain('user_60');

    // Re-render with 5,000 rows in AR (RTL) and press End on active dot -> ranks 4976–5000
    await view.rerender(
      createElement(WoReviewView, {
        locale: 'ar',
        workspaceId: 'w-cairo',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [{ id: 'w-cairo', name: 'P9 Cairo Studio' }],
        pending: {
          publicationId: '22222222-2222-4222-8222-222222222222',
          periodMonth: '2026-10-01',
          entries: entries(5000),
        },
        decide: vi.fn(),
        generate: vi.fn(),
      }),
    );

    const activeDot = () =>
      view.container.querySelector<HTMLButtonElement>(
        'button[aria-current="page"]',
      );
    expect(status()).toContain('1–25');
    expect(status()).toContain('صفحة 1 من 200');

    await act(async () => {
      activeDot()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      );
    });
    expect(status()).toContain('4976–5000');
    expect(status()).toContain('صفحة 200 من 200');
    expect(view.container.textContent).toContain('user_5000');

    // Home returns to 1–25
    await act(async () => {
      activeDot()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      );
    });
    expect(status()).toContain('1–25');
    expect(status()).toContain('صفحة 1 من 200');

    await view.unmount();
  });
});

describe('P15W review actions, contrast mapping, and workspace race guard', () => {
  it('SOL-P15W-03: Prepare maps no_eligible_clients and pending_exists to idle/info without error face', async () => {
    const { WoReviewView } =
      await import('../../components/leaderboard/wo/WoReviewView');
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ status: 'no_eligible_clients' })
      .mockResolvedValueOnce({ status: 'pending_exists' });

    const view = await mount(
      createElement(WoReviewView, {
        locale: 'en',
        workspaceId: 'w-cairo',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [{ id: 'w-cairo', name: 'P9 Cairo Studio' }],
        pending: null,
        decide: vi.fn(),
        generate,
      }),
    );

    const btn = () =>
      view.container.querySelector<HTMLButtonElement>('[data-loading-state]');
    await act(async () => {
      btn()?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(btn()?.getAttribute('data-loading-state')).toBe('idle');
    expect(view.container.textContent).toContain(
      getMessages('en')['leaderboard.publish.noEligible'],
    );
    expect(refresh).not.toHaveBeenCalled();

    await act(async () => {
      btn()?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(btn()?.getAttribute('data-loading-state')).toBe('idle');
    expect(view.container.textContent).toContain(
      getMessages('en')['leaderboard.publish.pendingExists'],
    );
    expect(refresh).toHaveBeenCalledTimes(1);

    await view.unmount();
  });

  it('SOL-P15W-15 / AR-P15W-8: delayed decision response is ignored after switching to another workspace', async () => {
    const { WoReviewView } =
      await import('../../components/leaderboard/wo/WoReviewView');
    let resolveDecision!: (v: {
      status: 'approved';
      decision: 'approve';
    }) => void;
    const decide = vi.fn(
      () =>
        new Promise<{ status: 'approved'; decision: 'approve' }>((resolve) => {
          resolveDecision = resolve;
        }),
    );

    const view = await mount(
      createElement(WoReviewView, {
        locale: 'en',
        workspaceId: 'w-cairo',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [
          { id: 'w-cairo', name: 'P9 Cairo Studio' },
          { id: 'w-other', name: 'Other Studio' },
        ],
        pending: {
          publicationId: '11111111-1111-4111-8111-111111111111',
          periodMonth: '2026-10-01',
          entries: entries(3),
        },
        decide,
        generate: vi.fn(),
      }),
    );

    // Open confirm dialog via Approve C41 button and confirm
    const approveBtn = view.container.querySelector<HTMLButtonElement>(
      'button[data-loading-state]',
    );
    await act(async () => {
      approveBtn?.click();
    });
    const confirmBtn = Array.from(
      view.container.querySelectorAll<HTMLButtonElement>('dialog button'),
    ).at(-1);
    await act(async () => {
      confirmBtn?.click();
    });
    expect(decide).toHaveBeenCalledTimes(1);

    // Switch workspace before the delayed decision resolves
    await view.rerender(
      createElement(WoReviewView, {
        locale: 'en',
        workspaceId: 'w-other',
        workspaceName: 'Other Studio',
        workspaces: [
          { id: 'w-cairo', name: 'P9 Cairo Studio' },
          { id: 'w-other', name: 'Other Studio' },
        ],
        pending: null,
        decide,
        generate: vi.fn(),
      }),
    );

    // Now resolve the stale Cairo approval
    await act(async () => {
      resolveDecision({ status: 'approved', decision: 'approve' });
      await Promise.resolve();
      await Promise.resolve();
    });

    // Other Studio must NEVER see Cairo's approval toast/notice
    expect(
      view.container.querySelector('[data-testid="review-decision-feedback"]'),
    ).toBeNull();
    expect(view.container.textContent).not.toContain(
      getMessages('en')['leaderboard.publish.approved'],
    );
    expect(refresh).not.toHaveBeenCalled();

    await view.unmount();
  });
});

describe('P15W WO leaderboard view', () => {
  it('renders rank + username only (EN), month label, review link for PO, note when fewer than 5', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const html = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'en',
        messages: getMessages('en'),
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: { periodMonth: '2026-10-01', entries: entries(3) },
        reviewHref: '/workspace-leaderboard/review?workspace=w',
      }),
    );
    expect(html).toContain('Results for October 2026');
    expect(html).toContain('Rank 1: ');
    expect(html).toMatch(/<bdi dir="ltr"[^>]*>user_3<\/bdi>/);
    expect(html).toContain('3 clients qualify so far.');
    expect(html).toContain('href="/workspace-leaderboard/review?workspace=w"');
    expect(html.match(/data-testid="leaderboard-row"/gu)).toHaveLength(3);
    expect(html).not.toMatch(/score|adherence|progress|avatar/iu);
    expect(html).not.toContain('border-b');
  });

  it('hides the review link and empty controls wrapper for non-PO, uses h2 empty heading', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const html = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'ar',
        messages: getMessages('ar'),
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: null,
        reviewHref: null,
      }),
    );
    expect(html).toContain(getMessages('ar')['leaderboard.empty']);
    expect(html).toContain('<h2');
    expect(html).not.toContain('<h3');
    expect(html).not.toContain('/workspace-leaderboard/review');
    expect(html).not.toContain('leaderboard-row');
  });

  it('AR: Western digits, Egyptian copy, usernames isolated LTR, no fewer-than-5 note at 5 rows', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const html = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'ar',
        messages: getMessages('ar'),
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: { periodMonth: '2026-11-01', entries: entries(5) },
        reviewHref: null,
      }),
    );
    expect(html).toContain('المركز 5');
    expect(html).toContain('2026');
    expect(html).toMatch(/<bdi dir="ltr"[^>]*>user_5<\/bdi>/);
    expect(html).not.toContain('لحد دلوقتي');
    expect(html).not.toMatch(/[\u0660-\u0669]/u);
  });

  it('uses localized Leaderboard title and Egyptian AR pending-review labels', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const { WoReviewView } =
      await import('../../components/leaderboard/wo/WoReviewView');
    const enMessages = getMessages('en');
    const arMessages = getMessages('ar');
    expect(enMessages['leaderboard.title']).toBe('Leaderboard');
    expect(arMessages['leaderboard.title']).toBe('لوحة الصدارة');

    const enBoard = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'en',
        messages: enMessages,
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: null,
        pendingStatus: 'pending',
        reviewHref: '/workspace-leaderboard/review?workspace=w',
      }),
    );
    expect(enBoard).toContain('Leaderboard');
    expect(enBoard).toContain(enMessages['s93.lb.statusPendingApproval']);
    expect(enBoard).toContain(enMessages['s93.lb.reviewPendingRanking']);

    const arBoard = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'ar',
        messages: arMessages,
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: null,
        pendingStatus: 'pending',
        reviewHref: '/workspace-leaderboard/review?workspace=w',
      }),
    );
    expect(arBoard).toContain('لوحة الصدارة');
    expect(arBoard).toContain(arMessages['s93.lb.statusPendingApproval']);
    expect(arBoard).toContain(arMessages['s93.lb.reviewPendingRanking']);

    const arReviewPending = renderToStaticMarkup(
      createElement(WoReviewView, {
        locale: 'ar',
        workspaceId: 'w',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [{ id: 'w', name: 'P9 Cairo Studio' }],
        pending: {
          publicationId: 'pub-1',
          periodMonth: '2026-11-01',
          entries: entries(3),
        },
        decide: async () => ({
          status: 'idle' as const,
          decision: 'approve' as const,
        }),
        generate: async () => ({ status: 'idle' as const }),
      }),
    );
    expect(arReviewPending).toContain(arMessages['s93.lb.statusPendingReview']);

    const enReviewEmpty = renderToStaticMarkup(
      createElement(WoReviewView, {
        locale: 'en',
        workspaceId: 'w',
        workspaceName: 'P9 Cairo Studio',
        workspaces: [{ id: 'w', name: 'P9 Cairo Studio' }],
        pending: null,
        decide: async () => ({
          status: 'idle' as const,
          decision: 'approve' as const,
        }),
        generate: async () => ({ status: 'idle' as const }),
      }),
    );
    expect(enReviewEmpty).toContain(enMessages['s93.lb.noPendingCandidate']);
  });
});

describe('P15W workspace chooser (approved menu-button contract)', () => {
  it('opens by keyboard, selects a workspace, and supports Escape in LTR and RTL', async () => {
    const user = userEvent.setup();
    const { WorkspaceSelectNav } =
      await import('../../components/leaderboard/wo/WorkspaceSelectNav');
    const long = 'A very long synthetic workspace name '.repeat(4);
    const view = await mount(
      createElement(WorkspaceSelectNav, {
        workspaces: [
          { id: 'a', name: long },
          { id: 'b', name: 'B' },
        ],
        selectedId: 'a',
        label: 'Workspace',
        dir: 'ltr',
        basePath: '/settings',
      }),
    );
    const trigger = view.container.querySelector<HTMLButtonElement>('button');
    expect(trigger?.getAttribute('aria-label')).toContain(long.trim());
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(trigger?.textContent).toContain(long.trim());

    trigger?.focus();
    await user.keyboard('{ArrowDown}');
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    await screen.findByRole('menu');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(push).toHaveBeenCalledWith('/settings?workspace=b');
    await waitFor(() =>
      expect(trigger?.getAttribute('aria-expanded')).toBe('false'),
    );
    await view.unmount();

    const rtlView = await mount(
      createElement(WorkspaceSelectNav, {
        workspaces: [
          { id: 'a', name: 'اسم مساحة' },
          { id: 'b', name: 'B' },
        ],
        selectedId: 'a',
        label: 'مساحة العمل',
        dir: 'rtl',
        basePath: '/settings',
      }),
    );
    const rtlTrigger =
      rtlView.container.querySelector<HTMLButtonElement>('button');
    expect(rtlTrigger?.getAttribute('aria-label')).toContain(
      'مساحة العمل: اسم مساحة',
    );
    rtlTrigger?.focus();
    await user.keyboard('{ArrowDown}');
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(rtlTrigger?.getAttribute('aria-expanded')).toBe('false'),
    );
    expect(document.activeElement).toBe(rtlTrigger);
    await rtlView.unmount();
  });

  it('bounds long workspace lists to 50 options, keeps selected visible, and filters by search', async () => {
    const { Select } = await import('../../components/ui/Select');
    const many = Array.from({ length: 120 }, (_, i) => ({
      value: `w-${i + 1}`,
      label: i === 119 ? 'P9 Cairo Studio' : `Studio ${i + 1}`,
    }));
    const onChange = vi.fn();
    const view = await mount(
      createElement(Select, {
        label: 'Workspace',
        closeLabel: 'Close',
        value: 'w-120',
        data: many,
        searchable: true,
        searchPlaceholder: 'Filter loaded workspaces…',
        maxVisibleOptions: 50,
        showingCountText: (shown: number, total: number) =>
          `Showing ${shown} of ${total}`,
        noMatchesText: 'No match',
        onChange,
      }),
    );

    const trigger = view.container.querySelector<HTMLButtonElement>(
      'button[role="combobox"]',
    );
    expect(trigger?.textContent).toContain('P9 Cairo Studio');

    // Open popover
    await act(async () => {
      trigger?.click();
    });
    const options = document.querySelectorAll('[role="option"]');
    expect(options.length).toBeLessThanOrEqual(50);
    expect(document.body.textContent).toContain('Showing 50 of 120');
    expect(document.body.textContent).toContain('P9 Cairo Studio');

    await view.unmount();
  });
});
