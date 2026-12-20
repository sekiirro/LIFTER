import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../app/(app)/(gated)/exercise-library/page';

const m = vi.hoisted(() => ({
  actor: vi.fn(),
  search: vi.fn(),
  workspaceLibrary: vi.fn(),
  ownerLibrary: vi.fn(),
  cookies: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: m.actor }));
vi.mock('../../lib/catalog/server', () => ({
  search: m.search,
  workspaceLibrary: m.workspaceLibrary,
}));
vi.mock('../../lib/exercise-library/index-read', () => ({
  readOwnerLibrary: m.ownerLibrary,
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

const boardExercise = {
  id: '33333333-3333-4333-8333-333333333333',
  scope: 'global' as const,
  version: 1,
  nameEn: 'Library test exercise',
  nameAr: 'تمرين اختبار',
  primary: 'chest',
  secondary: ['triceps'],
  equipment: ['barbell'],
  reps: { min: 8, max: 12 },
  rest: 90,
  rir: null,
  alternatives: null,
  description: null,
  notes: null,
  ownVideo: null,
  overrideVideo: null,
  overrideNotes: null,
  overrideVersion: 0,
  otherVideos: 0,
  overridden: [],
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
  m.ownerLibrary.mockResolvedValue({
    workspaces: [{ id: ws, name: 'Fixture workspace' }],
    workspaceId: ws,
    exercises: [boardExercise],
  });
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
      expect(m.ownerLibrary).not.toHaveBeenCalled();
    },
  );

  it.each(['not-a-uuid', '22222222-2222-4222-8222-222222222222/extra'])(
    'denies malformed workspace input %s before search',
    async (workspace) => {
      await expect(
        Page({ searchParams: Promise.resolve({ workspace }) }),
      ).rejects.toThrow('404');
      expect(m.search).not.toHaveBeenCalled();
      expect(m.ownerLibrary).not.toHaveBeenCalled();
    },
  );

  // S97: PO, WO and trainer share the approved unified library (Lab). The
  // catalog search wall is no longer reachable by any role.
  it('gives the platform owner the unified library across all workspaces', async () => {
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(m.ownerLibrary).toHaveBeenCalledWith([], null, true);
    expect(m.search).not.toHaveBeenCalled();
    expect(m.workspaceLibrary).not.toHaveBeenCalled();
    expect(html).toContain('Library test exercise');
  });

  it('passes an explicit workspace through for the platform owner', async () => {
    await Page({ searchParams: Promise.resolve({ workspace: ws }) });
    expect(m.ownerLibrary).toHaveBeenCalledWith([], ws, true);
  });

  it.each(['workspace_owner', 'trainer'])(
    'scopes %s to its own workspaces without the all-workspaces flag',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      await Page({ searchParams: Promise.resolve({}) });
      expect(m.ownerLibrary).toHaveBeenCalledWith([ws], null, false);
      expect(m.search).not.toHaveBeenCalled();
    },
  );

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
      expect(m.ownerLibrary).not.toHaveBeenCalled();
    },
  );

  it('maps a not-permitted library read to 404', async () => {
    m.ownerLibrary.mockResolvedValue('not_permitted');
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      '404',
    );
  });

  it('fails loudly when the library is unavailable', async () => {
    m.ownerLibrary.mockResolvedValue('unavailable');
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'exercise_library_unavailable',
    );
  });
});
