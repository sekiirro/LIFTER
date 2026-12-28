import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedCatalogVideoUrl } from '../../lib/catalog/video-variation';
import { ownOf, patchOf } from '../../lib/exercise-library/shelf';
import type { Exercise } from '../../lib/exercise-catalog/types';
import {
  applied,
  trimmedOver,
  videoOf,
} from '../../components/exercise-library/xlb/model';

const m = vi.hoisted(() => ({ role: 'platform_owner' as string | null }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  requireActor: async () => ({ role: m.role, activeWorkspaceIds: [] }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  notFound: () => {
    throw new Error('404');
  },
}));
import CatalogVariationsPage from '../../app/(app)/(gated)/catalog-variations/page';

const [A, B] = ['https://youtu.be/aaaaaaaaaaa', 'https://youtu.be/bbbbbbbbbbb'];
const shared = {
  video: A,
  notes: 'Shared',
  defaults: { sets: 3, reps: null, seconds: null, rir: [], rest: 60 },
} as unknown as Exercise;

describe('a workspace’s own video over the shared one', () => {
  it('is a choice: none means the shared one, and the same link is still its own', () => {
    expect(trimmedOver(shared, { video: B }, null)).toEqual({ video: B });
    expect(trimmedOver(shared, { video: A }, null)).toEqual({ video: A });
    expect(trimmedOver(shared, { video: null }, null)).toBeNull();
    expect(
      trimmedOver(applied(shared, { video: B }), { video: null }, B),
    ).toEqual({ video: null });
    expect(
      trimmedOver(applied(shared, { video: B }), { video: B }, B),
    ).toBeNull();
    // The other fields are read as before.
    expect(
      trimmedOver(
        shared,
        { video: null, notes: 'Ours', defaults: { rest: 60 } },
        null,
      ),
    ).toEqual({ notes: 'Ours' });
  });
  it('is sent as nothing when it is taken off, and an old blank mark is not read', () => {
    expect(patchOf({ video: null }, { ...shared, video: null }, true)).toEqual({
      video_url: null,
    });
    const own = (payload: object) =>
      ownOf({
        id: 'x',
        version: 1,
        payload: payload as Record<string, unknown>,
        alternatives: null,
      });
    expect(
      own({ video_url: null, notes: 'Ours', blank_fields: ['video_url'] }),
    ).toEqual({ notes: 'Ours' });
    expect(own({ video_url: B })).toEqual({ video: B });
  });
});

describe('a link that is pasted', () => {
  it('plays inside the page, and is one the database takes', () => {
    for (const [link, embed] of [
      [
        'https://youtu.be/abcdefghijk?t=4',
        'https://www.youtube-nocookie.com/embed/abcdefghijk?',
      ],
      [
        'https://m.youtube.com/watch?v=abcdefghijk',
        'https://www.youtube-nocookie.com/embed/abcdefghijk?',
      ],
      [
        'https://www.youtube.com/shorts/abcdefghijk',
        'https://www.youtube-nocookie.com/embed/abcdefghijk?',
      ],
      [
        'https://drive.google.com/file/d/1AbCdEfGhIjKl/view?usp=sharing',
        'https://drive.google.com/file/d/1AbCdEfGhIjKl/preview',
      ],
    ] as const) {
      const it = videoOf(link);
      expect(it.ok && it.embed.startsWith(embed), link).toBe(true);
      expect(it.ok && isAllowedCatalogVideoUrl(it.url), link).toBe(true);
    }
  });
});

describe('the old address of workspace videos', () => {
  const [W, E] = [
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
  ];
  const open = (q: object) =>
    CatalogVariationsPage({ searchParams: Promise.resolve(q) });
  beforeEach(() => void (m.role = 'platform_owner'));
  it.each([
    [
      { workspace: W, exercise: E },
      `/exercise-library?workspace=${W}&exercise=${E}`,
    ],
    [{ workspace: W }, `/exercise-library?workspace=${W}`],
    [{ exercise: E }, `/exercise-library?exercise=${E}`],
    [{ exercise: 'x' }, '/exercise-library'],
    [{}, '/exercise-library'],
    // A workspace that is no id is refused by the library, never swapped for another.
    [{ workspace: 'nope' }, '/exercise-library?workspace=nope'],
  ])('%o opens the library', async (q, to) => {
    for (m.role of ['platform_owner', 'workspace_owner', 'trainer'])
      await expect(open(q)).rejects.toThrow(`to ${to}`);
  });
  it.each(['sales', 'client', null])('answers %s with 404', async (role) => {
    m.role = role;
    await expect(open({ workspace: W })).rejects.toThrow('404');
  });
});
