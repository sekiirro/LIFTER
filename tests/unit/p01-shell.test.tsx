import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  flattenOwnerSidebarLinks,
  ownerSidebarGroups,
} from '../../components/shell/owner-navigation';

const m = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  load: vi.fn(),
}));

vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({ children, href, ...rest }: Record<string, unknown>) =>
      React.createElement('a', { href, ...rest }, children as never),
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: m.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: m.session,
}));
vi.mock('../../lib/client-directory/service', () => ({
  loadClientDirectory: m.load,
}));

import {
  FetchError,
  GhostNotFound,
  PermissionDenied,
} from '../../components/shell/wo/states';
import { stateWords } from '../../components/system-states/words';
import { searchClientsForPaletteAction } from '../../app/(app)/shell-actions';

const ws = 'f8fc82f2-1d99-44a9-a4a6-a75047018adb';

describe('P01 shell states (ERR-01, ERR-02)', () => {
  it('renders three distinct states: 404, permission denied, fetch error', () => {
    const notFound = renderToStaticMarkup(<GhostNotFound />);
    const denied = renderToStaticMarkup(<PermissionDenied />);
    const error = renderToStaticMarkup(<FetchError retry={() => {}} />);
    expect(new Set([notFound, denied, error]).size).toBe(3);
    expect(notFound).toContain('ghost-404.png');
    expect(denied).not.toContain(stateWords.ar.failed.act);
    expect(error).toContain(stateWords.ar.failed.act);
    expect(error).toContain('role="alert"');
  });
});

describe('P01 loading coverage (RCA R5)', () => {
  it('every (app) page has a loading.tsx at its own or an ancestor segment', () => {
    const root = resolve(process.cwd(), 'app/(app)');
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = resolve(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === 'page.tsx') pages.push(dir);
      }
    };
    walk(root);
    expect(pages.length).toBeGreaterThan(10);
    /* An address that only leads on draws nothing. A loading page would answer 200 before it could say where to. */
    const leadsOn = resolve(root, 'clients/add');
    expect(readFileSync(resolve(leadsOn, 'page.tsx'), 'utf8')).not.toMatch(
      /return \(/,
    );
    for (const dir of pages.filter((x) => x !== leadsOn)) {
      let d = dir;
      let found = false;
      while (d.length >= root.length) {
        if (existsSync(resolve(d, 'loading.tsx'))) {
          found = true;
          break;
        }
        d = resolve(d, '..');
      }
      expect(found, dir).toBe(true);
      expect(existsSync(resolve(dir, 'loading.tsx')), dir).toBe(true);
    }
    expect(existsSync(resolve(root, 'error.tsx'))).toBe(true);
    expect(existsSync(resolve(root, 'not-found.tsx'))).toBe(true);
    expect(existsSync(resolve(root, 'forbidden.tsx'))).toBe(true);
  });
});

describe('P01 navigation gating', () => {
  const ids = (role: Parameters<typeof ownerSidebarGroups>[0]) =>
    ownerSidebarGroups(role, ws)
      .flatMap((g) => flattenOwnerSidebarLinks(g.links))
      .map((l) => l.id);
  it('shows Needs approval only to workspace and platform owners', () => {
    expect(ids('workspace_owner')).toContain('needs-approval');
    expect(ids('platform_owner')).toContain('needs-approval');
    expect(ids('trainer')).not.toContain('needs-approval');
    expect(ids('sales')).not.toContain('needs-approval');
  });
  it('groups team destinations: overview, check-ins, leaderboard', () => {
    const team = ids('workspace_owner');
    expect(team).toEqual(expect.arrayContaining(['team', 'check-ins']));
  });
  it('shows Workspaces link in sidebar only for platform_owner (NC-P18W-12)', () => {
    expect(ids('platform_owner')).toContain('workspaces');
    expect(ids('workspace_owner')).not.toContain('workspaces');
  });
});

describe('P01 palette client search action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.session.mockResolvedValue({});
  });
  it('returns nothing for short terms and malformed workspace ids without reads', async () => {
    expect(await searchClientsForPaletteAction(ws, 'a')).toEqual({
      status: 'ok',
      clients: [],
    });
    expect(await searchClientsForPaletteAction('nope', 'abc')).toEqual({
      status: 'ok',
      clients: [],
    });
    expect(m.actor).not.toHaveBeenCalled();
    expect(m.load).not.toHaveBeenCalled();
  });
  it('denies actors without directory access before reading', async () => {
    m.actor.mockResolvedValue({
      userId: 'u',
      role: 'trainer',
      activeWorkspaceIds: [],
    });
    expect(await searchClientsForPaletteAction(ws, 'ahmed')).toEqual({
      status: 'ok',
      clients: [],
    });
    expect(m.load).not.toHaveBeenCalled();
  });
  it('caps results at six and exposes only id and name', async () => {
    m.actor.mockResolvedValue({
      userId: 'u',
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    m.load.mockResolvedValue({
      status: 'ok',
      rows: Array.from({ length: 9 }, (_, i) => ({
        clientId: `c${i}`,
        name: `N${i}`,
        phone: 'secret',
      })),
    });
    const r = await searchClientsForPaletteAction(ws, 'ahmed');
    expect(r.status).toBe('ok');
    if (r.status === 'ok') {
      expect(r.clients).toHaveLength(6);
      expect(Object.keys(r.clients[0] ?? {}).sort()).toEqual([
        'clientId',
        'name',
      ]);
    }
  });
});
