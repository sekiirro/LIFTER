// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AmountSlider } from '../../components/forms/intake-controls/AmountSlider';
import { BenchoRollingCounter } from '../../components/forms/intake-controls/BenchoRollingCounter';
import { DynamicGrowInput } from '../../components/forms/intake-controls/DynamicGrowInput';
import { GlassRadioGroup } from '../../components/forms/intake-controls/GlassRadioGroup';
import { PresetSegmentedControl } from '../../components/forms/intake-controls/PresetSegmentedControl';
import { RatingScaleGroup } from '../../components/forms/intake-controls/RatingScaleGroup';
import { StatusPicker } from '../../components/forms/intake-controls/StatusPicker';
import { TagPreferenceInput } from '../../components/forms/intake-controls/TagPreferenceInput';
import { searchIntakeSuggestions } from '../../lib/forms/intake-suggestions';
import { N11_FEEDBACK_BANDS } from '../../lib/forms/n11-feedback';
import { getMessages } from '../../lib/i18n';

vi.mock('../../lib/forms/intake-suggestions', () => ({
  searchIntakeSuggestions: vi.fn(async () => []),
}));

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeAll(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof window !== 'undefined' && !window.matchMedia) {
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
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function mount(node: React.ReactElement) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(node);
  });
  return container;
}

