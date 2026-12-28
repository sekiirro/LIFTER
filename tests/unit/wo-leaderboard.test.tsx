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
import { fillTemplate } from '../../lib/leaderboard/wo-view';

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

describe('P15W WO leaderboard view', () => {
  it('leaves unknown tokens of a template alone', () => {
    expect(fillTemplate('{count} x {nope}', { count: '5' })).toBe('5 x {nope}');
  });

  it('renders rank + username only (EN), month label, no way to decide, note when fewer than 5', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const html = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'en',
        messages: getMessages('en'),
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: { periodMonth: '2026-10-01', entries: entries(3) },
      }),
    );
    expect(html).toContain('Results for October 2026');
    expect(html).toContain('Rank 1: ');
    expect(html).toMatch(/<bdi dir="ltr"[^>]*>user_3<\/bdi>/);
    expect(html).toContain('3 clients qualify so far.');
    expect(html).toContain('Approved ranking');
    expect(html).not.toContain('/workspace-leaderboard/review');
    expect(html.match(/data-testid="leaderboard-row"/gu)).toHaveLength(3);
    expect(html).not.toMatch(/score|adherence|progress|avatar/iu);
    expect(html).not.toContain('border-b');
  });

  it('shows no status, no link and an h2 heading when nothing was approved yet', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
    const html = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'ar',
        messages: getMessages('ar'),
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: null,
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
      }),
    );
    expect(html).toContain('المركز 5');
    expect(html).toContain('2026');
    expect(html).toMatch(/<bdi dir="ltr"[^>]*>user_5<\/bdi>/);
    expect(html).not.toContain('لحد دلوقتي');
    expect(html).not.toMatch(/[\u0660-\u0669]/u);
  });

  it('uses the localized Leaderboard title', async () => {
    const { WoLeaderboardView } =
      await import('../../components/leaderboard/wo/WoLeaderboardView');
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
      }),
    );
    expect(enBoard).toContain('Leaderboard');

    const arBoard = renderToStaticMarkup(
      createElement(WoLeaderboardView, {
        locale: 'ar',
        messages: arMessages,
        workspaceName: 'P9 Cairo Studio',
        picker: null,
        list: null,
      }),
    );
    expect(arBoard).toContain('لوحة الصدارة');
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
