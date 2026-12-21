// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../../lib/i18n';
import { CpQuestionnaire } from '../../components/cp/questionnaire/CpQuestionnaire';
import type {
  FormsClientAdapter,
  LabeledQuestion,
} from '../../components/forms/QuestionFlow';

const questions: LabeledQuestion[] = [
  {
    id: 'Q1',
    sectionId: 'basic',
    type: 'shortText',
    required: false,
    title: { en: 'Your occupation', ar: 'وظيفتك' },
  },
];

const sections = [{ id: 'basic', title: { en: 'Basics', ar: 'الأساسيات' } }];

function failingAdapter(): FormsClientAdapter {
  return {
    saveDraft: vi.fn(async () => ({ status: 'saved' as const, revision: 1 })),
    reloadDraft: vi.fn(async () => ({
      status: 'loaded' as const,
      revision: 1,
      answers: {},
    })),
    submit: vi.fn(async () => ({ status: 'error' as const })),
    correct: vi.fn(async () => ({ status: 'error' as const })),
  };
}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CpQuestionnaire submit error banner clearance', () => {
  it.each(['en', 'ar'] as const)(
    'places the submit error alert inside main with below-header placement (%s)',
    async (locale) => {
      const header = <header data-testid="intake-header">LIFTER</header>;
      render(
        <CpQuestionnaire
          locale={locale}
          sections={sections}
          questions={questions}
          adapter={failingAdapter()}
          assignmentId="00000000-0000-4000-8000-000000000001"
          header={header}
        />,
      );

      const submitBtn = screen.getByRole('button', {
        name: locale === 'ar' ? /إرسال/ : /submit/i,
      });
      fireEvent.click(submitBtn);

      const alert = await waitFor(() => screen.getByRole('alert'));
      expect(alert.getAttribute('data-tone')).toBe('error');
      expect(alert.getAttribute('data-notice-placement')).toBe('below-header');

      const headerEl = screen.getByTestId('intake-header');
      const mainEl = alert.closest('main');
      expect(mainEl).not.toBeNull();
      expect(headerEl.compareDocumentPosition(mainEl!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(headerEl.contains(alert)).toBe(false);
    },
  );

  it('keeps the notice sticky below the fixed header with mobile-safe offset in CSS', () => {
    const css = readFileSync(
      resolve(
        process.cwd(),
        'components/cp/questionnaire/CpQuestionnaire.module.css',
      ),
      'utf8',
    );
    expect(css).toContain(
      '--cpq-header-offset: max(84px, calc(env(safe-area-inset-top) + 76px));',
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*480px\)\s*\{[^}]*\.page\s*\{[^}]*--cpq-header-offset:\s*max\(76px,\s*calc\(env\(safe-area-inset-top\)\s*\+\s*68px\)\);/s,
    );
    expect(css).toMatch(
      /\.main\s*\{[^}]*padding-block:\s*var\(--cpq-header-offset\)/s,
    );
    expect(css).toMatch(
      /\.notice\s*\{[^}]*position:\s*sticky;[^}]*inset-block-start:\s*var\(--cpq-header-offset\);/s,
    );
  });
});

describe('save announcements', () => {
  const messages = getMessages('en');
  it.each(['error', 'conflict', 'saved'] as const)(
    'announces unsaved changes and %s',
    async (result) => {
      const adapter = failingAdapter();
      adapter.saveDraft = vi.fn(async () =>
        result === 'saved'
          ? { status: 'saved' as const, revision: 1 }
          : { status: result },
      );
      render(
        <CpQuestionnaire
          locale="en"
          sections={sections}
          questions={questions}
          adapter={adapter}
          assignmentId="00000000-0000-4000-8000-000000000001"
        />,
      );
      const status = screen.getByRole('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('aria-atomic')).toBe('true');
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: 'Teacher' },
      });
      expect(status.textContent).toBe(messages['forms.unsaved']);
      fireEvent.click(
        screen.getByRole('button', { name: messages['forms.saveNow'] }),
      );
      await waitFor(() =>
        expect(status.textContent).toBe(
          result === 'saved'
            ? 'Saved'
            : messages[
                result === 'error' ? 'forms.saveFailed' : 'forms.conflictTitle'
              ],
        ),
      );
    },
  );
});
