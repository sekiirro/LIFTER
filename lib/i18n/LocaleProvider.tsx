'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { dirFor, type Locale } from '../design/preferences';
import { ar } from './messages/ar';
import { en } from './messages/en';
import type { Messages } from './index';

type LocaleState = { locale: Locale; messages: Messages };
const LocaleContext = createContext<LocaleState | null>(null);

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocale] = useState(initialLocale);
  const pendingScrollRestore = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onLocaleChange = (event: Event) => {
      const detail = (
        event as CustomEvent<
          Locale | { locale: Locale; scroll: { x: number; y: number } }
        >
      ).detail;
      const next = typeof detail === 'string' ? detail : detail.locale;
      if (next === 'en' || next === 'ar') {
        if (typeof detail !== 'string')
          pendingScrollRestore.current = detail.scroll;
        setLocale(next);
      }
    };
    window.addEventListener('lifter:locale-change', onLocaleChange);
    return () =>
      window.removeEventListener('lifter:locale-change', onLocaleChange);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dirFor(locale);
    const scroll = pendingScrollRestore.current;
    if (!scroll) return;
    window.scrollTo(scroll.x, scroll.y);
    pendingScrollRestore.current = null;
  }, [locale]);

  const value = useMemo(
    () => ({ locale, messages: locale === 'en' ? en : ar }),
    [locale],
  );
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocaleMessages(fallbackLocale: Locale = 'ar') {
  const value = useContext(LocaleContext);
  return (
    value ?? {
      locale: fallbackLocale,
      messages: fallbackLocale === 'en' ? en : ar,
    }
  );
}
