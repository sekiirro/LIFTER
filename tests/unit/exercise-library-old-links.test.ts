import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));

import NewPage from '../../app/(app)/(gated)/exercise-library/new/page';
import OnePage from '../../app/(app)/(gated)/exercise-library/[exerciseId]/page';
import EditPage from '../../app/(app)/(gated)/exercise-library/[exerciseId]/edit/page';
import { libraryAddress } from '../../lib/exercise-library/address';

const id = '33333333-3333-4333-8333-333333333333';
const ws = '22222222-2222-4222-8222-222222222222';
const of = <T>(v: T) => Promise.resolve(v);

beforeEach(() => vi.clearAllMocks());

describe('links to the forms the library had before', () => {
  it('a new exercise opens on the library, in the same workspace', async () => {
    await expect(NewPage({ searchParams: of({}) })).rejects.toThrow(
      'to /exercise-library?show=new',
    );
    await expect(
      NewPage({ searchParams: of({ workspace: ws }) }),
    ).rejects.toThrow(`to /exercise-library?workspace=${ws}&show=new`);
  });

  it.each([
    ['view', OnePage],
    ['edit', EditPage],
  ])('one exercise (%s) opens on the library', async (_, Page) => {
    await expect(
      Page({
        params: of({ exerciseId: id }),
        searchParams: of({ workspace: ws }),
      }),
    ).rejects.toThrow(`to /exercise-library?workspace=${ws}&exercise=${id}`);
  });

  it.each([
    ['view', OnePage],
    ['edit', EditPage],
  ])('something that is not an id is not found (%s)', async (_, Page) => {
    for (const exerciseId of ['not-an-id', `${id}/x`, '//evil.test'])
      await expect(
        Page({ params: of({ exerciseId }), searchParams: of({}) }),
      ).rejects.toThrow('404');
  });

  it('never repairs a wrong workspace: the library itself refuses it', () => {
    expect(libraryAddress({ show: 'new', workspace: [ws, ws] })).toBe(
      '/exercise-library?workspace=invalid&show=new',
    );
    expect(libraryAddress({ exercise: id, workspace: 'x&show=archive' })).toBe(
      `/exercise-library?workspace=x%26show%3Darchive&exercise=${id}`,
    );
  });
});
