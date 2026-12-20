// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Outline } from '../../../components/tp/forms-studio/Outline';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { draft } from './harness';

const copy = {
  sectionN: 'Section {n}',
  moved: '{q} moved to position {n} in {s}',
  outlineSearch: 'Search questions',
  missingOnly: 'Missing text only',
  missingText: 'Missing translation',
  conditional: 'Conditional',
  outlineHint: 'Drag to reorder, or press Alt + arrows.',
  noQuestionMatch: 'No questions match.',
  questionPlaceholder: 'Untitled question',
} as never;

function StatefulOutline() {
  const [form, setForm] = useState<StaffFormDraft>(draft);
  return (
    <Outline
      form={form}
      editable
      locale="en"
      c={copy}
      selectedId={null}
      onReveal={() => {}}
      onChange={setForm}
      onAnnounce={() => {}}
      onLimit={() => {}}
    />
  );
}

describe('outline keyboard reordering', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.stubGlobal('requestAnimationFrame', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('renders the updated question order after Alt+ArrowDown', () => {
    render(<StatefulOutline />);
    const list = document.querySelector<HTMLDivElement>('.tfs-outline-list')!;
    fireEvent.keyDown(screen.getByRole('button', { name: /Any injury/i }), {
      key: 'ArrowDown',
      altKey: true,
    });

    expect(
      within(list)
        .getAllByRole('button')
        .filter((button) => button.hasAttribute('data-outline'))
        .map((button) => button.getAttribute('data-outline')),
    ).toEqual(['q2', 'q1', 'q3']);
  });
});
