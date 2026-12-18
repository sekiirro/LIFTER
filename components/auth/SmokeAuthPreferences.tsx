import { cookies } from 'next/headers';
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  parseLocale,
  parseTheme,
} from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { SmokeAuthPreferencesClient } from './SmokeAuthPreferencesClient';

export async function SmokeAuthPreferences() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  const m = getMessages(locale);

  return (
    <SmokeAuthPreferencesClient
      locale={locale}
      theme={theme}
      labels={{
        language: m['language.label'],
        ar: m['language.ar'],
        en: m['language.en'],
        close: m['auth.close'],
        theme: m['theme.label'],
        dark: m['theme.dark'],
        light: m['theme.light'],
      }}
    />
  );
}
