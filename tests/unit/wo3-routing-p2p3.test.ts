import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { clientRouteWorkspaceHref } from '../../lib/workspaces/client-route-workspace';
import { navigationTarget } from '../../components/shell/wo/NavigationGuard';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const OTHER = '564fe80e-ebe1-41d6-a4b2-fefe5887b5f3';

vi.mock('../../lib/supabase/env', () => ({
  readServerEnv: () => ({ url: 'http://x.test', anonKey: 'k' }),
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u' } }, error: null }),
    },
  }),
}));

describe('D02-009 legacy /check-ins', () => {
  it('answers a plain 307 (no streamed meta refresh) and forwards only a UUID workspace', async () => {
    const { middleware } = await import('../../middleware');
    const ok = await middleware(
      new NextRequest(`http://localhost/check-ins?workspace=${WS}`),
    );
    expect(ok.status).toBe(307);
    expect(ok.headers.get('location')).toBe(
      `http://localhost/forms?tab=rules&workspace=${WS}`,
    );
    const bad = await middleware(
      new NextRequest('http://localhost/check-ins?workspace=evil'),
    );
    expect(bad.headers.get('location')).toBe(
      'http://localhost/forms?tab=rules',
    );
    const dup = await middleware(
      new NextRequest(
        `http://localhost/check-ins?workspace=${WS}&workspace=${OTHER}`,
      ),
    );
    expect(dup.headers.get('location')).toBe(
      'http://localhost/forms?tab=rules',
    );
  });
});

describe('D01-002 client route workspace', () => {
  it('keeps the URL when it already names the client workspace', () => {
    expect(clientRouteWorkspaceHref('/clients/c1', { workspace: WS }, WS)).toBe(
      null,
    );
  });
  it('rewrites a stale or missing workspace to the client workspace and keeps other params', () => {
    expect(
      clientRouteWorkspaceHref(
        '/clients/c1',
        { workspace: OTHER, tab: 'notes', __state: 'x' },
        WS,
      ),
    ).toBe(`/clients/c1?tab=notes&workspace=${WS}`);
    expect(clientRouteWorkspaceHref('/clients/c1', undefined, WS)).toBe(
      `/clients/c1?workspace=${WS}`,
    );
  });
});

describe('D02-010/011 navigation guard link detection', () => {
  const ev = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  };
  const here = { origin: 'http://a.test', pathname: '/team', search: '' };
  const a = (href: string, extra: object = {}) => ({
    href,
    target: '',
    hasAttribute: () => false,
    ...extra,
  });
  it('tracks same-origin in-app moves only', () => {
    expect(navigationTarget(ev, a('http://a.test/settings?x=1'), here)).toBe(
      '/settings?x=1',
    );
    expect(navigationTarget(ev, a('http://a.test/team'), here)).toBeNull();
    expect(navigationTarget(ev, a('http://b.test/x'), here)).toBeNull();
    expect(
      navigationTarget({ ...ev, metaKey: true }, a('http://a.test/x'), here),
    ).toBeNull();
    expect(
      navigationTarget(ev, a('http://a.test/x', { target: '_blank' }), here),
    ).toBeNull();
  });
});

describe('source contracts', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  it('D03-002: the TopBar has one fixed block size on every route (CSS wins over utilities)', () => {
    const css = read('components/shell/wo/wo-shell.css');
    expect(css).toMatch(
      /\[data-shell-topbar\] \{\s*block-size: 49px;\s*min-block-size: 49px;/,
    );
    expect(css).toMatch(/block-size: 61px;\s*min-block-size: 61px;/);
    expect(read('components/shell/wo/TopBar.tsx')).not.toContain('min-h-16');
  });
  it('page transition wraps only the content area, never sidebar/TopBar', () => {
    const shell = read('components/shell/wo/WoShell.tsx');
    expect(shell).toMatch(
      /<PageTransition effect="fade"[^>]*>\s*\{children\}\s*<\/PageTransition>/,
    );
    expect(shell.indexOf('<TopBar')).toBeLessThan(
      shell.indexOf('<PageTransition'),
    );
    expect(shell).toContain('<NavigationGuard />');
  });
  it('D02-010: NavigationGuard listens in the capture phase (Next <Link> preventDefaults the click)', () => {
    const guard = read('components/shell/wo/NavigationGuard.tsx');
    expect(guard).toContain(
      "document.addEventListener('click', onClick, true)",
    );
    expect(guard).toContain(
      "document.removeEventListener('click', onClick, true)",
    );
  });
  it('F03-001: payment detail 404s on not_permitted and foreign workspaces', () => {
    const page = read(
      'app/(app)/(gated)/(finance)/payments/[subscriptionId]/page.tsx',
    );
    expect(page).toContain(
      "if (result.status === 'not_permitted') notFound();",
    );
    expect(page).toContain('activeWorkspaceIds.includes(query.workspace)');
  });
});
