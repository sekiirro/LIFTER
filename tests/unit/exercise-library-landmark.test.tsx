import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Loading from '../../app/(app)/(gated)/exercise-library/loading';
import { ExerciseLibrary } from '../../components/exercise-library/xlb/Library';
import type { LibraryPort } from '../../components/exercise-library/xlb/port';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'ar' }) }),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/exercise-library',
  useSearchParams: () => new URLSearchParams(),
}));

/** The shells leave the main landmark to their pages: with none, a screen reader cannot jump to the content. */
describe('the main landmark of the Exercise Library', () => {
  const mains = (html: string) => html.match(/<main[ >]/g)?.length ?? 0;
  it('is there once while the route loads', async () => {
    expect(mains(renderToStaticMarkup(await Loading()))).toBe(1);
  });
  it('is there once on the page', () => {
    const port = {
      scope: { kind: 'shared' },
      owns: true,
      load: async () => null,
    } as unknown as LibraryPort;
    expect(
      mains(renderToStaticMarkup(<ExerciseLibrary port={port} locale="en" />)),
    ).toBe(1);
  });
});
