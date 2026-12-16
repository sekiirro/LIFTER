'use client';

import type { Locale, ThemePreference } from '../../lib/design/preferences';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';

type SmokeAuthPreferencesClientProps = {
  locale: Locale;
  theme: ThemePreference;
  labels: {
    language: string;
    ar: string;
    en: string;
    close: string;
    theme: string;
    dark: string;
    light: string;
  };
};

export function SmokeAuthPreferencesClient({
  locale,
  theme: initialTheme,
  labels,
}: SmokeAuthPreferencesClientProps) {
  return (
    <>
      <div data-testid="smoke-language-select">
        <LanguageSwitcher value={locale} label={labels.language} scale={0.72} />
      </div>
      <div data-testid="smoke-theme-segmented">
        <ThemeSwitcher
          value={initialTheme}
          label={labels.theme}
          locale={locale}
          scale={0.72}
        />
      </div>
    </>
  );
}
