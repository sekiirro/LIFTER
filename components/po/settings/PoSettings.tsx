'use client';

/**
 * Settings of the Platform Owner, read by who feels the change: first what is only yours, then what a whole workspace
 * sees. Nothing here has a Save button. A workspace's look is seen here and changed in one place, Studio Appearance.
 */
import { ArrowDown } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useRef, useState, useSyncExternalStore } from 'react';
import {
  serializePreferenceCookie,
  THEME_COOKIE,
  type Locale,
  type ThemePreference,
} from '../../../lib/design/preferences';
import { useDocumentTheme } from '../../ui/useDocumentTheme';
import { useDeckContext } from '../deck/context';
import { setLocale } from '../deck/shared';
import { changeTheme } from '../deck/ThemeToggle';
import { Daylight } from './Daylight';
import { Looks } from './Looks';
import { Password } from './Password';
import type { SettingsPort } from './port';
import { useTyping } from './useTyping';
import { settingsWords } from './words';
import './settings.css';

const NIGHT = '(prefers-color-scheme: dark)';
const useDevice = () =>
  useSyncExternalStore<'light' | 'dark'>(
    (f) => {
      const q = matchMedia(NIGHT);
      q.addEventListener('change', f);
      return () => q.removeEventListener('change', f);
    },
    () => (matchMedia(NIGHT).matches ? 'dark' : 'light'),
    () => 'light',
  );
/** The stored choice. Without one the page has no theme of its own and follows the device. */
const useChoice = () =>
  useSyncExternalStore<ThemePreference>(
    (f) => {
      const o = new MutationObserver(f);
      o.observe(document.documentElement, { attributeFilter: ['data-theme'] });
      return () => o.disconnect();
    },
    () =>
      (document.documentElement.dataset.theme as ThemePreference | undefined) ??
      'system',
    () => 'light',
  );

export function PoSettings({ port }: { port: SettingsPort }) {
  const deck = useDeckContext();
  if (!deck) throw new Error('Settings outside the platform shell');
  const locale = deck.locale as Locale;
  const w = settingsWords(locale);
  const handing = useRef(0);
  const device = useDevice();
  const stored = useChoice();
  /* The check answers the press; the page follows with its own daybreak. */
  const [asked, setAsked] = useState<ThemePreference | null>(null);
  if (asked && asked === stored) setAsked(null);
  const choice = asked ?? stored;
  const painted = useDocumentTheme();
  const theme = stored === 'system' ? device : painted;
  /* The shell signs out: it also asks about unsaved work and forgets what it remembered here. */
  const { signing: leaving, signOut: out } = deck;

  useTyping();

  const pickTheme = (v: ThemePreference, from: HTMLElement | null) => {
    setAsked(v);
    window.clearTimeout(handing.current);
    if (v !== 'system') return changeTheme(v, from);
    /* First become what the device is, in the shell's own way, then hand the choice over to it. */
    if (theme !== device) changeTheme(device, from);
    const give = () => {
      document.cookie = serializePreferenceCookie(THEME_COOKIE, 'system');
      delete document.documentElement.dataset.theme;
    };
    handing.current = window.setTimeout(give, theme !== device ? 700 : 0);
  };
  return (
    <MotionConfig reducedMotion="user">
      <main className="ps">
        <header className="ps-top">
          <span className="ps-sign" aria-hidden>
            <svg viewBox="0 0 56 56" width="56" height="56">
              <circle cx="28" cy="28" r="16" />
              <circle cx="28" cy="28" r="5.5" />
            </svg>
          </span>
          <div>
            <h1>{w.title}</h1>
            <p>
              <bdi>{deck.profile.name}</bdi>
              {deck.profile.email ? (
                <bdi dir="ltr">{deck.profile.email}</bdi>
              ) : null}
              <span>{w.role}</span>
            </p>
          </div>
        </header>
        <div className="ps-both">
          <section aria-labelledby="ps-you">
            <header>
              <h2 id="ps-you">{w.you}</h2>
              <a className="ps-jump" href="#ps-looks">
                {w.looks}
                <ArrowDown size={16} aria-hidden />
              </a>
              <p>{w.youWhy}</p>
            </header>
            <Daylight value={choice} device={device} w={w} onPick={pickTheme} />
            <fieldset className="ps-tongue">
              <legend>{w.language}</legend>
              <div>
                {(['en', 'ar'] as const).map((l) => (
                  <label key={l} lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'}>
                    <input
                      type="radio"
                      name="ps-locale"
                      checked={locale === l}
                      onChange={() => setLocale(l)}
                    />
                    <b>{l === 'ar' ? 'العربية' : 'English'}</b>
                    <small>{w.langs[l]}</small>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="ps-account">
              <Password
                port={port}
                w={w}
                locale={locale}
                recovery="/auth/recovery"
              />
              <div className="ps-row">
                <div className="ps-row-top">
                  <span>
                    <b>{w.out}</b>
                    <small
                      role={leaving === 'failed' ? 'alert' : undefined}
                      data-bad={leaving === 'failed' || undefined}
                    >
                      {leaving === 'failed' ? w.outFailed : w.outWhy}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="ps-btn"
                    data-leave
                    aria-disabled={leaving === 'busy' || undefined}
                    onClick={out}
                  >
                    {leaving === 'busy' ? w.outBusy : w.out}
                  </button>
                </div>
              </div>
            </div>
          </section>
          <section aria-labelledby="ps-looks">
            <header>
              <h2 id="ps-looks">{w.looks}</h2>
              <p>{w.looksWhy}</p>
            </header>
            <Looks
              port={port}
              here={deck.ws?.id ?? null}
              keys={deck.single}
              w={w}
              locale={locale}
              theme={theme}
              editHref={(id) => deck.href({ key: 'look', ws: id })}
              newHref={deck.href({
                key: 'workspaces',
                href: '/workspaces?new=1',
              })}
            />
          </section>
        </div>
      </main>
    </MotionConfig>
  );
}
