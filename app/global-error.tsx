'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { FailedPage } from '../components/system-states/live';
import { LocaleProvider } from '../lib/i18n/LocaleProvider';
import './design/tokens.css';
import './globals.css';

/*
 * Last-resort runtime fallback: replaces the root layout, so it renders its own <html>/<body> and brings its own styles.
 * It asks nobody anything: language and theme come from the lifter_locale and lifter_theme cookies.
 */
function readLocale(): 'en' | 'ar' {
  if (typeof document === 'undefined') return 'ar';
  return /(?:^|;\s*)lifter_locale=en(?:;|$)/.test(document.cookie)
    ? 'en'
    : 'ar';
}

function readTheme(): 'light' | 'dark' | 'system' {
  if (typeof document === 'undefined') return 'system';
  if (/(?:^|;\s*)lifter_theme=dark(?:;|$)/.test(document.cookie)) return 'dark';
  if (/(?:^|;\s*)lifter_theme=light(?:;|$)/.test(document.cookie))
    return 'light';
  return 'system';
}

const subscribe = () => () => {};

export default function GlobalError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const locale = useSyncExternalStore(
    subscribe,
    readLocale,
    () => 'ar' as const,
  );
  const theme = useSyncExternalStore(
    subscribe,
    readTheme,
    () => 'system' as const,
  );
  useEffect(() => {
    document.title = 'LIFTER';
  }, []);
  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme={theme === 'system' ? undefined : theme}
    >
      <body>
        <LocaleProvider key={locale} initialLocale={locale}>
          <FailedPage retry={retry} alone />
        </LocaleProvider>
      </body>
    </html>
  );
}
