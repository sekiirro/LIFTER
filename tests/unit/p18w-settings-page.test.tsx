// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../../lib/i18n';

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  requireActor: vi.fn(),
  createSessionClient: vi.fn(),
  openDraft: vi.fn(),
  getCurrentPublication: vi.fn(),
  filter: vi.fn((workspaces: unknown[]) => workspaces),
}));

vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('not found');
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.requireActor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));
vi.mock('../../lib/branding/repository', () => ({
  createSupabaseBrandingRepository: vi.fn(() => ({
    openDraft: mocks.openDraft,
    getCurrentPublication: mocks.getCurrentPublication,
  })),
}));
vi.mock('../../lib/branding/workspaces', () => ({
  filterBrandingWorkspaces: mocks.filter,
}));
vi.mock('../../lib/workspaces/switcher', () => ({
  ensureRequestedWorkspace: vi.fn(
    async (_c: unknown, _a: unknown, rows: unknown[]) => rows,
  ),
}));
vi.mock('../../app/(app)/settings/actions', () => ({
  saveSettingsBrandingAction: vi.fn(),
  publishSettingsBrandingAction: vi.fn(),
  takePublishedBrandingAction: vi.fn(),
}));
vi.mock('../../components/po/settings/LiveSettings', () => ({
  LiveSettings: () => 'platform settings',
}));
vi.mock('../../components/tp/settings/TrainerSettings', () => ({
  TrainerSettings: () => null,
}));
vi.mock('../../app/(dashboard)/branding/upload-actions', () => ({
  uploadBrandingAsset: vi.fn(),
  removeBrandingAsset: vi.fn(),
}));

import SettingsPage from '../../app/(app)/(gated)/settings/page';

const workspaceId = '00000000-0000-4000-8000-000000000001';

async function render(
  locale: 'ar' | 'en',
  search: Record<string, string> = {},
) {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: locale }) });
  const page = await SettingsPage({
    searchParams: Promise.resolve(search),
  });
  return renderToStaticMarkup(page);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.filter.mockImplementation((workspaces: unknown[]) => workspaces);
  mocks.requireActor.mockResolvedValue({
    userId: 'user-1',
    role: 'workspace_owner',
  });
  mocks.createSessionClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({
      select: () => ({
        order: async () => ({
          data: [{ id: workspaceId, name: 'Workspace' }],
          error: null,
        }),
      }),
    }),
  });
  mocks.openDraft.mockResolvedValue({
    workspaceId,
    revision: 7,
    fields: {
      names: { ar: 'نادي النخبة', en: 'Elite Club' },
      color: '#2563EB',
      bannerAltText: { ar: 'وصف اللافتة', en: 'Draft banner' },
    },
    assets: {
      logo: { thumbnailUrl: '/api/branding/draft-image?role=logo' },
      banner: { thumbnailUrl: '/api/branding/draft-image?role=banner' },
    },
  });
  mocks.getCurrentPublication.mockResolvedValue({
    sequence: 3,
    fields: {
      names: { ar: 'نادي النخبة', en: 'Elite Club' },
      color: '#2563EB',
    },
  });
});

describe('Settings of a workspace owner', () => {
  it('prefills names, colour and banner description from the draft and restores both thumbnails', async () => {
    const html = await render('en');
    expect(html).toContain('value="Elite Club"');
    expect(html).toContain('value="نادي النخبة"');
    expect(html).toContain('value="Draft banner"');
    expect(html).toContain('value="وصف اللافتة"');
    expect(html.match(/data-upload-thumbnail/g)?.length).toBe(2);
    expect(html).toContain('data-current-published');
  });

  it('renders the banner description as a described fieldset with direction- and language-specific inputs', async () => {
    const html = await render('en');
    const m = getMessages('en');
    expect(html).toMatch(
      /<fieldset(?=[^>]*aria-describedby="banner-alt-hint")[^>]*>/,
    );
    expect(html).toContain(m['branding.bannerAltLegend']);
    expect(html).toContain('id="banner-alt-hint"');
    expect(html).toContain(m['branding.bannerAltHint']);
    const ar = html.match(/<input(?=[^>]*value="وصف اللافتة")[^>]*>/)?.[0];
    expect(ar).toContain('dir="rtl"');
    expect(ar).toContain('lang="ar"');
    const en = html.match(/<input(?=[^>]*value="Draft banner")[^>]*>/)?.[0];
    expect(en).toContain('dir="ltr"');
    expect(en).toContain('lang="en"');
  });

  it('keeps Arabic RTL and uses the approved bilingual legend and hint', async () => {
    const html = await render('ar');
    const m = getMessages('ar');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain(m['branding.bannerAltLegend']);
    expect(html).toContain(m['branding.bannerAltHint']);
  });

  it('gives the platform owner their own Settings, and asks for no workspace', async () => {
    mocks.requireActor.mockResolvedValue({
      userId: 'po',
      role: 'platform_owner',
    });
    expect(await render('en', { workspace: 'anything' })).toBe(
      'platform settings',
    );
    expect(mocks.openDraft).not.toHaveBeenCalled();
  });

  it('says so without a workspace, answers not-found for an unknown ?workspace, and a fetch error (not not-found) when the read fails', async () => {
    mocks.filter.mockReturnValue([]);
    expect(await render('en')).toContain(
      getMessages('en')['settings.noWorkspace'],
    );
    mocks.filter.mockImplementation((workspaces: unknown[]) => workspaces);
    await expect(
      render('en', { workspace: '00000000-0000-4000-8000-0000000000ff' }),
    ).rejects.toThrow('not found');
    mocks.createSessionClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: null } }) },
      from: () => ({
        select: () => ({
          order: async () => ({ data: null, error: { message: 'x' } }),
        }),
      }),
    });
    await expect(render('en')).rejects.toThrow(
      'settings_workspaces_read_failed',
    );
    mocks.createSessionClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: null } }) },
      from: () => ({
        select: () => ({
          order: async () => ({
            data: [{ id: workspaceId, name: 'W' }],
            error: null,
          }),
        }),
      }),
    });
    mocks.openDraft.mockRejectedValue(new Error('rpc'));
    await expect(render('en')).rejects.toThrow('settings_branding_read_failed');
  });

  it('keeps Sales and nobody out', async () => {
    for (const role of [null, 'sales']) {
      mocks.requireActor.mockResolvedValue({ userId: 'u', role });
      await expect(render('en')).rejects.toThrow('not found');
    }
  });
});
