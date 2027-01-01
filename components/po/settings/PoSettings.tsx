'use client';

/**
 * Settings, read by who feels the change: what is only yours, and what a whole workspace sees. Nothing that is yours has
 * a Save button. The Platform Owner starts with their own and finds every workspace's look beside it; the owner of one
 * workspace starts with its look, which is what they come for.
 */
import { ArrowDown } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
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
import { settingsWords, type SettingsWords } from './words';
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

type Around = {
  w: SettingsWords;
  locale: Locale;
  theme: 'light' | 'dark';
  deck: NonNullable<ReturnType<typeof useDeckContext>>;
};
export function Settings({
  port,
  first = 'you',
  who,
  children,
}: {
  port: Pick<SettingsPort, 'changePassword'>;
  /** What the page opens with. The other part follows, and a phone gets a way straight to it. */
  first?: 'you' | 'look';
  /** The person's role under their name, where neither owner's word fits (a coach). */
  who?: string;
  /** The part a whole workspace sees. Left out (a coach): the page is only what is yours. */
  children?: (around: Around) => ReactNode;
}) {
  const deck = useDeckContext();
  if (!deck) throw new Error('Settings outside its shell');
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
  const own = first === 'look';
  const jump = (to: 'you' | 'looks') => (
    <a className="ps-jump" href={`#ps-${to}`}>
      {to === 'you' ? w.you : own ? w.look : w.looks}
      <ArrowDown size={16} aria-hidden />
    </a>
  );
  const you = (
    <section key="you" className="ps-you" aria-labelledby="ps-you">
      <header>
        <h2 id="ps-you">{w.you}</h2>
        {own || !children ? null : jump('looks')}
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
        <Password port={port} w={w} locale={locale} recovery="/auth/recovery" />
        <div className="ps-row ps-keys">
          <div className="ps-row-top">
            <span>
              <b id="ps-keys">{w.keys}</b>
              <small>
                {w.keysWhy}{' '}
                <button
                  type="button"
                  className="ps-more"
                  onClick={() => deck.setHelp(true)}
                >
                  {w.keysAll}
                </button>
              </small>
            </span>
            <button
              type="button"
              role="switch"
              className="ps-switch"
              aria-checked={deck.single}
              aria-labelledby="ps-keys"
              onClick={() => deck.setSingle(!deck.single)}
            >
              <i aria-hidden />
            </button>
          </div>
        </div>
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
  );
  const looks = children ? (
    <section key="looks" className="ps-all" aria-labelledby="ps-looks">
      <header>
        <h2 id="ps-looks">{own ? w.look : w.looks}</h2>
        {own ? jump('you') : null}
        <p>
          {own ? w.lookWhy : w.looksWhy}
          {own ? <span className="ps-wide"> {w.lookLifter}</span> : null}
        </p>
      </header>
      {children({ w, locale, theme, deck })}
    </section>
  ) : null;
  return (
    <MotionConfig reducedMotion="user">
      <main className="ps" data-first={first} data-alone={!looks || undefined}>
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
              <span>{who ?? (own ? w.owner : w.role)}</span>
            </p>
          </div>
        </header>
        <div className="ps-both">{own ? [looks, you] : [you, looks]}</div>
      </main>
    </MotionConfig>
  );
}

/** The Platform Owner's: every workspace's look is seen here and changed in one place, Studio Appearance. */
export function PoSettings({ port }: { port: SettingsPort }) {
  return (
    <Settings port={port}>
      {({ w, locale, theme, deck }) => (
        <Looks
          port={port}
          here={deck.ws?.id ?? null}
          keys={deck.single}
          w={w}
          locale={locale}
          theme={theme}
          editHref={(id) => deck.href({ key: 'look', ws: id })}
          newHref={deck.href({ key: 'workspaces', href: '/workspaces?new=1' })}
        />
      )}
    </Settings>
  );
}
