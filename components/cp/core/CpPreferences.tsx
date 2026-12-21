'use client';

import { Moon, Sun } from 'lucide-react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useContext, useTransition } from 'react';
import {
  LOCALE_COOKIE,
  serializePreferenceCookie,
  THEME_COOKIE,
  type Locale,
} from '../../../lib/design/preferences';
import {
  originFromEventOrElement,
  startLocaleFadeTransition,
  startThemeIrisTransition,
} from '../../shell/transitions/transition-helpers';
import styles from './CpPreferences.module.css';
import { useThemePreference } from './useThemePreference';

/**
 * Compact language + theme controls for CP chrome. Same cookies and
 * behaviour as components/preferences/* (locale → router.refresh, theme →
 * data-theme), presented as two 44pt icon buttons.
 */
export function CpPreferences({
  locale,
  labels,
}: {
  locale: Locale;
  labels: { language: string; switchTo: string; dark: string; light: string };
}) {
  // Null-safe router read: these controls also render in static/unit contexts
  // with no app router mounted; there a full reload applies the locale.
  const router = useContext(AppRouterContext);
  const [pending, start] = useTransition();
  const { dark } = useThemePreference();

  const nextLocale: Locale = locale === 'ar' ? 'en' : 'ar';
  // Visible glyph leads the accessible name (WCAG 2.5.3), as in the WO LanguageSwitcher.
  const short = nextLocale === 'ar' ? 'ع' : 'EN';
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={`${styles.btn} cp-press`}
        aria-label={`${short} — ${labels.language}: ${labels.switchTo}`}
        aria-busy={pending}
        onClick={() => {
          document.cookie = serializePreferenceCookie(
            LOCALE_COOKIE,
            nextLocale,
          );
          if (router) {
            startLocaleFadeTransition(() => {
              start(() => router.refresh());
            });
          } else {
            window.location.reload();
          }
        }}
      >
        <span className={styles.lang} lang={nextLocale}>
          {short}
        </span>
      </button>
      <button
        type="button"
        className={`${styles.btn} cp-press`}
        aria-label={dark ? labels.light : labels.dark}
        aria-pressed={dark}
        onClick={(event) => {
          const next = dark ? 'light' : 'dark';
          const origin = originFromEventOrElement(event, event.currentTarget);
          startThemeIrisTransition(() => {
            document.cookie = serializePreferenceCookie(THEME_COOKIE, next);
            document.documentElement.dataset.theme = next;
          }, origin);
        }}
      >
        {dark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
      </button>
    </div>
  );
}
