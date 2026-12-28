// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));
vi.mock('../../app/(dashboard)/branding/upload-actions', () => ({
  uploadBrandingAsset: vi.fn(),
  removeBrandingAsset: vi.fn(),
}));

// happy-dom has no Web Animations: motion is replaced by plain elements (timing is covered by the vendor fidelity harness).
vi.mock('motion/react', async () => {
  const React = await import('react');
  const strip = (props: Record<string, unknown>) => {
    const rest = { ...props };
    for (const key of [
      'initial',
      'animate',
      'exit',
      'transition',
      'layout',
      'layoutId',
      'whileTap',
      'whileHover',
      'variants',
      'custom',
    ])
      delete rest[key];
    return rest;
  };
  const motion = new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        React.forwardRef(function MotionStub(
          props: Record<string, unknown>,
          ref,
        ) {
          return React.createElement(tag, { ...strip(props), ref });
        }),
    },
  );
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    MotionConfig: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => true,
  };
});

import { BrandingWorkbench } from '../../components/branding/BrandingWorkbench';
import { getMessages } from '../../lib/i18n';
import type {
  BrandingEditorActions,
  BrandingMutationResult,
} from '../../lib/branding/wo-editor';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const m = getMessages('en');
let root: Root | null = null;
let host: HTMLDivElement;

beforeAll(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  refresh.mockClear();
});

function mount(overrides: Partial<BrandingEditorActions> = {}, canEdit = true) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const actions: BrandingEditorActions = {
    save: vi.fn(async (): Promise<BrandingMutationResult> => ({
      ok: true,
      status: 'saved',
      revision: 5,
    })),
    publish: vi.fn(async (): Promise<BrandingMutationResult> => ({
      ok: true,
      status: 'published',
      revision: 2,
    })),
    ...overrides,
  };
  act(() => {
    root!.render(
      createElement(BrandingWorkbench, {
        locale: 'en',
        workspaceId: WS,
        workspaceName: 'P9 Cairo Studio',
        initial: {
          revision: 4,
          nameAr: 'آيرون',
          nameEn: 'Iron Gym',
          color: '#2563EB',
          bannerAltAr: '',
          bannerAltEn: '',
        },
        initialThumbnails: { logo: null, banner: null },
        published: { revision: 1, nameAr: 'آيرون', nameEn: 'Iron Gym' },
        canEdit,
        actions,
      }),
    );
  });
  return actions;
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const nameEn = () => host.querySelector('input[lang="en"]') as HTMLInputElement;
const publishButton = () =>
  [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(m['s93.set.publish']),
  ) as HTMLButtonElement | undefined;
const confirmButton = () =>
  [...document.querySelectorAll('dialog button')].find(
    (b) => b.textContent?.trim() === m['s93.set.publishConfirm'],
  ) as HTMLButtonElement | undefined;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  ) as HTMLButtonElement | undefined;

