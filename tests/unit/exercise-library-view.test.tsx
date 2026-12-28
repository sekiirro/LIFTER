// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { ExerciseLibrarySkeleton } from '../../components/exercise-library/ExerciseLibrarySkeleton';

describe('ExerciseLibrarySkeleton', () => {
  it('marks the loading shape busy and announces the status', () => {
    const html = renderToStaticMarkup(
      createElement(ExerciseLibrarySkeleton, {
        title: 'Exercise library',
        status: 'Loading the exercise library',
      }),
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading the exercise library');
  });
});
