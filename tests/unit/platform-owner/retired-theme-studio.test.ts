import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '00000000-0000-4000-8000-000000000001';
const m = vi.hoisted(() => ({
  role: 'platform_owner',
  there: true as boolean | null,
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({
  requireActor: async () => ({ role: m.role }),
}));
vi.mock('../../../lib/platform-owner/workspace-studio-page.server', () => ({
  workspaceIsThere: async (id: string) => (id === ID ? m.there : false),
}));
vi.mock('../../../components/po/deck/ChooseWorkspace', () => ({
  ChooseWorkspace: () => null,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
import Page from '../../../app/(app)/(gated)/studio/themes/page';
import {
  ALL_KEYS,
  hrefOf,
  placeFrom,
  search,
} from '../../../components/po/deck/core';
import { PO_GROUPS } from '../../../lib/platform-owner/navigation';

const open = (query: Record<string, string>) =>
  Page({ searchParams: Promise.resolve(query) });
const ws = [
  { id: ID, label: 'Nile Strength Club', finish: 0, clients: 3, since: 2025 },
];
const find = (q: string) =>
  search(q, { workspaces: ws, ws: ID, recents: [], decisions: [] }).flatMap(
    (s) => s.results.flatMap((r) => (r.type === 'place' ? [r.place.key] : [])),
  );

describe('the retired theme studio', () => {
  beforeEach(() => {
    m.role = 'platform_owner';
    m.there = true;
  });
  it.each([
    ['documents', 'section=documents'],
    ['theme', 'section=appearance'],
    ['assets', 'section=appearance&look=images'],
    ['login', 'section=appearance&look=signin'],
    ['nonsense', 'section=appearance'],
  ])('leads the bookmark of %s to the same workspace', async (tab, query) => {
    await expect(open({ workspace: ID, tab })).rejects.toThrow(
      `REDIRECT /workspaces/${ID}?${query}`,
    );
  });
  it('asks which workspace, and remembers what was wanted', async () => {
    const asks = async (query: Record<string, string>) =>
      ((await open(query)) as { props: object }).props;
    expect(await asks({ tab: 'documents' })).toEqual({
      page: 'books',
      keep: undefined,
    });
    expect(await asks({ tab: 'login' })).toEqual({
      page: 'look',
      keep: 'look=signin',
    });
    expect(await asks({})).toEqual({ page: 'look', keep: undefined });
  });
  it('never swaps an unknown workspace for another one', async () => {
    for (const workspace of [
      '99999999-9999-4999-8999-999999999999',
      'nonsense',
      '',
    ])
      await expect(open({ workspace, tab: 'documents' })).rejects.toThrow(
        '404',
      );
  });
  it('is nobody else’s', async () => {
    for (const role of ['workspace_owner', 'trainer', 'sales']) {
      m.role = role;
      await expect(open({ workspace: ID, tab: 'documents' })).rejects.toThrow(
        '404',
      );
    }
  });
  it('is in no menu, no shortcut and no search', () => {
    expect(ALL_KEYS).not.toContain('themes');
    expect(PO_GROUPS.flatMap((g) => g.items)).not.toContain('themes');
    for (const q of ['themes', 'theme studio', 'ثيمات', 'branding', 'pdf'])
      expect(find(q)).not.toContain('themes');
  });
  it('is found again under its new names', () => {
    expect(find('pdf')).toContain('books');
    expect(find('plan books')[0]).toBe('books');
    expect(find('كتب')[0]).toBe('books');
    expect(find('theme studio')).toContain('look');
    expect(find('الوان')).toContain('look');
    expect(hrefOf({ key: 'books', ws: ID })).toBe(
      `/workspaces/${ID}?section=documents`,
    );
    expect(hrefOf({ key: 'look', ws: ID, keep: 'look=signin' })).toBe(
      `/workspaces/${ID}?section=appearance&look=signin`,
    );
    expect(hrefOf({ key: 'books' })).toBe('/workspaces');
  });
  it('is understood by the shell while it is on its way', () => {
    expect(
      placeFrom('/studio/themes', new URLSearchParams({ workspace: ID })),
    ).toMatchObject({ key: 'home', ws: ID });
    expect(
      placeFrom('/studio/themes', new URLSearchParams({ tab: 'documents' })),
    ).toMatchObject({ key: 'books' });
    expect(
      placeFrom('/studio/themes', new URLSearchParams({ tab: 'login' })),
    ).toMatchObject({ key: 'look', keep: 'look=signin' });
  });
});
