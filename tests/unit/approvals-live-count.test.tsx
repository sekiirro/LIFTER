// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('motion/react', () => ({
  animate: (
    _from: number,
    _to: number,
    options: { onComplete?: () => void },
  ) => {
    options.onComplete?.();
    return { stop: vi.fn() };
  },
}));

import { ApprovalsCard } from '../../app/dev/vendor/_legacy-demos/ApprovalsCard';

const copy = {
  approveAll: 'Approve all',
  confirm: 'Confirm',
  publishing: 'Publishing',
  published: 'Published',
  failed: 'Failed',
  holdInstruction: 'Hold to publish',
  zeroPending: 'No pending approvals',
  countUnavailable: 'Count unavailable',
  approvalCount: 'Pending approvals',
  actionUnavailable: 'Unavailable',
  actionLoading: 'Loading',
  actionSuccess: 'Success',
  actionFailure: 'Failure',
};

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: false,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ApprovalsCard live count', () => {
  it('announces the final count in its status live region', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ApprovalsCard
          count={12}
          href="/approvals"
          locale="en"
          copy={copy}
          actionState="unavailable"
        />,
      );
    });

    expect(container.querySelector('[role="status"]')?.textContent).toBe('12');
    await act(async () => root.unmount());
  });
});
