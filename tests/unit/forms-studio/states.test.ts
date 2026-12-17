// @vitest-environment jsdom
// Library, read-only and sending states carried over from the retired owner console.
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import {
  $,
  button,
  click,
  fakeAdapter,
  flush,
  installDom,
  openForm,
  published,
  render,
  selectTab,
  snapshotOf,
  unmount,
} from './harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const rules: FormsSendingRulesResult = {
  status: 'ok',
  rules: {
    policies: [
      {
        formId: 'f-pub',
        versionNumber: 2,
        audienceKind: 'new_clients',
        specificClientIds: [],
        triggerKind: 'joining',
        timing: { client_deadline_days: 4 },
        stopConditions: { frozen: true, inactive: true },
        configuredAt: '2027-01-01T10:00:00Z',
        updatedAt: '2027-01-02T10:00:00Z',
      },
    ],
    approvedClients: [],
    schedulerActive: false,
  },
};
const wired = (readSendingRules: () => Promise<FormsSendingRulesResult>) => ({
  readSendingRules,
  configureDelivery: vi.fn(async () => 'configured' as const),
  readWeekly: vi.fn(async () => ({
    status: 'ok' as const,
    current: null,
    forms: [],
  })),
});
const text = () => document.body.textContent ?? '';

describe('forms studio states', () => {
  beforeAll(installDom);
  afterEach(unmount);

  it('shows an honest empty state with a create action', async () => {
    await render(fakeAdapter(snapshotOf([])));
    expect(text()).toContain('No forms yet.');
    expect($('[data-form-id]')).toBeNull();
    expect(button('New form')).toBeDefined();
  });

  it('shows a load failure with retry that reloads', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue(snapshotOf([]));
    await render(fakeAdapter(snapshotOf([]), { load }));
    expect($('.tfs-empty[role="alert"]')).not.toBeNull();
    await click(button('Try again'));
    expect(load).toHaveBeenCalledTimes(2);
    expect($('.tfs-empty[role="alert"]')).toBeNull();
  });

  it('keeps a published form read-only: duplicate and retire only', async () => {
    await render(fakeAdapter(snapshotOf([published])));
    await openForm('f-pub');
    expect(button('Publish')).toBeUndefined();
    expect(button('Save')).toBeUndefined();
    expect($('[aria-label^="Question actions"]')).toBeNull();
    expect($<HTMLInputElement>('.tfs-title-input')?.readOnly).toBe(true);
    await act(async () => {
      $('.tfs-bar-tools [aria-label="More"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    await flush();
    const items = Array.from(
      document.querySelectorAll('[role="menuitem"]'),
      (el) => el.textContent?.trim(),
    );
    expect(items).toContain('Duplicate form');
    expect(items).toContain('Retire');
  });

  it('suppresses Retire on the onboarding form and explains why', async () => {
    await render(fakeAdapter(snapshotOf([published], 'f-pub')));
    await openForm('f-pub');
    expect(text()).toContain('New clients get this form during onboarding');
    await act(async () => {
      $('.tfs-bar-tools [aria-label="More"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    await flush();
    const items = Array.from(
      document.querySelectorAll('[role="menuitem"]'),
      (el) => el.textContent?.trim(),
    );
    expect(items).toContain('Duplicate form');
    expect(items).not.toContain('Retire');
  });

  it('shows the saved sending rules on the second tab', async () => {
    await render(
      fakeAdapter(snapshotOf([published])),
      wired(async () => rules),
    );
    await selectTab('Sending');
    const panel = $('[role="tabpanel"][data-state="active"]');
    expect(panel?.textContent).toContain(published.title.en);
    expect(panel?.textContent).toContain('4 days to answer');
    expect(panel?.textContent).toContain('New clients');
    expect(panel?.textContent).toContain('When they join');
    expect(panel?.textContent).toContain('Automatic sending is off');
  });

  it('without a wired sender shows that sending is unavailable, never invented rules', async () => {
    await render(fakeAdapter(snapshotOf([published])), {
      initialTab: 'rules',
    });
    expect($('[data-orphan-rule]')).toBeNull();
    expect(button('Change form')).toBeUndefined();
    expect($('.tfs-panel-empty')).not.toBeNull();
  });

  it('keeps the sending rules when the form list fails, and retries an unavailable read', async () => {
    const load = vi.fn().mockRejectedValue(new Error('forms down'));
    const read = vi
      .fn<() => Promise<FormsSendingRulesResult>>()
      .mockResolvedValueOnce({ status: 'unavailable' })
      .mockResolvedValue(rules);
    await render(fakeAdapter(snapshotOf([]), { load }), {
      ...wired(read),
      initialTab: 'rules',
    });
    expect(text()).toContain('Delivery rules are unavailable.');
    await click(
      Array.from(document.querySelectorAll('.fs-banner button')).at(0),
    );
    expect(read).toHaveBeenCalledTimes(2);
    expect($('[data-orphan-rule="f-pub"]')?.textContent).toContain(
      '4 days to answer',
    );
  });

  it('keeps listing forms under the onboarding setup banner', async () => {
    await render(
      fakeAdapter({
        ...snapshotOf([published]),
        defaultConfigurationError: true,
      }),
    );
    expect($('[role="alert"]')?.textContent).toContain('onboarding setup');
    expect($('[data-form-id="f-pub"]')).not.toBeNull();
  });
});
