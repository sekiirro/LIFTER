'use client';

import { useSyncExternalStore } from 'react';

/*
 * Last-resort runtime fallback: replaces the root layout, so it renders its own <html>/<body> and
 * cannot use providers, the shell or Tailwind. Self-contained, Apple-token-equivalent system
 * styling, EN/AR (Egyptian) from the lifter_locale cookie, light/dark from lifter_theme or OS.
 */
const COPY = {
  en: {
    title: 'Something went wrong',
    body: 'LIFTER hit an unexpected problem. Try again, or go back to the start.',
    retry: 'Try again',
    home: 'Go to home',
  },
  ar: {
    title: 'حصلت مشكلة',
    body: 'حصلت مشكلة مش متوقعة. حاول تاني، أو ارجع للرئيسية.',
    retry: 'حاول تاني',
    home: 'روح للرئيسية',
  },
} as const;

function readLocale(): 'en' | 'ar' {
  if (typeof document === 'undefined') return 'en';
  return /(?:^|;\s*)lifter_locale=ar(?:;|$)/.test(document.cookie)
    ? 'ar'
    : 'en';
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
    () => 'en' as const,
  );
  const theme = useSyncExternalStore(
    subscribe,
    readTheme,
    () => 'system' as const,
  );
  const t = COPY[locale];
  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme={theme === 'system' ? undefined : theme}
    >
      <head>
        <title>LIFTER</title>
        <style>{`
          :root { color-scheme: light dark; --bg:#fff; --fg:#000; --muted:#6c6c70; --fill:#f2f2f7; --tint:#0071e3; --red:#c20013; }
          :root[data-theme="light"] { color-scheme: light; }
          :root[data-theme="dark"] { color-scheme: dark; --bg:#000; --fg:#fff; --muted:#98989d; --fill:#2c2c2e; --tint:#409cff; --red:#ff6961; }
          @media (prefers-color-scheme: dark) { :root:not([data-theme]) { --bg:#000; --fg:#fff; --muted:#98989d; --fill:#2c2c2e; --tint:#409cff; --red:#ff6961; } }
          body { margin:0; min-height:100svh; display:grid; place-items:center; padding:24px; box-sizing:border-box; background:var(--bg); color:var(--fg);
            font-family:-apple-system,BlinkMacSystemFont,'SF Pro','SF Arabic','Segoe UI',system-ui,sans-serif; }
          main { max-width:28rem; text-align:center; display:grid; gap:12px; justify-items:center; }
          .icon { width:56px; height:56px; border-radius:9999px; display:grid; place-items:center; background:var(--fill); color:var(--red); font-size:26px; font-weight:700; }
          h1 { margin:0; font-size:22px; line-height:1.25; font-weight:700; }
          p { margin:0; font-size:17px; line-height:1.5; color:var(--muted); }
          .row { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin-top:12px; }
          button, a { min-height:44px; padding:0 20px; border-radius:10px; font:inherit; font-weight:500; display:inline-flex; align-items:center; text-decoration:none; border:0; cursor:pointer; }
          button { background:var(--tint); color:#fff; }
          a { background:var(--fill); color:var(--fg); }
          :focus-visible { outline:2px solid var(--tint); outline-offset:2px; }
        `}</style>
      </head>
      <body>
        <main role="alert">
          <span className="icon" aria-hidden>
            !
          </span>
          <h1>{t.title}</h1>
          <p>{t.body}</p>
          <div className="row">
            <button type="button" onClick={() => retry()}>
              {t.retry}
            </button>
            {/* Plain anchor on purpose: the root layout failed, so there is no router context and a full reload is the right recovery. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">{t.home}</a>
          </div>
        </main>
      </body>
    </html>
  );
}
