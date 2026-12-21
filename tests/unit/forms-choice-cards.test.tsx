// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  QuestionControl,
  type LabeledQuestion,
} from '../../components/forms/QuestionFlow';
import { getMessages } from '../../lib/i18n';

vi.mock('next/image', () => ({
  default: () => null,
}));

const base: LabeledQuestion = {
  id: 'N01',
  sectionId: 's',
  type: 'singleChoice',
  required: false,
  title: { en: 'Main goal', ar: 'هدفك الأساسي' },
  choices: ['cut', 'bulk'],
  optionLabels: [
    { en: 'Cut', ar: 'تنشيف' },
    { en: 'Bulk', ar: 'تضخيم' },
  ],
};
const withDescriptions: LabeledQuestion = {
  ...base,
  optionDescriptions: [
    { en: 'Lose fat steadily', ar: 'تخسس دهون بالتدريج' },
    { en: 'Build size', ar: 'تزود حجمك' },
  ],
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeAll(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render(
  question: LabeledQuestion,
  value: string | undefined,
  onChange = vi.fn(),
  locale: 'en' | 'ar' = 'en',
) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      createElement(QuestionControl, {
        question,
        value,
        answers: {},
        profileValue: undefined,
        locale,
        messages: getMessages(locale),
        disabled: false,
        onChange,
      }),
    ),
  );
  return onChange;
}

describe('N01 single-choice cards', () => {
  it('renders a named radiogroup of cards with title + description', () => {
    render(withDescriptions, undefined);
    const group = container?.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Main goal');
    const radios = container?.querySelectorAll('input[type="radio"]');
    expect(radios).toHaveLength(2);
    const first = container?.querySelector('label');
    expect(first?.textContent).toContain('Cut');
    expect(first?.textContent).toContain('Lose fat steadily');
  });

  it('links each radio to its description for assistive tech', () => {
    render(withDescriptions, undefined);
    const radio = container?.querySelector('input[type="radio"]');
    const id = radio?.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    expect(container?.querySelector(`#${id}`)?.textContent).toBe(
      'Lose fat steadily',
    );
  });

  it('stores the stable key on selection and reflects the checked card', () => {
    const onChange = render(withDescriptions, 'bulk');
    const radios = container?.querySelectorAll<HTMLInputElement>(
      'input[type="radio"]',
    );
    expect(radios?.[1]?.checked).toBe(true);
    act(() => radios?.[0]?.click());
    expect(onChange).toHaveBeenCalledWith('cut', { viaArrowKey: false });
  });

  it('shares one radio name so arrow keys move within the group', () => {
    render(withDescriptions, undefined);
    const names = [
      ...(container?.querySelectorAll<HTMLInputElement>(
        'input[type="radio"]',
      ) ?? []),
    ].map((input) => input.name);
    expect(new Set(names)).toEqual(new Set(['N01']));
  });

  it('shows Arabic title and description in the Arabic locale', () => {
    render(withDescriptions, undefined, vi.fn(), 'ar');
    const first = container?.querySelector('label');
    expect(first?.textContent).toContain('تنشيف');
    expect(first?.textContent).toContain('تخسس دهون بالتدريج');
  });

  it('falls back to the plain group when there are no descriptions', () => {
    render(base, undefined);
    // Without descriptions the approved Lab glass radio group renders instead of cards.
    expect(
      container?.querySelector('[data-control="info-choice-cards"]'),
    ).toBeNull();
    expect(container?.querySelector('[role="radiogroup"]')).not.toBeNull();
    expect(container?.querySelector('[aria-describedby]')).toBeNull();
  });
});

describe('single-choice arrow-key selection (WCAG 3.2.2)', () => {
  function radios() {
    return [
      ...(container?.querySelectorAll<HTMLInputElement>(
        'input[type="radio"]',
      ) ?? []),
    ];
  }

  it('flags a selection made right after an arrow key so it will not auto-advance', () => {
    const onChange = render(withDescriptions, undefined);
    const [first, second] = radios();
    act(() => {
      first?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      );
      second?.click();
    });
    expect(onChange).toHaveBeenLastCalledWith('bulk', { viaArrowKey: true });
  });

  it('keeps auto-advance for Space/Enter and for pointer selection', () => {
    const onChange = render(withDescriptions, undefined);
    const [first, second] = radios();
    act(() => {
      first?.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
      );
      first?.click();
    });
    expect(onChange).toHaveBeenLastCalledWith('cut', { viaArrowKey: false });
    act(() => {
      first?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      );
      second?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      second?.click();
    });
    expect(onChange).toHaveBeenLastCalledWith('bulk', { viaArrowKey: false });
  });
});
