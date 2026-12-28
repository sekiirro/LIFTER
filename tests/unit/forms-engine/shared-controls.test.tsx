// @vitest-environment jsdom
/** One engine, one set of controls: what a question is decides what draws it, everywhere. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatDateAnswer,
  parseDateAnswer,
} from '../../../components/forms/intake-controls/DateChoice';
import { NumberWithUnitInput } from '../../../components/forms/intake-controls/NumberWithUnitInput';
import { QuestionControlRegistry } from '../../../components/forms/intake-controls/QuestionControlRegistry';
import {
  rulerScale,
  TimeRuler,
} from '../../../components/forms/intake-controls/TimeRuler';
import { QuestionnaireHeader } from '../../../components/cp/questionnaire/QuestionnaireHeader';
import { arabicDuration } from '../../../lib/forms/duration';
import master from '../../../lib/forms/master-intake-definition.json';
import { KINDS, type KindId } from '../../../lib/forms/engine/kinds';
import type { FormAnswer } from '../../../lib/forms/types';
import { getMessages } from '../../../lib/i18n';

vi.mock('../../../app/(app)/actions', () => ({ signOut: vi.fn() }));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;

const EXPECTED: Partial<Record<KindId, string>> = {
  yesNo: 'halaska-two-segments',
  one: 'choice-chips',
  many: 'choice-chips',
  scale: 'amount-slider',
  weight: 'bencho-rolling-counter',
  measure: 'number-unit',
  number: 'number-unit',
  days: 'rating-scale-group',
  duration: 'time-ruler',
  height: 'height-scrubber',
  short: 'dynamic-grow',
  long: 'dynamic-grow',
  date: 'date-choice',
  body: 'anatomy-selector',
  tags: 'tag-preference-input',
  photos: 'elastic-body-fat-gallery',
  meals: 'rating-scale-group',
};
const draw = (kind: KindId, value?: FormAnswer) => {
  // Body pictures come only from the intake's own question, and need its gender answer first.
  const shape =
    kind === 'photos'
      ? master.questions.find((q) => q.id === 'N12')!
      : KINDS[kind].shape();
  return renderToStaticMarkup(
    createElement(QuestionControlRegistry, {
      question: {
        id: 'q',
        sectionId: 's',
        required: false,
        ...shape,
        title: { en: 'Q', ar: 'س' },
      } as never,
      value,
      answers: { B06: 'male' },
      locale: 'ar',
      messages: getMessages('ar'),
      disabled: false,
      onChange: () => {},
    }),
  );
};

let root: Root | undefined;
let box: HTMLDivElement | undefined;
const mount = (node: React.ReactElement) => {
  box = document.createElement('div');
  document.body.append(box);
  root = createRoot(box);
  act(() => root!.render(node));
  return box;
};
afterEach(() => {
  act(() => root?.unmount());
  box?.remove();
  root = undefined;
});

describe('one registry draws every answer', () => {
  it.each(Object.entries(EXPECTED) as [KindId, string][])(
    '%s is drawn by %s',
    (kind, control) => {
      expect(draw(kind)).toContain(`data-control="${control}"`);
    },
  );

  it('covers every kind a coach can add', () => {
    const silent: KindId[] = ['note', 'profile', 'age'];
    for (const kind of Object.values(KINDS))
      expect(kind.id in EXPECTED || silent.includes(kind.id), kind.id).toBe(
        true,
      );
  });

  it('is the only way any other file reaches a control', () => {
    const shared =
      /intake-controls\/(QuestionControlRegistry|TagPreferenceInput|IntakeSubmitButton|NextSendButton|RollingCounter)'/;
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? walk(path.join(dir, e.name))
          : /\.tsx?$/.test(e.name)
            ? [path.join(dir, e.name)]
            : [],
      );
    const strays = [...walk('components'), ...walk('app')]
      .filter((f) => !f.includes('intake-controls'))
      .flatMap((f) =>
        (
          readFileSync(f, 'utf8').match(
            /from '[^']*intake-controls\/[^']+'/g,
          ) ?? []
        )
          .filter((x) => !shared.test(x))
          .map((x) => `${f} ${x}`),
      );
    expect(strays).toEqual([]);
    expect(
      readFileSync('components/forms/QuestionFlow.tsx', 'utf8'),
    ).not.toMatch(/type="(date|range|number|radio|checkbox)"/);
  });
});

describe('answers keep their shape', () => {
  it('dates stay YYYY-MM-DD', () => {
    expect(formatDateAnswer(parseDateAnswer('2026-02-09')!)).toBe('2026-02-09');
    expect(parseDateAnswer('2026-02-30')).toBeUndefined();
    expect(parseDateAnswer('9/2/2026')).toBeUndefined();
    expect(draw('date', '2026-02-09')).toContain('2026');
  });

  it('a session ruler is unchanged and a night is read in hours', () => {
    expect(rulerScale(180)).toMatchObject({
      minor: 5,
      major: 30,
      axis: ['0', '45m', '90m', '135m', '180m'],
    });
    expect(rulerScale(180).clock(75)).toBe('75m');
    expect(rulerScale(720)).toMatchObject({
      minor: 15,
      major: 60,
      axis: ['0', '3h', '6h', '9h', '12h'],
    });
    expect(rulerScale(720).clock(450)).toBe('7:30');
  });

  it('the ruler still answers in minutes', () => {
    const onChange = vi.fn();
    const el = mount(
      createElement(TimeRuler, {
        label: 'q',
        value: 450,
        min: 0,
        max: 720,
        step: 15,
        presets: [420, 480],
        locale: 'ar',
        onChange,
      }),
    );
    const ruler = el.querySelector('[role=slider]')!;
    expect(ruler.getAttribute('aria-valuetext')).toBe('7 ساعات ونص');
    act(() => {
      ruler.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith(465);
  });

  it('says a duration the same way everywhere', () => {
    expect(
      [45, 60, 75, 90, 110, 120, 420, 435, 690].map((m) =>
        arabicDuration(m, 'دقيقة'),
      ),
    ).toEqual([
      '45 دقيقة',
      'ساعة',
      'ساعة وربع',
      'ساعة ونص',
      'ساعة و50 دقيقة',
      'ساعتين',
      '7 ساعات',
      '7 ساعات وربع',
      '11 ساعة ونص',
    ]);
  });
});

describe('trying a form leaves the coach alone', () => {
  it('language and sign-out do nothing outside the preview', async () => {
    const { signOut } = await import('../../../app/(app)/actions');
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response());
    const cookie = document.cookie;
    const el = mount(
      createElement(QuestionnaireHeader, { locale: 'ar', preview: true }),
    );
    act(() => {
      for (const b of el.querySelectorAll('button')) b.click();
    });
    expect(document.cookie).toBe(cookie);
    expect(fetcher).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });
});

describe('a number is judged when it is finished', () => {
  const setup = (value?: number) => {
    const onChange = vi.fn();
    const onValidityChange = vi.fn();
    const el = mount(
      createElement(NumberWithUnitInput, {
        id: 'w',
        label: 'q',
        value,
        min: 20,
        max: 250,
        step: 0.5,
        locale: 'ar',
        onChange,
        onValidityChange,
      }),
    );
    const input = el.querySelector('input')!;
    const type = (text: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    return { el, input, type, onChange, onValidityChange };
  };

  it('never keeps the first digit of a longer number as the answer', () => {
    const { el, input, type, onChange, onValidityChange } = setup();
    type('8');
    expect(onChange).not.toHaveBeenCalled();
    expect(onValidityChange).toHaveBeenLastCalledWith(false);
    expect(input.value).toBe('8');
    expect(el.querySelector('[role=alert]')).toBeNull();
    type('80');
    expect(onChange).toHaveBeenLastCalledWith(80);
    expect(onValidityChange).toHaveBeenLastCalledWith(true);
  });

  it('says what fits once the number is left too small, and at once when too big', () => {
    const { el, input, type, onChange } = setup();
    type('8');
    act(() => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(el.querySelector('[role=alert]')?.textContent).toBe(
      'اكتب رقم من 20 لـ 250',
    );
    type('999');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('drops an answer that is edited into something impossible', () => {
    const { type, onChange } = setup(80);
    type('800');
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
