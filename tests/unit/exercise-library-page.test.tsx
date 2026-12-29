import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../app/(app)/(gated)/exercise-library/page';

const m = vi.hoisted(() => ({
  actor: vi.fn(),
  search: vi.fn(),
  workspaceLibrary: vi.fn(),
  place: vi.fn(),
  shelf: vi.fn(),
  live: vi.fn(),
  cookies: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: m.actor }));
vi.mock('../../lib/catalog/server', () => ({
  search: m.search,
  workspaceLibrary: m.workspaceLibrary,
}));
vi.mock('../../lib/exercise-library/place', () => ({
  readLibraryPlace: m.place,
}));
vi.mock('../../lib/exercise-library/server', () => ({ readShelf: m.shelf }));
vi.mock('../../components/exercise-library/xlb-live/Live', () => ({
  LiveExerciseLibrary: (props: unknown) => {
    m.live(props);
    return <p>live library</p>;
  },
}));
vi.mock('next/headers', () => ({ cookies: m.cookies }));
vi.mock('next/navigation', () => ({
  notFound: m.notFound,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const ws = '22222222-2222-4222-8222-222222222222';
const exercise = {
  result_id: '33333333-3333-4333-8333-333333333333',
  result_payload: {
    name_ar: 'تمرين اختبار',
    name_en: 'Library test exercise',
    primary_muscle_code: 'chest',
    secondary_muscle_codes: ['triceps'],
    equipment_codes: ['barbell'],
    defaults: { working_sets: 3, reps: { min: 8, max: 12 }, rest_seconds: 90 },
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  m.actor.mockResolvedValue({
    userId: ws,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  });
  m.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  m.notFound.mockImplementation(() => {
    throw new Error('404');
  });
  m.search.mockResolvedValue({ status: 'ok', data: [exercise] });
  m.workspaceLibrary.mockResolvedValue({ status: 'ok', data: [] });
});

describe('production exercise library route', () => {
  it.each(['sales', 'client', null])(
    'denies %s with generic 404 before search',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
        '404',
      );
      expect(m.search).not.toHaveBeenCalled();
    },
  );

  it.each(['not-a-uuid', '22222222-2222-4222-8222-222222222222/extra'])(
    'denies malformed workspace input %s before search',
    async (workspace) => {
      await expect(
        Page({ searchParams: Promise.resolve({ workspace }) }),
      ).rejects.toThrow('404');
      expect(m.search).not.toHaveBeenCalled();
    },
  );

  const loaded = {
    catalogue: { exercises: [], movements: {}, traits: {} },
    own: {},
    meta: {},
  };
  const open = async (searchParams: Record<string, string> = {}) =>
    renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve(searchParams) }),
    );
  beforeEach(() => {
    m.place.mockResolvedValue({ id: ws, name: 'Fixture workspace' });
    m.shelf.mockResolvedValue({ status: 'ok', data: loaded });
  });

  it('opens the shared library for the platform owner without choosing a workspace', async () => {
    expect(await open()).toContain('live library');
    expect(m.shelf).toHaveBeenCalledExactlyOnceWith(null);
    expect(m.place).not.toHaveBeenCalled();
    expect(m.live).toHaveBeenCalledWith(
      expect.objectContaining({ workspace: null, owns: true, first: loaded }),
    );
  });
  it('opens one workspace for the platform owner when the address names it', async () => {
    await open({ workspace: ws });
    expect(m.shelf).toHaveBeenCalledExactlyOnceWith(ws);
    expect(m.live).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace: { id: ws, name: 'Fixture workspace' },
        owns: true,
      }),
    );
  });
  it.each(['workspace_owner', 'trainer'])(
    'opens %s in a workspace of their own, never in the shared library',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      await open();
      expect(m.place).toHaveBeenCalledWith(
        expect.objectContaining({ role }),
        null,
      );
      expect(m.shelf).toHaveBeenCalledExactlyOnceWith(ws);
      expect(m.live).toHaveBeenCalledWith(
        expect.objectContaining({ owns: false }),
      );
    },
  );
  it.each(['workspace_owner', 'trainer'])(
    'denies %s a foreign workspace before any read, on the new page and the old one',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      const workspace = '44444444-4444-4444-8444-444444444444';
      await expect(open({ workspace })).rejects.toThrow('404');
      await expect(open({ workspace, view: 'legacy' })).rejects.toThrow('404');
      expect(m.shelf).not.toHaveBeenCalled();
    },
  );
  it('answers a refused place or read with 404', async () => {
    m.place.mockResolvedValueOnce('not_permitted');
    await expect(open({ workspace: ws })).rejects.toThrow('404');
    expect(m.shelf).not.toHaveBeenCalled();
    m.shelf.mockResolvedValue({ status: 'not_permitted' });
    await expect(open({ workspace: ws })).rejects.toThrow('404');
  });
  it('still opens when the first read fails, so the page can say so and try again', async () => {
    m.shelf.mockResolvedValue({ status: 'unavailable' });
    expect(await open()).toContain('live library');
    expect(m.live).toHaveBeenCalledWith(
      expect.objectContaining({ first: null }),
    );
    m.place.mockResolvedValue('unavailable');
    await expect(open({ workspace: ws })).rejects.toThrow(
      'exercise_library_unavailable',
    );
  });
});

describe('old addresses', () => {
  it('the old library is gone: its address opens this one, with the same gates', async () => {
    m.place.mockResolvedValue({ id: ws, name: 'Fixture workspace' });
    m.shelf.mockResolvedValue({
      status: 'ok',
      data: { catalogue: { exercises: [] } },
    });
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ workspace: ws, view: 'legacy' } as {
          workspace: string;
        }),
      }),
    );
    expect(html).toContain('live library');
  });

  it.each(['workspace_owner', 'trainer'])(
    'denies %s a foreign workspace with 404 before any read',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      await expect(
        Page({
          searchParams: Promise.resolve({
            workspace: '44444444-4444-4444-8444-444444444444',
          }),
        }),
      ).rejects.toThrow('404');
      expect(m.place).not.toHaveBeenCalled();
      expect(m.shelf).not.toHaveBeenCalled();
    },
  );
});
