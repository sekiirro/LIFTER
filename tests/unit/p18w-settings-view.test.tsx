// @vitest-environment happy-dom
import { createElement } from 'react';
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

import { SettingsSidebarAccordion } from '../../components/settings/SettingsSidebarAccordion';
import { SettingsView } from '../../components/settings/SettingsView';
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
