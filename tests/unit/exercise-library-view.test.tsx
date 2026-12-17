// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { ExercisesView } from '../../components/exercise-library/ExercisesView';
import { ExerciseLibrarySkeleton } from '../../components/exercise-library/ExerciseLibrarySkeleton';
import { SectionError } from '../../components/exercise-library/SectionError';
import type { ExerciseRowView } from '../../lib/exercise-library/model';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const row = (over: Partial<ExerciseRowView> = {}): ExerciseRowView => ({
  id: 'e1',
  name: 'Back squat',
  muscle: 'Quads',
  equipment: 'Barbell',
  scope: 'global',
  ...over,
});

function list(
  props: Partial<Parameters<typeof ExercisesView>[0]> = {},
  locale: 'en' | 'ar' = 'en',
) {
  return renderToStaticMarkup(
    createElement(ExercisesView, {
      locale,
      workspaceId: WS,
      q: '',
      muscle: '',
      equipment: '',
      cursor: null,
      rows: [row()],
      hasMore: false,
      nextCursor: null,
      addHref: '/exercise-library/new',
      ...props,
    }),
  );
}

describe('ExercisesView', () => {
  it('renders one row per exercise with the name, muscle and equipment and a count', () => {
    const html = list();
    expect(html).toContain('data-exercise-id="e1"');
    expect(html).toContain('Back squat');
    expect(html).toContain('Quads');
    expect(html).toContain('1 exercise shown');
  });

  it('keeps Western digits in Arabic', () => {
    const html = list(
      { rows: [row({ name: 'سكوات' }), row({ id: 'e2' })] },
      'ar',
    );
    expect(html).toContain('سكوات');
    expect(html).not.toMatch(/[\u0660-\u0669]/);
  });

  it('shows the empty state with an add action when the library has no exercises', () => {
    const html = list({ rows: [] });
    expect(html).toContain('No exercises yet');
    expect(html).toContain('/exercise-library/new');
  });

  it('shows a no-results state (not the empty state) when a filter is active', () => {
    const html = list({ rows: [], q: 'zzz' });
    expect(html).not.toContain('No exercises yet');
    expect(html).toContain('No exercise matches this search');
  });

  it('offers paging when more rows exist', () => {
    const html = list({ hasMore: true, nextCursor: 'c1' });
    expect(html).toContain('more available');
  });
});

describe('ExerciseLibrarySkeleton and SectionError', () => {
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

  it('renders the fetch error as an alert with a retry action', () => {
    const html = renderToStaticMarkup(
      createElement(SectionError, {
        title: 'Did not load',
        body: 'Try again',
        retryLabel: 'Retry',
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Retry');
  });
});
