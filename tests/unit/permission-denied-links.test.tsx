// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/(app)/actions', () => ({ signOut: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: () => undefined }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

import { PermissionDenied } from '../../components/shell/wo/states';

describe('PermissionDenied (P14W route-specific copy)', () => {
  it('leads Home by default, and offers no way back that may not exist', () => {
    const html = renderToStaticMarkup(createElement(PermissionDenied, {}));
    expect(html).toContain('href="/"');
    expect(html).not.toContain('<button');
  });

  it('renders route-specific title, body and next-step links instead of the default pair', () => {
    const html = renderToStaticMarkup(
      createElement(PermissionDenied, {
        title: 'Workspace check-ins are not open to you',
        body: 'Check-ins for a single client open from that client page.',
        links: [
          { href: '/clients', label: 'Open clients' },
          { href: '/forms?tab=rules', label: 'Open sending rules' },
        ],
      }),
    );
    expect(html).toContain('Workspace check-ins are not open to you');
    expect(html).toContain('href="/clients"');
    expect(html).toContain('href="/forms?tab=rules"');
    expect(html).not.toContain('<button');
  });
});
