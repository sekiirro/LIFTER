'use client';

import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { useDocumentTheme } from './useDocumentTheme';
import {
  serializePreferenceCookie,
  THEME_COOKIE,
  type ThemePreference,
} from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { CinematicSwitcher } from './CinematicSwitcher';
import { startThemeIrisTransition } from '../shell/transitions/transition-helpers';

export function ThemeSwitcher({
  value,
  locale = 'en',
  onChange,
  scale,
  useIrisTransition = false,
  keep = true,
}: {
  value: ThemePreference;
  label?: string;
  locale?: 'en' | 'ar';
  onChange?: (theme: 'dark' | 'light') => void;
  scale?: number;
  useIrisTransition?: boolean;
  /** False changes this page only and leaves the saved preference alone. */
  keep?: boolean;
}) {
  const currentLocale = useLocaleMessages(locale).locale;
  const documentTheme = useDocumentTheme();
  const [selection, setSelection] = useState<{
    base: ThemePreference;
    value: 'dark' | 'light';
  } | null>(null);
  const theme =
    selection?.base === value
      ? selection.value
      : value === 'system'
        ? documentTheme
        : value;
  const options = [
    {
      value: 'light',
      label: currentLocale === 'ar' ? 'الوضع الفاتح' : 'Light mode',
      content: <Sun size={20} aria-hidden="true" />,
      thumb: <Sun size={20} aria-hidden="true" />,
    },
    {
      value: 'dark',
      label: currentLocale === 'ar' ? 'الوضع الداكن' : 'Dark mode',
      content: <Moon size={20} aria-hidden="true" />,
      thumb: <Moon size={20} aria-hidden="true" />,
    },
  ] as const;

  const choose = (target: string) => {
    if ((target !== 'dark' && target !== 'light') || target === theme) return;
    const apply = () => {
      setSelection({ base: value, value: target });
      if (keep) {
        document.cookie = serializePreferenceCookie(THEME_COOKIE, target);
      }
      document.documentElement.dataset.theme = target;
      onChange?.(target);
    };
    if (useIrisTransition) startThemeIrisTransition(apply);
    else apply();
  };

  return (
    <CinematicSwitcher
      scale={scale}
      value={theme}
      options={options}
      label={
        currentLocale === 'ar'
          ? theme === 'dark'
            ? 'حوّل للوضع الفاتح'
            : 'حوّل للوضع الداكن'
          : `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`
      }
      onChange={choose}
      direction={currentLocale === 'ar' ? 'rtl' : 'ltr'}
      darkTheme={theme === 'dark'}
    />
  );
}