describe('P18W BrandingWorkbench', () => {
  it('shows no save bar until a field changes, then saves against the current revision and adopts the result', async () => {
    const actions = mount();
    expect(button(m['settings.toastSave'])).toBeUndefined();
    typeInto(nameEn(), 'Iron Gym 2');
    expect(host.textContent).toContain(m['settings.toastInitial']);
    await act(async () => {
      button(m['settings.toastSave'])!.click();
    });
    expect(actions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        expectedRevision: 4,
        nameEn: 'Iron Gym 2',
        color: '#2563EB',
      }),
    );
    expect(host.textContent).toContain(m['settings.toastSuccess']);
    expect(refresh).toHaveBeenCalled();
    // after success the next save carries the NEW revision (GAP-2)
    typeInto(nameEn(), 'Iron Gym 3');
    await act(async () => {
      button(m['settings.toastSave'])!.click();
    });
    expect(actions.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ expectedRevision: 5 }),
    );
  });

  it('blocks a save with both names empty and shows the validation message without calling the server', async () => {
    const actions = mount();
    typeInto(host.querySelector('input[lang="ar"]') as HTMLInputElement, '');
    typeInto(nameEn(), '');
    await act(async () => {
      button(m['settings.toastSave'])!.click();
    });
    expect(actions.save).not.toHaveBeenCalled();
    expect(host.textContent).toContain(m['s93.set.nameRequired']);
  });

  it.each([
    ['stale', m['branding.staleRevision']],
    ['invalid', m['s93.set.nameRequired']],
    ['unavailable', m['s93.set.unavailable']],
  ] as const)(
    'maps a %s save failure to its message and keeps the edit',
    async (code, text) => {
      mount({ save: vi.fn(async () => ({ ok: false, code }) as const) });
      typeInto(nameEn(), 'Changed');
      await act(async () => {
        button(m['settings.toastSave'])!.click();
      });
      expect(host.textContent).toContain(text);
      expect(nameEn().value).toBe('Changed');
    },
  );

  it('resets the fields to the saved baseline', () => {
    mount();
    typeInto(nameEn(), 'Changed');
    act(() => button(m['settings.toastReset'])!.click());
    expect(nameEn().value).toBe('Iron Gym');
  });

  it('publishes only after confirmation and only a saved draft (disabled while dirty)', async () => {
    const actions = mount();
    const publish = publishButton()!;
    expect(publish.disabled).toBe(false);
    typeInto(nameEn(), 'Changed');
    expect(publishButton()!.disabled).toBe(true);
    expect(host.textContent).toContain(m['s93.set.publishNeedsSave']);
    act(() => button(m['settings.toastReset'])!.click());
    await act(async () => {
      publishButton()!.click();
    });
    expect(actions.publish).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      m['s93.set.publishConfirmTitle'],
    );
    await act(async () => {
      confirmButton()!.click();
    });
    expect(actions.publish).toHaveBeenCalledWith({
      workspaceId: WS,
      expectedRevision: 4,
    });
    expect(host.textContent).toContain(m['settings.publishedSuccess']);
  });

  describe('when somebody else published the same part first', () => {
    const clash = {
      ok: false,
      code: 'clash',
      parts: [
        {
          part: 'colour',
          name: 'LIFTER',
          at: '2026-12-27T10:00:00Z',
          live: '#FF0000',
        },
        {
          part: 'nameEn',
          name: 'LIFTER',
          at: '2026-12-27T10:00:00Z',
          live: 'Their Gym',
        },
      ],
    } as const;
    const meet = async (over: Partial<BrandingEditorActions> = {}) => {
      const actions = mount({
        publish: vi
          .fn<BrandingEditorActions['publish']>()
          .mockResolvedValueOnce(clash as never)
          .mockResolvedValue({ ok: true, status: 'published', revision: 3 }),
        ...over,
      });
      await act(async () => publishButton()!.click());
      await act(async () => confirmButton()!.click());
      return actions;
    };
    const pick = (part: string, which: 0 | 1) =>
      act(() =>
        document
          .querySelectorAll<HTMLInputElement>(`[name="clash-${part}"]`)
          [which]!.click(),
      );
    const go = () => button(m['branding.clash.go'])!;
    const taken = (left: number) => ({
      take: vi.fn(async () => ({
        ok: true as const,
        left,
        values: {
          revision: 9,
          nameAr: 'آيرون',
          nameEn: 'Iron Gym',
          color: '#FF0000',
          bannerAltAr: '',
          bannerAltEn: '',
        },
        thumbnails: { logo: null, banner: null },
      })),
    });
    it('shows who, what is live and what is mine, and waits for every answer', async () => {
      const actions = await meet(taken(0));
      const box = document.querySelector<HTMLElement>('[data-branding-clash]')!;
      for (const text of [
        'LIFTER',
        '#FF0000',
        '#2563EB',
        'Their Gym',
        'Iron Gym',
      ])
        expect(box.textContent).toContain(text);
      expect(document.activeElement).toBe(box);
      expect(actions.publish).toHaveBeenCalledTimes(1);
      expect(publishButton()!.disabled).toBe(true);
      expect(go().disabled).toBe(true);
      pick('colour', 0);
      expect(go().disabled).toBe(true);
      pick('nameEn', 1);
      expect(go().disabled).toBe(false);
    });
    it('publishes mine over exactly those parts', async () => {
      const actions = await meet(taken(0));
      pick('colour', 1);
      pick('nameEn', 1);
      await act(async () => go().click());
      expect(actions.publish).toHaveBeenLastCalledWith({
        workspaceId: WS,
        expectedRevision: 4,
        over: ['colour', 'nameEn'],
      });
      expect(actions.take).not.toHaveBeenCalled();
      expect(document.querySelector('[data-branding-clash]')).toBeNull();
    });
    it('takes one and publishes the other in one go', async () => {
      const actions = await meet(taken(1));
      pick('colour', 0);
      pick('nameEn', 1);
      await act(async () => go().click());
      expect(actions.take).toHaveBeenCalledWith({
        workspaceId: WS,
        expectedRevision: 4,
        parts: ['colour'],
      });
      expect(actions.publish).toHaveBeenLastCalledWith({
        workspaceId: WS,
        expectedRevision: 9,
        over: ['nameEn'],
      });
    });
    it('publishes nothing when only what is live was chosen, and says so', async () => {
      const actions = await meet(taken(0));
      pick('colour', 0);
      pick('nameEn', 0);
      await act(async () => go().click());
      expect(actions.publish).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain(m['branding.clash.took']);
    });
  });

  it('reports a publish failure (invalid branding) and offers a retry', async () => {
    mount({
      publish: vi.fn(
        async () => ({ ok: false, code: 'invalid_branding' }) as const,
      ),
    });
    await act(async () => {
      publishButton()!.click();
    });
    await act(async () => {
      confirmButton()!.click();
    });
    expect(host.textContent).toContain(m['branding.invalidFields']);
  });

  it('blocks save on invalid or empty brand colour without reverting on blur (NC-P18W-01)', async () => {
    const actions = mount();
    const hexInput = host.querySelector(
      `input[aria-label="${m['s93.set.hexLabel']}"]`,
    ) as HTMLInputElement;
    expect(hexInput).toBeTruthy();

    act(() => {
      hexInput.focus();
    });
    typeInto(hexInput, '#NOTHEX');
    act(() => {
      hexInput.blur();
    });

    // Must not revert on blur, must show save bar, must disable publish, and must block save.
    expect(hexInput.value).toBe('#NOTHEX');
    expect(publishButton()!.disabled).toBe(true);
    const saveBtn = button(m['settings.toastSave']);
    expect(saveBtn).toBeDefined();
    await act(async () => {
      saveBtn!.click();
    });
    expect(actions.save).not.toHaveBeenCalled();
    expect(host.textContent).toContain(m['s93.set.colorInvalid']);

    // Clearing the hex field completely must also stay dirty and block save.
    typeInto(hexInput, '');
    await act(async () => {
      button(m['settings.toastSave'])!.click();
    });
    expect(actions.save).not.toHaveBeenCalled();
    expect(publishButton()!.disabled).toBe(true);

    // Reset restores the baseline hex.
    act(() => button(m['settings.toastReset'])!.click());
    expect(hexInput.value.toUpperCase()).toBe('#2563EB');
  });

  it('passes attached logo and banner thumbnails into BrandPreview (NC-P18W-17)', () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root!.render(
        createElement(BrandingWorkbench, {
          locale: 'en',
          workspaceId: WS,
          workspaceName: 'P9 Cairo Studio',
          initial: {
            revision: 4,
            nameAr: 'آيرون',
            nameEn: 'Iron Gym',
            color: '#2563EB',
            bannerAltAr: '',
            bannerAltEn: '',
          },
          initialThumbnails: {
            logo: '/api/branding/draft-image?role=logo',
            banner: '/api/branding/draft-image?role=banner',
          },
          published: null,
          canEdit: true,
          actions: { save: vi.fn(), publish: vi.fn() },
        }),
      );
    });
    expect(host.querySelector('[data-preview-logo="light"]')).not.toBeNull();
    expect(host.querySelector('[data-preview-banner="light"]')).not.toBeNull();
  });

  it('is fully read-only without edit rights: no uploads, no save bar, no publish', () => {
    mount({}, false);
    expect(host.querySelector('[data-upload-card]')).toBeNull();
    expect(publishButton()).toBeUndefined();
    expect(host.textContent).toContain(m['s93.set.readonlyTitle']);
    expect(
      (host.querySelector('input[lang="en"]') as HTMLInputElement).readOnly,
    ).toBe(true);
  });
});
