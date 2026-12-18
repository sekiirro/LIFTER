import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Page from '../../app/dev/mobile-nav/page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
}));

afterEach(() => vi.unstubAllEnvs());

describe('development mobile navigation preview route', () => {
  it('offers source and LIFTER full-size captures outside production', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('>21st</button>');
    expect(markup).toContain('>LIFTER</button>');
  });

  it('returns not found in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => Page()).toThrow('notFound');
  });
});
