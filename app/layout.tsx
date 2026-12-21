import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import {
  dirFor,
  LOCALE_COOKIE,
  parseLocale,
  parseTheme,
  THEME_COOKIE,
} from '../lib/design/preferences';
import { LocaleProvider } from '../lib/i18n/LocaleProvider';
import { LocaleRefresh } from '../components/shell/LocaleRefresh';
import './design/tailwind-theme.css';
import './design/tokens.css';
import './design/shadcn-theme.css';
import './globals.css';

export const metadata: Metadata = { title: 'LIFTER' };

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const preferences = await cookies();
  const locale = parseLocale(preferences.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(preferences.get(THEME_COOKIE)?.value);
  return (
    <html
      lang={locale}
      dir={dirFor(locale)}
      data-theme={theme === 'system' ? undefined : theme}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          href="/fonts/apple/SF-Pro.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/apple/SF-Arabic.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try { if (localStorage.getItem('lifter.shell.sidebar-collapsed') === 'true') document.documentElement.dataset.sidebarCollapsed = 'true'; } catch {}",
          }}
        />
      </head>
      <body>
        <LocaleProvider initialLocale={locale}>
          <LocaleRefresh />
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
