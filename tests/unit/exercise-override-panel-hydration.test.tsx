// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../app/(app)/exercise-library/actions', () => ({
  saveExerciseOverrideAction: vi.fn(),
  resetExerciseOverrideFieldAction: vi.fn(),
}));

import { ExerciseOverridePanel } from '../../components/exercise-library/ExerciseOverridePanel';
import { overrideSources } from '../../lib/catalog/exercise-override';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const element = () =>
  createElement(ExerciseOverridePanel, {
    locale: 'en',
    workspaceId: 'w1',
    exerciseId: 'e1',
    expectedVersion: 0,
    exercise: {
      names: { en: 'Squat', ar: '' },
      primaryMuscle: 'quadriceps',
      secondaryMuscles: [],
      equipment: 'barbell',
      description: 'Global description',
      lifecycleState: 'active',
    } as never,
    sources: overrideSources(null),
    alternatives: [],
    nextCursor: null,
  });

describe('ExerciseOverridePanel hydration', () => {
  it('server HTML keeps the description textarea disabled until hydrated, so a pre-hydration fill cannot be merged with the Global text', async () => {
    const html = renderToString(element());
    const container = document.createElement('div');
    container.innerHTML = html;
    const before = container.querySelector('textarea');
    expect(before?.disabled).toBe(true);
    expect(before?.textContent).toBe('Global description');
    await act(async () => {
      hydrateRoot(container, element());
    });
    const after = container.querySelector('textarea');
    expect(after?.disabled).toBe(false);
    expect(after?.value).toBe('Global description');
  });
});
