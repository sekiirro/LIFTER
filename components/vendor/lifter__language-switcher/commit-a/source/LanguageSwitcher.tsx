'use client';

import { parseLocale, type Locale } from '../../lib/design/preferences';
import { applyClientLocale } from '../../lib/i18n/client';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { CinematicSwitcher } from './CinematicSwitcher';
import { useDocumentTheme } from './useDocumentTheme';

export function LanguageSwitcher({
  value,
  label,
  onChange,
}: {
  value: Locale;
  label?: string;
  onChange?: (locale: Locale) => void;
}) {
  const { locale, messages } = useLocaleMessages(value);
  const documentTheme = useDocumentTheme();
  const selected = locale ?? value;
  const target = selected === 'en' ? 'ar' : 'en';
  const targetLabel = target === 'ar' ? 'العربية' : 'English';
  const options = [
    { value: 'en', label: 'English', content: 'EN', thumb: 'EN' },
    { value: 'ar', label: 'العربية', content: 'AR', thumb: 'AR' },
  ] as const;

  const choose = (candidate: string) => {
    const next = parseLocale(candidate);
    if (next === selected) return;
    const scroll = applyClientLocale(next, document);
    window.dispatchEvent(
      new CustomEvent('lifter:locale-change', {
        detail: { locale: next, scroll },
      }),
    );
    onChange?.(next);
  };

  return (
    <CinematicSwitcher
      value={selected}
      options={options}
      label={`${label ?? messages['language.label']} ${target.toUpperCase()} — ${targetLabel}`}
      onChange={choose}
      direction={selected === 'ar' ? 'rtl' : 'ltr'}
      darkTheme={documentTheme === 'dark'}
    />
  );
}
