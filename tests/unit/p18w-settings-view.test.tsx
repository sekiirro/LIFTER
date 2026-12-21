// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../app/(dashboard)/branding/upload-actions', () => ({
  uploadBrandingAsset: vi.fn(),
  removeBrandingAsset: vi.fn(),
}));
vi.mock('../../app/(app)/workspaces/actions', () => ({
  createWorkspaceAction: vi.fn(),
}));

import { SettingsSidebarAccordion } from '../../components/settings/SettingsSidebarAccordion';
import { SettingsView } from '../../components/settings/SettingsView';
import { WorkspacesView } from '../../components/workspaces/WorkspacesView';
import { BrandPreview } from '../../components/branding/BrandPreview';
import { getMessages } from '../../lib/i18n';

const actions = { save: vi.fn(), publish: vi.fn() };
const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const props = {
  locale: 'en' as const,
  theme: 'light' as const,
  workspaceId: WS,
  workspaces: [{ id: WS, name: 'P9 Cairo Studio' }],
  initial: {
    revision: 2,
    nameAr: 'آيرون جيم',
    nameEn: 'Iron Gym',
    color: '#A3E635',
    bannerAltAr: '',
    bannerAltEn: '',
  },
  initialThumbnails: { logo: null, banner: null },
  published: { revision: 1, nameAr: 'آيرون جيم', nameEn: 'Iron Gym' },
  userEmail: 'ahmed@irongym.local',
  platformOwner: false,
  actions,
};

