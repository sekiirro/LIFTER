/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import { poPriorityCopy } from '../../../lib/platform-owner/priority-rows';

const shell = vi.hoisted(() => ({ locale: 'en' as 'en' | 'ar' }));
const actions = vi.hoisted(() => ({
  read: vi.fn(),
  markRead: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({
    locale: shell.locale,
    dir: shell.locale === 'ar' ? 'rtl' : 'ltr',
  }),
}));
vi.mock('../../../app/(app)/po-priorities-actions', () => ({
  readPoPrioritiesAction: actions.read,
  markPoPriorityReadAction: actions.markRead,
}));
vi.mock('../../../components/priorities/shared', () => ({
  ThemeStyle: () => null,
  RollingBadge: ({ value }: { value: number }) =>
    createElement('span', null, value),
  reducedMotion: () => true,
  useSegPill: () => ({}),
}));

import { PoPriorityBell } from '../../../components/po/shell/PoPriorityBell';

const page = {
  items: [],
  nextCursor: null,
  totalCount: 4,
  unreadCount: 4,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  shell.locale = 'en';
  actions.read.mockResolvedValue({ ok: true, data: page });
  actions.markRead.mockResolvedValue({ ok: true, data: null });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

async function flushEffects() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('PoPriorityBell', () => {
  it('loads the badge on mount and uses localized copy for its labels', async () => {
    await act(async () => root.render(<PoPriorityBell />));
    await flushEffects();

    const button = host.querySelector('button');
    expect(actions.read).toHaveBeenCalledWith({ limit: 1 });
    expect(button?.textContent).toContain('4');
    expect(button?.getAttribute('aria-label')).toBe(
      fill(poCopy('en').poPriorityBellUnread, { n: 4 }),
    );
    expect(button?.getAttribute('aria-expanded')).toBe('false');

    shell.locale = 'ar';
    await act(async () => root.render(<PoPriorityBell />));
    expect(button?.getAttribute('aria-label')).toBe(
      fill(poCopy('ar').poPriorityBellUnread, { n: 4 }),
    );

    await act(async () => button?.click());
    await flushEffects();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('pr-bp-t');
    expect(dialog?.querySelector('#pr-bp-t')?.textContent).toBe(
      poCopy('ar').poPrioritiesTitle,
    );
    expect(dialog?.textContent).toContain(poPriorityCopy('ar').e_none_s);

    const close = dialog?.querySelector<HTMLButtonElement>(
      `[aria-label="${poCopy('ar').poPriorityClose}"]`,
    );
    await act(async () => close?.click());
    await flushEffects();
    expect(actions.read).toHaveBeenLastCalledWith({ limit: 1 });
  });
});
