// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../app/(dashboard)/branding/upload-actions', () => ({
  uploadBrandingAsset: vi.fn(),
  removeBrandingAsset: vi.fn(),
}));

import { BrandAssetSlot } from '../../components/branding/BrandAssetSlot';
import { getMessages } from '../../lib/i18n';
import type { BrandingAssetActionResult } from '../../lib/branding/client-contract';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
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
});

function mount(role: 'logo' | 'banner', extra: Record<string, unknown> = {}) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const upload = vi.fn(async (): Promise<BrandingAssetActionResult> => ({
    ok: true,
    assetRole: role,
    newRevision: 9,
    thumbnailUrl: '/thumb.png',
  }));
  const remove = vi.fn(async (): Promise<BrandingAssetActionResult> => ({
    ok: true,
    assetRole: role,
    newRevision: 10,
    thumbnailUrl: null,
  }));
  const onResult = vi.fn();
  act(() => {
    root!.render(
      createElement(BrandAssetSlot, {
        locale: 'en',
        role,
        workspaceId: WS,
        expectedRevision: 8,
        thumbnailUrl: null,
        disabledReason: null,
        onResult,
        onPendingChange: vi.fn(),
        onReloadDraft: vi.fn(),
        uploadAction: upload,
        removeAction: remove,
        ...extra,
      }),
    );
  });
  return { upload, remove, onResult };
}

async function choose(file: File) {
  const input = host.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const png = (size = 1000) =>
  new File([new Uint8Array(size)], 'logo.png', { type: 'image/png' });
const m = getMessages('en');

describe('P18W BrandAssetSlot (F14b behaviour preserved)', () => {
  it('uploads a valid logo on selection against the current revision and reports the new revision', async () => {
    const { upload, onResult } = mount('logo');
    await choose(png());
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        expectedRevision: 8,
        assetRole: 'logo',
        identityOnlyConfirmed: false,
      }),
    );
    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true, newRevision: 9 }),
    );
    expect(host.querySelector('[data-upload-thumbnail="logo"]')).not.toBeNull();
    expect(host.textContent).toContain(m['branding.imageAttached']);
  });

  it('rejects the wrong type and an oversize file before any server call, with the approved message', async () => {
    const { upload } = mount('logo');
    await choose(
      new File([new Uint8Array(10)], 'a.gif', { type: 'image/gif' }),
    );
    expect(upload).not.toHaveBeenCalled();
    expect(host.textContent).toContain(m['branding.uploadFailed']);
    await choose(png(4 * 1024 * 1024 + 1));
    expect(upload).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      m['branding.uploadFailed'],
    );
  });

  it('requires the identity-only confirmation before a banner uploads, then uploads the selected file', async () => {
    const { upload } = mount('banner');
    await choose(png());
    expect(upload).not.toHaveBeenCalled();
    expect(host.textContent).toContain(m['branding.identityOnlyRequired']);
    const box = host.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    await act(async () => {
      box.click();
    });
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        assetRole: 'banner',
        identityOnlyConfirmed: true,
      }),
    );
  });

  it('shows a stale revision with a reload action and server failures with a retry', async () => {
    const stale = mount('logo', {
      uploadAction: vi.fn(
        async () => ({ ok: false, code: 'stale_revision' }) as const,
      ),
    });
    await choose(png());
    expect(host.textContent).toContain(m['branding.staleRevision']);
    expect(host.textContent).toContain(m['branding.reloadDraft']);
    expect(stale.onResult).toHaveBeenCalledWith({
      ok: false,
      code: 'stale_revision',
    });
    act(() => root?.unmount());
    host.remove();
    mount('logo', {
      uploadAction: vi.fn(
        async () => ({ ok: false, code: 'server_error' }) as const,
      ),
    });
    await choose(png());
    expect(host.textContent).toContain(m['branding.retryImage']);
  });

  it('asks for confirmation before removing an attached image', async () => {
    const { remove } = mount('logo', { thumbnailUrl: '/t.png' });
    const x = host.querySelector(
      `button[aria-label="${m['branding.removeImage']}"]`,
    ) as HTMLButtonElement;
    await act(async () => {
      x.click();
    });
    expect(remove).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(m['s93.set.removeTitle']);
    const confirm = [...document.querySelectorAll('dialog button')].find(
      (b) => b.textContent === m['branding.removeImage'],
    ) as HTMLButtonElement | undefined;
    expect(confirm).toBeDefined();
    await act(async () => {
      confirm!.click();
    });
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({ assetRole: 'logo', expectedRevision: 8 }),
    );
  });
});