function setNativeValue(el: HTMLInputElement, value: string) {
  const desc = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  );
  desc?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Intake redesign exact-source regression guards', () => {
  it('StatusPicker (Halaska two-segments) keeps unanswered distinct from No', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(StatusPicker, {
        name: 'B03',
        label: 'Chronic conditions',
        value: undefined,
        locale: 'en',
        onChange,
      }),
    );
    const radios = el.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0]?.getAttribute('aria-checked')).toBe('false');
    expect(radios[1]?.getAttribute('aria-checked')).toBe('false');
    act(() => {
      radios[1]?.click();
    });
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('BenchoRollingCounter supports direct decimal editing, localized digits, and Escape cancel', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(BenchoRollingCounter, {
        id: 'B04',
        label: 'Current weight',
        value: 78.5,
        unit: 'kg',
        min: 1,
        max: 300,
        step: 0.1,
        locale: 'en',
        onChange,
      }),
    );
    const spin = el.querySelector<HTMLElement>('[role="spinbutton"]')!;
    expect(spin.getAttribute('aria-valuenow')).toBe('78.5');

    // Enter opens direct input; Escape cancels without emitting
    act(() => {
      spin.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    const input = el.querySelector<HTMLInputElement>('input')!;
    act(() => {
      setNativeValue(input, '82.3');
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(onChange).not.toHaveBeenCalled();

    // Open again, enter Arabic-Indic digits + decimal and commit via Enter
    act(() => {
      el.querySelector<HTMLElement>('[role="spinbutton"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    const input2 = el.querySelector<HTMLInputElement>('input')!;
    act(() => {
      setNativeValue(input2, '٨٠.٤');
      input2.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenCalledWith(80.4);
  });

  it('BenchoRollingCounter never silently initializes an unanswered value', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(BenchoRollingCounter, {
        id: 'B04',
        label: 'Current weight',
        value: undefined,
        unit: 'kg',
        min: 1,
        max: 300,
        step: 0.1,
        locale: 'en',
        onChange,
      }),
    );
    expect(
      el.querySelector('[role="spinbutton"]')?.hasAttribute('aria-valuenow'),
    ).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('RatingScaleGroup (Ruixen id 8241) renders only real T03 options 1–6', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(RatingScaleGroup, {
        label: 'Training days per week',
        value: '4',
        choices: ['1', '2', '3', '4', '5', '6'],
        locale: 'en',
        onChange,
      }),
    );
    const radios = el.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios).toHaveLength(6);
    expect(radios[3]?.getAttribute('aria-checked')).toBe('true');
    act(() => {
      radios[5]?.click();
    });
    expect(onChange).toHaveBeenCalledWith('6');
  });

  it('PresetSegmentedControl (ddoemonn id 23552) does not falsely select a preset for custom durations', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(PresetSegmentedControl, {
        label: 'Workout duration',
        value: undefined,
        options: [
          { value: '45', label: '45m' },
          { value: '60', label: '1h' },
          { value: '90', label: '1h 30m' },
          { value: '120', label: '2h' },
        ],
        onValueChange: onChange,
      }),
    );
    const radios = [
      ...el.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ];
    expect(
      radios.every((r) => r.getAttribute('aria-checked') === 'false'),
    ).toBe(true);
  });

  it('GlassRadioGroup (Ravi Katiyar id 5408) binds localized real N10 options vertically', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(GlassRadioGroup, {
        label: 'Weigh food before or after cooking',
        choices: ['before', 'after', 'no_preference'],
        optionLabels: [
          { en: 'Before cooking', ar: 'قبل الطبخ' },
          { en: 'After cooking', ar: 'بعد الطبخ' },
          { en: 'No preference', ar: 'مش فارق معايا' },
        ],
        value: 'after',
        locale: 'en',
        onChange,
      }),
    );
    const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios).toHaveLength(3);
    expect(radios[1]?.checked).toBe(true);
    const firstLabel = el.querySelector<HTMLLabelElement>('label')!;
    act(() => {
      firstLabel.click();
    });
    expect(onChange).toHaveBeenCalledWith('before');
  });

  it('TagPreferenceInput freeEntryOnly (T07) disables catalog combobox and adds arbitrary phrases via Add button', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(TagPreferenceInput, {
        id: 'T07.liked',
        label: 'Exercises you like',
        value: [],
        tone: 'positive',
        freeEntryOnly: true,
        locale: 'en',
        onChange,
      }),
    );
    const input = el.querySelector<HTMLInputElement>('input')!;
    expect(input.getAttribute('role')).toBeNull();
    act(() => {
      setNativeValue(input, '  عقلة بوزن مضاف  ');
    });
    const addBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Add',
    )!;
    expect(addBtn).toBeDefined();
    act(() => {
      addBtn.click();
    });
    expect(onChange).toHaveBeenCalledWith(['عقلة بوزن مضاف']);
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(searchIntakeSuggestions).not.toHaveBeenCalled();
  });

  it('D3: BenchoRollingCounter flags invalid/out-of-range direct input via onValidityChange and recovers on Escape or valid edit', () => {
    const onChange = vi.fn();
    const onValidityChange = vi.fn();
    const el = mount(
      createElement(BenchoRollingCounter, {
        id: 'B04',
        label: 'Current weight',
        value: 78.5,
        unit: 'kg',
        min: 1,
        max: 300,
        step: 0.1,
        locale: 'en',
        onChange,
        onValidityChange,
      }),
    );
    expect(onValidityChange).toHaveBeenLastCalledWith(true);

    act(() => {
      el.querySelector<HTMLElement>('[role="spinbutton"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    const input = el.querySelector<HTMLInputElement>('input')!;
    act(() => {
      setNativeValue(input, '999');
    });
    expect(onValidityChange).toHaveBeenLastCalledWith(false);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('300');

    // Blur keeps error & invalid state rather than letting Next pass silently on 78.5
    act(() => {
      input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    });
    expect(onValidityChange).toHaveBeenLastCalledWith(false);
    expect(onChange).not.toHaveBeenCalled();

    // Non-numeric input stays invalid
    act(() => {
      setNativeValue(input, 'abc');
    });
    expect(onValidityChange).toHaveBeenLastCalledWith(false);

    // Valid value clears invalid state and commits
    act(() => {
      setNativeValue(input, '81.2');
    });
    expect(onValidityChange).toHaveBeenLastCalledWith(true);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenCalledWith(81.2);
  });

  it('D9: TagPreferenceInput freeEntryOnly preserves consecutive internal spaces and English/Arabic commas verbatim', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(TagPreferenceInput, {
        id: 'T07.liked',
        label: 'Exercises you like',
        value: [],
        tone: 'positive',
        freeEntryOnly: true,
        locale: 'en',
        onChange,
      }),
    );
    const input = el.querySelector<HTMLInputElement>('input')!;
    const phrase = 'Bench  Press,  Incline،  Pause';
    act(() => {
      setNativeValue(input, `  ${phrase}  `);
      // Typing comma must NOT prematurely split or commit in freeEntryOnly mode
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: ',', bubbles: true }),
      );
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: '،', bubbles: true }),
      );
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([phrase]);
  });

  it('D12: TagPreferenceInput keeps combobox role when freeEntryOnly is false (N09 food picker)', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(TagPreferenceInput, {
        id: 'N09.liked',
        label: 'Foods you like',
        value: [],
        tone: 'positive',
        autocompleteSource: 'foods',
        locale: 'en',
        onChange,
      }),
    );
    const input = el.querySelector<HTMLInputElement>('input')!;
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
  });

  it('R3-1: DynamicGrowInput attaches ResizeObserver / transition recalculation without throwing', () => {
    const callbacks: ResizeObserverCallback[] = [];
    const OrigRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const el = mount(
        createElement(DynamicGrowInput, {
          id: 'N06',
          kind: 'longText',
          label: 'Typical day',
          value:
            'Eggs for breakfast, chicken and rice for lunch, yogurt for dinner.',
          locale: 'en',
          onChange: vi.fn(),
        }),
      );
      const ta = el.querySelector('textarea')!;
      Object.defineProperty(ta, 'scrollHeight', {
        value: 96,
        configurable: true,
      });
      act(() => {
        callbacks.forEach((cb) => cb([], {} as ResizeObserver));
      });
      expect(ta.style.height).toBe('96px');
    } finally {
      globalThis.ResizeObserver = OrigRO;
    }
  });

  it('R3-2: AmountSlider keeps track, ticks, and bounds strictly LTR synchronized in AR locale', () => {
    const el = mount(
      createElement(AmountSlider, {
        id: 'N11',
        label: 'Hunger',
        value: 7,
        min: 0,
        max: 10,
        step: 1,
        locale: 'ar',
        onChange: vi.fn(),
      }),
    );
    const rootEl = el.querySelector('[data-slot="amount-slider"]')!;
    const groupEl = el.querySelector('[role="group"]')!;
    const pressed = [...groupEl.querySelectorAll('button')].filter(
      (b) => b.getAttribute('aria-pressed') === 'true',
    );
    expect(rootEl.getAttribute('dir')).toBe('ltr');
    expect(groupEl.getAttribute('dir')).toBe('ltr');
    expect(pressed).toHaveLength(1);
    expect(pressed[0]?.textContent?.trim()).toBe('7');
  });

  it('R5-A: BenchoRollingCounter +/- buttons support single accessible click activation without double increments', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(BenchoRollingCounter, {
        id: 'B04',
        label: 'Current weight',
        value: 78.5,
        unit: 'kg',
        min: 1,
        max: 300,
        step: 0.1,
        locale: 'en',
        onChange,
      }),
    );
    const [decBtn, incBtn] = [...el.querySelectorAll('button')];
    // Synthetic / assistive-tech click (no pointerdown)
    act(() => {
      incBtn!.click();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(78.6);
    act(() => {
      decBtn!.click();
    });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(78.5);
  });

  it('STOP4-3: DynamicGrowInput restores over-limit text, alert role, aria-describedby, and exact-limit announcement', () => {
    const enMessages = getMessages('en');
    const arMessages = getMessages('ar');

    // Under limit: no error, no aria-invalid
    const under = mount(
      createElement(DynamicGrowInput, {
        id: 'Q1',
        kind: 'shortText',
        label: 'Notes',
        value: 'hello',
        locale: 'en',
        charLimit: 10,
        onChange: vi.fn(),
      }),
    );
    const underTa = under.querySelector('textarea')!;
    expect(underTa.getAttribute('aria-invalid')).toBeNull();
    expect(under.querySelector('[role="alert"]')).toBeNull();
    expect(underTa.getAttribute('aria-describedby')).toMatch(/-count$/);

    // At exact limit: polite threshold announcement, no over-limit error
    const atLimit = mount(
      createElement(DynamicGrowInput, {
        id: 'Q1',
        kind: 'shortText',
        label: 'Notes',
        value: 'a'.repeat(10),
        locale: 'en',
        charLimit: 10,
        onChange: vi.fn(),
      }),
    );
    const atLimitTa = atLimit.querySelector('textarea')!;
    expect(atLimitTa.getAttribute('aria-invalid')).toBeNull();
    expect(atLimit.querySelector('[role="alert"]')).toBeNull();
    expect(
      atLimit.querySelector('[aria-live="polite"][aria-atomic="true"]')
        ?.textContent,
    ).toBe(enMessages['forms.limitReached']);

    // Over limit EN
    const overEn = mount(
      createElement(DynamicGrowInput, {
        id: 'Q1',
        kind: 'shortText',
        label: 'Notes',
        value: 'a'.repeat(11),
        locale: 'en',
        charLimit: 10,
        onChange: vi.fn(),
      }),
    );
    const overEnTa = overEn.querySelector('textarea')!;
    const overEnAlert = overEn.querySelector('[role="alert"]')!;
    expect(overEnTa.getAttribute('aria-invalid')).toBe('true');
    expect(overEnAlert.textContent).toBe(enMessages['forms.answerTooLong']);
    expect(overEnTa.getAttribute('aria-describedby')).toBe(
      `${overEn.querySelector('[data-over="true"]')!.id} ${overEnAlert.id}`,
    );

    // Over limit AR
    const overAr = mount(
      createElement(DynamicGrowInput, {
        id: 'Q1',
        kind: 'shortText',
        label: 'Notes',
        value: 'أ'.repeat(11),
        locale: 'ar',
        charLimit: 10,
        onChange: vi.fn(),
      }),
    );
    const overArTa = overAr.querySelector('textarea')!;
    const overArAlert = overAr.querySelector('[role="alert"]')!;
    expect(overArTa.getAttribute('aria-invalid')).toBe('true');
    expect(overArAlert.textContent).toBe(arMessages['forms.answerTooLong']);
    expect(overArTa.getAttribute('aria-describedby')).toBe(
      `${overAr.querySelector('[data-over="true"]')!.id} ${overArAlert.id}`,
    );
  });

  it('STOP4-4: N11 AmountSlider hides feedback on fresh load, shows it after selection, and shows it for saved answers (including 0)', () => {
    for (const locale of ['en', 'ar'] as const) {
      // Fresh load: no value selected
      const fresh = mount(
        createElement(AmountSlider, {
          id: 'N11',
          label: 'Hunger',
          value: undefined,
          min: 0,
          max: 10,
          step: 1,
          locale,
          onChange: vi.fn(),
        }),
      );
      const freshWrap = fresh.querySelector('[data-control="amount-slider"]')!;
      expect(freshWrap.getAttribute('data-answered')).toBe('false');
      const freshStatus = freshWrap.querySelector('[role="status"]')!;
      for (const band of N11_FEEDBACK_BANDS) {
        expect(freshStatus.textContent).not.toContain(band[locale]);
      }

      // User selection via tick buttons (bands 0, 3, 5, 7, 9)
      const onChange = vi.fn();
      const interactive = mount(
        createElement(AmountSlider, {
          id: 'N11',
          label: 'Hunger',
          value: undefined,
          min: 0,
          max: 10,
          step: 1,
          locale,
          onChange,
        }),
      );
      const ticks = [
        ...interactive.querySelectorAll<HTMLButtonElement>(
          '[role="group"] button',
        ),
      ];
      for (const score of [0, 3, 5, 7, 9]) {
        act(() => {
          ticks[score]!.click();
        });
        expect(onChange).toHaveBeenLastCalledWith(score);

        // Loaded with saved answer (including falsy 0)
        const saved = mount(
          createElement(AmountSlider, {
            id: 'N11',
            label: 'Hunger',
            value: score,
            min: 0,
            max: 10,
            step: 1,
            locale,
            onChange: vi.fn(),
          }),
        );
        const savedWrap = saved.querySelector(
          '[data-control="amount-slider"]',
        )!;
        const expected = N11_FEEDBACK_BANDS.find(
          (band) => score >= band.min && score <= band.max,
        )![locale];
        expect(savedWrap.getAttribute('data-answered')).toBe('true');
        expect(savedWrap.querySelector('[role="status"]')!.textContent).toBe(
          expected,
        );
        expect(
          savedWrap
            .querySelector('[role="slider"]')!
            .getAttribute('aria-valuetext'),
        ).toContain(expected);
      }
    }
  });
});
