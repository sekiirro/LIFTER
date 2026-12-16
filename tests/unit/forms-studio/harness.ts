import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import {
  FormsStudio,
  type FormsStudioProps,
} from '../../../components/tp/forms-studio/FormsStudio';
import type {
  FormsStaffAdapter,
  FormsStaffSnapshot,
  StaffFormDraft,
} from '../../../lib/forms/staff-contracts';

export const draft: StaffFormDraft = {
  id: 'f-draft',
  title: { en: 'Intake draft', ar: 'مسودة' },
  sections: [
    { id: 's1', title: { en: 'Basics', ar: 'الأساسيات' } },
    { id: 's2', title: { en: 'Food', ar: 'الأكل' } },
  ],
  questions: [
    {
      id: 'q1',
      sectionId: 's1',
      type: 'boolean',
      required: true,
      label: { en: 'Any injury?', ar: 'عندك إصابة؟' },
    },
    {
      id: 'q2',
      sectionId: 's1',
      type: 'shortText',
      required: false,
      charLimit: 150,
      label: { en: 'Which one?', ar: '' },
      when: {
        mode: 'all',
        conditions: [{ questionId: 'q1', operator: 'equals', value: true }],
      },
    },
    {
      id: 'q3',
      sectionId: 's2',
      type: 'shortText',
      required: false,
      charLimit: 150,
      label: { en: 'Breakfast?', ar: 'الفطار؟' },
    },
  ],
  deadlineDays: 3,
  status: 'draft',
  revision: 4,
};

export const published: StaffFormDraft = {
  ...draft,
  id: 'f-pub',
  title: { en: 'Áccented live form', ar: 'إشتراك' },
  status: 'published',
  revision: 2,
};

export const snapshotOf = (
  forms: readonly StaffFormDraft[],
  defaultId: string | null = null,
): FormsStaffSnapshot => ({
  forms,
  assignments: [],
  defaultOnboardingFormId: defaultId,
});

export const fakeAdapter = (
  snapshot: FormsStaffSnapshot,
  overrides: Partial<FormsStaffAdapter> = {},
): FormsStaffAdapter => ({
  load: vi.fn(async () => snapshot),
  saveDraft: vi.fn(async (_r, form) => ({
    status: 'ok' as const,
    form: { ...form, status: 'draft' as const, revision: form.revision + 1 },
  })),
  publish: vi.fn(async () => ({ status: 'ok' as const, form: published })),
  retire: vi.fn(async () => ({
    status: 'ok' as const,
    form: { ...published, status: 'retired' as const },
  })),
  copy: vi.fn(async () => ({
    status: 'ok' as const,
    form: { ...draft, id: 'f-copy', revision: 0 },
  })),
  selectDefaultOnboardingForm: vi.fn(async () => ({ status: 'ok' as const })),
  ...overrides,
});

export function installDom() {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { CSS?: unknown }).CSS ??= { escape: (s: string) => s };
  Element.prototype.scrollIntoView ??= () => {};
  window.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
}

let root: Root | undefined;
let container: HTMLDivElement | undefined;

export async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

export async function render(
  adapter: FormsStaffAdapter,
  props: Partial<FormsStudioProps> = {},
) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      createElement(FormsStudio, {
        locale: 'en',
        role: 'wo',
        workspaceId: 'w1',
        adapter,
        ...props,
      }),
    );
  });
  await flush();
}

export async function unmount() {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  document.body.innerHTML = '';
  root = undefined;
}

export const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector);

export const byLabel = (label: string) => $(`[aria-label="${label}"]`)!;

export const button = (text: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent?.trim() === text,
  );

export async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
  await flush();
}

/** Radix tabs activate on mousedown, not click. */
export async function selectTab(name: string) {
  const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(
    (t) => t.textContent?.trim() === name,
  );
  if (!tab) throw new Error(`no tab ${name}`);
  await act(async () => {
    tab.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, button: 0 }),
    );
  });
  await flush();
}

export async function key(
  element: Element,
  k: string,
  init: KeyboardEventInit = {},
) {
  await act(async () => {
    element.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }),
    );
  });
  await flush();
}

export async function type(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  const proto = Object.getPrototypeOf(input);
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await flush();
}

export const openForm = (id: string) => click($(`[data-form-id="${id}"]`));
