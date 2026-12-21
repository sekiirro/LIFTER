// @vitest-environment jsdom
// M2 workspace sending tab, M11 new-form dialog, M12 search/sort, M13 retire, M14 weekly copy,
// M15 fixed onboarding deadline, M17 configuration banner.
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  $,
  byLabel,
  button,
  click,
  draft,
  fakeAdapter,
  flush,
  installDom,
  key,
  openForm,
  published,
  render,
  snapshotOf,
  type,
  unmount,
} from './harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const ids = () =>
  Array.from(document.querySelectorAll('[data-form-id]'), (el) =>
    el.getAttribute('data-form-id'),
  );
const delivery = {
  configureDelivery: vi.fn(async () => 'configured' as const),
  readSendingRules: vi.fn(async () => ({
    status: 'ok' as const,
    rules: { policies: [], approvedClients: [], schedulerActive: true },
  })),
  readWeekly: vi.fn(async () => ({
    status: 'ok' as const,
    current: { formId: 'f-pub', versionNumber: 2 },
    forms: [],
  })),
  configureWeekly: vi.fn(async () => ({ status: 'configured' as const })),
};
const menu = () =>
  Array.from(document.querySelectorAll('[role="menuitem"]'), (el) =>
    el.textContent?.trim(),
  );
const moreInBar = async () => {
  await act(async () => {
    $('.tfs-bar-tools [aria-label="More"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
  });
  await flush();
};

describe('forms studio library and parity actions', () => {
  beforeAll(installDom);
  afterEach(unmount);

  it('opens on the workspace-wide sending view, including the weekly form', async () => {
    await render(fakeAdapter(snapshotOf([draft, published])), {
      ...delivery,
      initialTab: 'rules',
    });
    expect(document.body.textContent).toContain('Delivery rules');
    expect(button('Change form')).toBeDefined();
  });

  it('searches without diacritics and sorts by status or name', async () => {
    await render(fakeAdapter(snapshotOf([published, draft])));
    expect(ids()).toEqual(['f-draft', 'f-pub']);
    await key(
      $<HTMLButtonElement>('button[aria-label="Sort forms"]')!,
      'Enter',
    );
    await flush();
    const sortByName = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((item) => item.textContent?.includes('By name'))!;
    await click(sortByName);
    await flush();
    expect(ids()).toEqual(['f-pub', 'f-draft']);
    const search = $<HTMLInputElement>('input[type="search"]')!;
    await type(search, 'accented');
    expect(ids()).toEqual(['f-pub']);
    await type(search, 'اشتراك');
    expect(ids()).toEqual(['f-pub']);
    await type(search, 'zzz');
    await click(button('Clear filters'));
    expect(ids()).toHaveLength(2);
  });

  it('creates a form with both titles', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]));
    await render(adapter);
    await click(button('New form'));
    const [en, ar] = Array.from(
      document.querySelectorAll<HTMLInputElement>('.fs-new-form input[dir]'),
    );
    await type(en!, 'Fresh');
    await type(ar!, 'جديدة');
    await click(button('Create draft'));
    expect($<HTMLInputElement>('.tfs-title-input')?.value).toBe('Fresh');
  });

  it('copies an existing form under the given titles', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]));
    await render(adapter);
    await click(button('New form'));
    await click($('.fs-new-form input[type="radio"]:not(:checked)'));
    await type($<HTMLInputElement>('.fs-new-form input[dir="ltr"]')!, 'Copied');
    await click(button('Create draft'));
    expect(adapter.copy).toHaveBeenCalledWith('wo', 'f-draft');
    expect($<HTMLInputElement>('.tfs-title-input')?.value).toBe('Copied');
  });

  it('lets a draft be retired', async () => {
    await render(fakeAdapter(snapshotOf([draft])));
    await openForm('f-draft');
    await moreInBar();
    expect(menu()).toContain('Retire');
  });

  it('blocks retire for the weekly form and warns before duplicating it', async () => {
    const adapter = fakeAdapter(snapshotOf([published]));
    await render(adapter, delivery);
    await openForm('f-pub');
    await moreInBar();
    expect(menu()).not.toContain('Retire');
    await click(
      Array.from(document.querySelectorAll('[role="menuitem"]')).find(
        (el) => el.textContent?.trim() === 'Duplicate form',
      ),
    );
    expect($('dialog[open]')?.textContent).toContain('new series');
    expect(adapter.copy).not.toHaveBeenCalled();
  });

  it('locks the deadline of the onboarding form and shows the setup banner', async () => {
    await render(
      fakeAdapter({
        ...snapshotOf([draft], 'f-draft'),
        defaultConfigurationError: true,
      }),
    );
    expect($('[role="alert"]')?.textContent).toContain('onboarding setup');
    await openForm('f-draft');
    await click(byLabel('Form settings'));
    expect($('input[type="number"]')).toBeNull();
    expect(document.body.textContent).toContain(
      'Fixed for the onboarding form',
    );
  });
});
