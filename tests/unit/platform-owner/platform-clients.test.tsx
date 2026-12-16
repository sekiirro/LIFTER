import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const shell = vi.hoisted(() => ({ locale: 'en' as 'en' | 'ar' }));
vi.mock('server-only', () => ({}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({
    locale: shell.locale,
    dir: shell.locale === 'ar' ? 'rtl' : 'ltr',
  }),
}));
vi.mock('../../../lib/platform-owner/platform-reads.actions', () => ({
  searchPlatformClientsAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/clients',
  useRouter: () => ({ push: vi.fn() }),
}));

import { PlatformClients } from '../../../components/po/clients/PlatformClients';

const directory = {
  items: [
    {
      client_id: '11111111-1111-4111-8111-111111111111',
      name: 'Mona Adel',
      workspace_id: '22222222-2222-4222-8222-222222222222',
      workspace_name: 'Cairo Studio',
      trainer_user_id: null,
      trainer_name: null,
      status: 'expiring',
    },
  ],
  next_cursor: {
    name: 'Mona Adel',
    id: '11111111-1111-4111-8111-111111111111',
  },
};

describe('PlatformClients (PO-BG-09)', () => {
  it('links each client inside its own workspace and scopes the workspace chip', () => {
    shell.locale = 'en';
    const html = renderToStaticMarkup(<PlatformClients initial={directory} />);
    expect(html).toContain(
      'href="/clients/11111111-1111-4111-8111-111111111111?workspace=22222222-2222-4222-8222-222222222222"',
    );
    expect(html).toContain(
      'href="/clients?workspace=22222222-2222-4222-8222-222222222222"',
    );
    expect(html).toContain('Ending soon');
    expect(html).toContain('No trainer');
    expect(html).toContain('Show more');
  });

  it('shows an honest load failure instead of an empty list', () => {
    shell.locale = 'en';
    const html = renderToStaticMarkup(<PlatformClients initial={null} />);
    expect(html).toContain('Couldn&#x27;t load clients.');
    expect(html).not.toContain('No clients match.');
  });

  it('renders Arabic copy', () => {
    shell.locale = 'ar';
    const html = renderToStaticMarkup(<PlatformClients initial={directory} />);
    expect(html).toContain('هيخلص قريب');
    expect(html).toContain('dir="rtl"');
  });
});
