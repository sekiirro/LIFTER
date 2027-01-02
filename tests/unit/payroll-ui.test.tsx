import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../app/(app)/(gated)/(finance)/payroll/page';
import { stateWords } from '../../components/system-states/words';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/payroll',
  useSearchParams: () => new URLSearchParams(),
}));

describe('/payroll', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(
    ['workspace_owner', 'trainer', 'sales'].flatMap((role) => [
      [role, 'en' as const],
      [role, 'ar' as const],
    ]),
  )('refuses %s in %s, and reads nothing for them', async (role, locale) => {
    mocks.cookies.mockResolvedValue({ get: () => ({ value: locale }) });
    mocks.actor.mockResolvedValue({
      userId: 'staff-user-1',
      role,
      activeWorkspaceIds: ['ws-1'],
    });
    const html = renderToStaticMarkup(await Page());
    const words = stateWords[locale];
    expect(html).toContain(
      (role === 'workspace_owner' ? words.denied : words.closed).title,
    );
    expect(html).toContain('data-testid="payroll-denied"');
    expect(html).toContain(`dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`);
    expect(mocks.session).not.toHaveBeenCalled();
  });
  it('leaves the platform owner to the layout, which draws Salaries', async () => {
    mocks.actor.mockResolvedValue({ userId: 'po', role: 'platform_owner' });
    expect(await Page()).toBeNull();
  });
});
