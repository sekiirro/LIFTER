// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';

const place = vi.hoisted(() => ({ search: 'tab=progress' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/clients/c',
  useSearchParams: () => new URLSearchParams(place.search),
  useRouter: () => ({ push: () => undefined }),
}));
vi.mock('next/link', () => ({
  default: (props: ComponentProps<'a'>) => <a {...props} />,
}));
vi.mock('../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ s: { loadingPage: 'Loading' } }),
}));

import Link from 'next/link';
import {
  NAV_PENDING_MS,
  NavigationGuard,
} from '../../components/shell/wo/NavigationGuard';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const cover = () => document.querySelector('[data-nav-guard]');
const page = () => (
  <>
    <Link href="/clients/c">Overview</Link>
    <NavigationGuard />
  </>
);

it('uncovers the page again when the browser goes back to where a slow navigation began', () => {
  place.search = 'tab=progress';
  window.history.replaceState(null, '', '/clients/c?tab=progress');
  const view = render(page());
  const link = view.getByText('Overview');
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link);
  act(() => void vi.advanceTimersByTime(NAV_PENDING_MS + 50));
  expect(cover()).not.toBeNull();

  place.search = '';
  view.rerender(page());
  expect(cover()).toBeNull();

  place.search = 'tab=progress';
  view.rerender(page());
  expect(cover()).toBeNull();
});
