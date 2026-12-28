'use client';

import { flushSync } from 'react-dom';
import { parseLocale, type Locale } from '../../lib/design/preferences';
import { captureClientLocale } from '../../lib/i18n/client';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { CinematicSwitcher } from './CinematicSwitcher';
import { useDocumentTheme } from './useDocumentTheme';
import { startLocaleFadeTransition } from '../shell/transitions/transition-helpers';

export function LanguageSwitcher({
  value,
  label,
  onChange,
  scale,
  useLocaleFade = false,
  keep = true,
}: {
  value: Locale;
  label?: string;
  onChange?: (locale: Locale) => void;
  scale?: number;
  useLocaleFade?: boolean;
  /** False changes this page only and leaves the saved preference alone. */
  keep?: boolean;
}) {
  const { locale, messages } = useLocaleMessages(value);
  const documentTheme = useDocumentTheme();
  const selected = locale ?? value;
  const target = selected === 'en' ? 'ar' : 'en';
  const targetLabel =
    target === 'ar' ? messages['language.ar'] : messages['language.en'];
  const options = [
    { value: 'en', label: messages['language.en'], content: 'EN', thumb: 'EN' },
    { value: 'ar', label: messages['language.ar'], content: 'AR', thumb: 'AR' },
  ] as const;

  const choose = (candidate: string) => {
    const next = parseLocale(candidate);
    if (next === selected) return;
    const scroll = keep
      ? captureClientLocale(next, document)
      : captureClientLocale(next, document, false);
    const apply = () =>
      flushSync(() => {
        window.dispatchEvent(
          new CustomEvent('lifter:locale-change', {
            detail: { locale: next, scroll },
          }),
        );
      });
    if (useLocaleFade) {
      startLocaleFadeTransition(apply);
    } else {
      const canFade =
        typeof document.startViewTransition === 'function' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (canFade) document.startViewTransition(apply);
      else apply();
    }
    onChange?.(next);
  };

  return (
    <CinematicSwitcher
      scale={scale}
      value={selected}
      options={options}
      label={`EN AR — ${label ?? messages['language.label']}: ${targetLabel}`}
      onChange={choose}
      direction={selected === 'ar' ? 'rtl' : 'ltr'}
      darkTheme={documentTheme === 'dark'}
    />
  );
}
