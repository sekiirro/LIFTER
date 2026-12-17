// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { IntakeSelection } from '../../components/client-record/IntakeSelection';
import { getMessages } from '../../lib/i18n';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const m = getMessages('en');
const copy = {
  title: m['intake.sel.title'],
  hint: m['intake.sel.hint'],
  label: m['intake.sel.label'],
  placeholder: m['intake.sel.placeholder'],
  close: m['intake.sel.close'],
  submit: m['intake.sel.submit'],
  pending: m['intake.sel.pending'],
  noForms: m['intake.sel.noForms'],
  staleTerms: m['intake.sel.staleTerms'],
  state: {
    none: m['intake.sel.state.none'],
    assigned: m['intake.sel.state.assigned'],
    waiting_for_approval: m['intake.sel.state.waiting_for_approval'],
    conflict: m['intake.sel.state.conflict'],
    not_found: m['intake.sel.state.not_found'],
    unavailable: m['intake.sel.state.unavailable'],
  },
};

function mount(
  forms: { id: string; title: { en: string; ar: string }; revision: number }[],
  initialSelection: {
    formId: string;
    versionNumber: number;
    state: 'assigned' | 'waiting_for_approval';
  } | null = null,
  hasPublishedForms = false,
) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(IntakeSelection, {
        workspaceId: 'w',
        clientId: 'c',
        forms,
        locale: 'en',
        copy,
        initialSelection,
        hasPublishedForms,
        select: vi.fn(),
      }),
    );
  });
  return host;
}

it('shows the none state and no automatic selection', () => {
  const host = mount([
    { id: 'f', title: { en: 'Intake', ar: 'استمارة' }, revision: 1 },
  ]);
  expect(host.textContent).toContain(copy.state.none);
  const submit = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === copy.submit,
  );
  expect(submit?.disabled).toBe(true);
});

it('explains when no published form exists', () => {
  const host = mount([]);
  expect(host.textContent).toContain(copy.noForms);
  expect(host.textContent).not.toContain(copy.staleTerms);
  expect(host.querySelector('button')).toBeNull();
});

it('explains older terms when published forms exist but none is assignable', () => {
  const host = mount([], null, true);
  expect(host.textContent).toContain(copy.staleTerms);
  expect(host.textContent).not.toContain(copy.noForms);
  expect(host.querySelector('button')).toBeNull();
  expect(host.querySelector('[role="status"]')).not.toBeNull();
});

it('restores a persisted selection and its state on load', () => {
  const host = mount(
    [{ id: 'f', title: { en: 'Intake', ar: 'استمارة' }, revision: 2 }],
    { formId: 'f', versionNumber: 2, state: 'waiting_for_approval' },
  );
  expect(host.textContent).toContain(copy.state.waiting_for_approval);
  expect(host.textContent).not.toContain(copy.state.none);
  const submit = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === copy.submit,
  );
  expect(submit?.disabled).toBe(false);
});
