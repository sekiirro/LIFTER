// @vitest-environment happy-dom

import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { getCinematicThumbOffset } from '../../components/ui/CinematicSwitcher';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { applyClientLocale } from '../../lib/i18n/client';
import {
  LocaleProvider,
  useLocaleMessages,
} from '../../lib/i18n/LocaleProvider';
import { getMessages } from '../../lib/i18n';

describe('shared locale and theme cinematic controls', () => {
  it('uses a deterministic server snapshot for document-backed theme state', () => {
    document.documentElement.dataset.theme = 'dark';
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ThemeSwitcher value="system" locale="en" />
      </LocaleProvider>,
    );
    expect(markup).toContain('aria-label="Switch to dark mode"');
    delete document.documentElement.dataset.theme;
  });

  it('mirrors the selected thumb travel in RTL', () => {
    expect(getCinematicThumbOffset(0, 'ltr')).toBe(0);
    expect(getCinematicThumbOffset(1, 'ltr')).toBe(46);
    expect(getCinematicThumbOffset(0, 'rtl')).toBe(0);
    expect(getCinematicThumbOffset(1, 'rtl')).toBe(-46);
  });

  it('renders both controls through the same accessible upstream primitive without doubled labels', () => {
    const language = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <LanguageSwitcher value="en" />
      </LocaleProvider>,
    );
    const theme = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ThemeSwitcher value="light" locale="en" />
      </LocaleProvider>,
    );

    for (const markup of [language, theme]) {
      expect(markup).toContain('<button');
      expect(markup).toContain('type="button"');
      expect(markup.match(/aria-pressed=/gu)).toHaveLength(1);
    }
    expect(language).toContain('aria-label="EN AR — Language: Arabic"');
    expect(language.match(/>EN<|data-t="EN"/gu)).toHaveLength(1);
    expect(language.match(/>AR<|data-t="AR"/gu)).toHaveLength(1);
    expect(theme).toContain('aria-label="Switch to dark mode"');
  });

  it('applies locale and document direction immediately without a router refresh', async () => {
    const media = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    } as unknown as MediaQueryList);
    function LocalizedText() {
      return <span>{useLocaleMessages().messages['wo.home']}</span>;
    }
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <LocaleProvider initialLocale="en">
          <LanguageSwitcher value="en" />
          <LocalizedText />
        </LocaleProvider>,
      );
    });
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button')?.click(),
    );
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(container.textContent).toContain(getMessages('ar')['wo.home']);
    await act(async () => root.unmount());
    media.mockRestore();
    container.remove();
  });

  it('toggles theme state through a focusable native button', async () => {
    const media = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    } as unknown as MediaQueryList);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <LocaleProvider initialLocale="en">
          <ThemeSwitcher value="light" locale="en" />
        </LocaleProvider>,
      );
    });
    const button = container.querySelector<HTMLButtonElement>('button');
    expect(button?.type).toBe('button');
    button?.focus();
    expect(document.activeElement).toBe(button);
    await act(async () => button?.click());
    expect(
      container.querySelector(
        '[aria-label="Switch to light mode"][aria-pressed="true"]',
      ),
    ).not.toBeNull();
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button')?.click(),
    );
    expect(
      container.querySelector(
        '[aria-label="Switch to dark mode"][aria-pressed="false"]',
      ),
    ).not.toBeNull();
    await act(async () => root.unmount());
    media.mockRestore();
    container.remove();
  });

  it('updates server-origin home heading, navigation, and card copy both ways', async () => {
    function HomeLocaleRegression() {
      const { messages } = useLocaleMessages();
      return (
        <>
          <h1 data-testid="heading">{messages['wo.home']}</h1>
          <nav aria-label={messages['wo.navigation']}>
            <a>{messages['wo.clients']}</a>
          </nav>
          <article>
            <h2>{messages['wo.ops.collected']}</h2>
          </article>
        </>
      );
    }

    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <LocaleProvider initialLocale="ar">
          <HomeLocaleRegression />
        </LocaleProvider>,
      );
    });
    expect(container.textContent).toContain(getMessages('ar')['wo.home']);
    expect(container.textContent).toContain(getMessages('ar')['wo.clients']);
    expect(container.textContent).toContain(
      getMessages('ar')['wo.ops.collected'],
    );

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('lifter:locale-change', { detail: 'en' }),
      );
    });
    expect(container.textContent).toContain(getMessages('en')['wo.home']);
    expect(container.textContent).toContain(getMessages('en')['wo.clients']);
    expect(container.textContent).toContain(
      getMessages('en')['wo.ops.collected'],
    );

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('lifter:locale-change', { detail: 'ar' }),
      );
    });
    expect(container.textContent).toContain(getMessages('ar')['wo.home']);
    expect(container.textContent).toContain(getMessages('ar')['wo.clients']);
    expect(container.textContent).toContain(
      getMessages('ar')['wo.ops.collected'],
    );
    await act(async () => root.unmount());
    container.remove();
  });

  it('updates the document locale without overwriting explicit language islands', () => {
    document.body.innerHTML =
      '<p lang="ar" dir="rtl">الباقة <bdi lang="en" dir="ltr">Luna Pro</bdi></p>';
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';

    applyClientLocale('ar', document);

    expect(document.cookie).toContain('lifter_locale=ar');
    expect(document.documentElement).toMatchObject({ lang: 'ar', dir: 'rtl' });
    expect(document.querySelector('p')).toMatchObject({
      lang: 'ar',
      dir: 'rtl',
    });
    expect(document.querySelector('bdi')).toMatchObject({
      lang: 'en',
      dir: 'ltr',
      textContent: 'Luna Pro',
    });
  });
});
