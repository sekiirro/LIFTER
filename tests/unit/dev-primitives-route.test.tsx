import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Page from '../../app/dev/primitives/page';

const mocks = vi.hoisted(() => ({ cookies: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllEnvs());

describe('development primitives preview route', () => {
  it('renders only in development and uses the existing preference cookies', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    mocks.cookies.mockResolvedValue({
      get: (key: string) =>
        key === 'lifter_theme' ? { value: 'light' } : { value: 'en' },
    });
    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('data-theme="light"');
    expect(markup).toContain('lang="en"');
    expect(markup).toContain('P1 primitives');
  });

  it('returns not found in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await expect(Page()).rejects.toThrow('notFound');
  });
});