describe('P18W SettingsView', () => {
  afterEach(() => cleanup());

  it('renders every section of the WO settings with the draft values and revisions', async () => {
    const user = userEvent.setup();
    const { container } = render(createElement(SettingsView, props));
    const navigation = screen.getByRole('navigation', {
      name: 'Settings sections',
    });
    for (const section of ['Workspace & Branding', 'Preferences', 'Account'])
      expect(navigation.textContent).toContain(section);

    expect(container.innerHTML).toContain('value="Iron Gym"');
    expect(container.innerHTML).toContain('data-branding-workbench');
    expect(container.innerHTML).toContain('data-upload-card="logo"');
    expect(container.innerHTML).toContain('data-upload-card="banner"');
    expect(container.innerHTML).toContain('data-current-published');
    expect(container.textContent).toContain(
      getMessages('en')['settings.revisionLabel'],
    );
    expect(container.textContent).toContain('2');
    expect(container.textContent).toContain('1');
    expect(container.innerHTML.toLowerCase()).not.toContain('readonly=""');

    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByText('ahmed@irongym.local')).toBeTruthy();
    expect(
      screen.getByText(getMessages('en')['settings.accountRoleWo']),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Preferences' }));
    expect(
      screen.getByRole('heading', { name: 'Theme & Language' }),
    ).toBeTruthy();
  });

  it('is read-only for the platform owner (settings actions are WO-only), with no uploads and no publish, and links to workspaces', async () => {
    const user = userEvent.setup();
    const { container } = render(
      createElement(SettingsView, { ...props, platformOwner: true }),
    );
    expect(container.querySelector('a[href="/workspaces"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(container.innerHTML).not.toContain('data-branding-workbench');
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(container.textContent).not.toContain('Publish branding');
    expect(screen.getByText(getMessages('en')['s93.set.rolePo'])).toBeTruthy();
  });

  it('keeps Arabic RTL with Egyptian copy, pure Arabic hex label, and bidi-isolated names', () => {
    const html = renderToStaticMarkup(
      createElement(SettingsView, { ...props, locale: 'ar' }),
    );
    const m = getMessages('ar');
    expect(html).toContain('<main dir="rtl"');
    expect(html).toContain(m['s93.set.subtitle']);
    expect(html).toContain('<bdi dir="auto">P9 Cairo Studio</bdi>');
    expect(html).not.toContain('Hex');
    expect(html).toContain(m['s93.set.hexLabel']);
  });

  it('uses h2 accordion headers so heading hierarchy stays valid (NC-P18W-05)', () => {
    const html = renderToStaticMarkup(
      createElement(SettingsSidebarAccordion, {
        navLabel: 'Sections',
        activeItem: 'identity',
        sections: [
          {
            value: 'a',
            label: 'Workspace',
            icon: 'branding',
            items: [{ id: 'identity', label: 'Identity', href: '#identity' }],
          },
        ],
      }),
    );
    expect(html).toContain('aria-current="location"');
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('<h2');
    expect(html).not.toContain('<h3');
  });
});

describe('P18W BrandPreview', () => {
  it('shows light and dark treatments and explains a contrast adjustment accurately', () => {
    const m = getMessages('en');
    const html = renderToStaticMarkup(
      createElement(BrandPreview, {
        color: '#A3E635',
        name: 'Iron Gym',
        messages: m,
      }),
    );
    expect(html).toContain('data-preview-mode="light"');
    expect(html).toContain('data-preview-mode="dark"');
    expect(html).toContain('data-contrast-note');
    expect(html).toContain('#A3E635');
    const ok = renderToStaticMarkup(
      createElement(BrandPreview, { color: '#0071E3', name: 'X', messages: m }),
    );
    expect(ok).toContain('data-contrast-note');
    expect(ok).toContain('#2082F5');
  });
});

describe('P18W WorkspacesView', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
  });

  const rows = [
    {
      id: 'w1',
      name: 'P9 Cairo Studio',
      slug: 'p9-cairo-studio',
      createdAt: '2026-11-02T10:00:00Z',
    },
    { id: 'w2', name: 'Iron Gym', slug: 'iron-gym', createdAt: null },
  ];
  it('lists every workspace with slug, date, accessible placeholder, and no item dividers', () => {
    const html = renderToStaticMarkup(
      createElement(WorkspacesView, { locale: 'en', workspaces: rows }),
    );
    expect(html).toContain('data-workspace-id="w1"');
    expect(html).toContain('data-workspace-id="w2"');
    expect(html).toContain('p9-cairo-studio');
    expect(html).toContain('href="/settings?workspace=w1"');
    expect(html).toContain('href="/branding?workspace=w2"');
    expect(html).toContain('2 workspaces');
    expect(html).toContain('placeholder:text-label-secondary');
    expect(html).not.toContain('placeholder:text-label-tertiary');
    expect(html).not.toContain('divide-y');
  });
  it('shows the empty state with a create action when there are none', () => {
    const html = renderToStaticMarkup(
      createElement(WorkspacesView, { locale: 'en', workspaces: [] }),
    );
    expect(html).toContain(getMessages('en')['s93.ws.empty']);
    expect(html).not.toContain('data-workspace-id');
  });

  it('shows a localized no-results state with clear action when search has zero matches (NC-P18W-08)', () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root!.render(
        createElement(WorkspacesView, { locale: 'ar', workspaces: rows }),
      );
    });
    const search = host.querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    act(() => {
      setter.call(search, 'zzznomatch');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const m = getMessages('ar');
    expect(host.textContent).toContain(m['s93.lb.noWorkspaceMatch']);
    const clearBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(m['s93.food.clear']),
    );
    expect(clearBtn).toBeDefined();
    act(() => clearBtn!.click());
    expect(host.querySelectorAll('[data-workspace-id]').length).toBe(2);
  });

  it('validates invalid workspace slug inline in Arabic without native reportValidity (NC-P18W-03)', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root!.render(
        createElement(WorkspacesView, { locale: 'ar', workspaces: rows }),
      );
    });
    const m = getMessages('ar');
    const newBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(m['workspaces.new']),
    )!;
    act(() => newBtn.click());
    const nameInput = document.querySelector(
      'input[name="name"]',
    ) as HTMLInputElement;
    const slugInput = document.querySelector(
      'input[name="slug"]',
    ) as HTMLInputElement;
    expect(slugInput.hasAttribute('pattern')).toBe(false);
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    act(() => {
      setter.call(nameInput, 'Test Studio');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      setter.call(slugInput, 'BAD SLUG!');
      slugInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const form = document.querySelector('form') as HTMLFormElement;
    const reportSpy = vi.spyOn(form, 'reportValidity');
    await act(async () => {
      form.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    expect(reportSpy).not.toHaveBeenCalled();
    expect(slugInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(m['workspaces.slugHint']);
  });
});
