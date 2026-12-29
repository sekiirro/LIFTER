'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  useActionState,
  useContext,
  useId,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import {
  ChevronRight,
  ClipboardList,
  CreditCard,
  History,
  Keyboard,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { signOut } from '../../../app/(app)/actions';
import {
  usernameErrorMessage,
  usernameNotice,
  type UsernameFormMessages,
} from '../../../app/(client)/account/settings/LeaderboardSettingsForms';
import type {
  OptOutActionState,
  UsernameActionState,
} from '../../../app/(client)/account/settings/actions';
import {
  LOCALE_COOKIE,
  serializePreferenceCookie,
  THEME_COOKIE,
  type Locale,
  type ThemePreference,
} from '../../../lib/design/preferences';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { useSignOutQuestion } from '../../auth/useSignOutQuestion';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';
import { syncLocaleMetadata } from '../../../lib/i18n/client';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { useThemePreference } from '../core/useThemePreference';
import styles from './Settings.module.css';

export type SettingsStrings = {
  title: string;
  account: string;
  usernameHint: string;
  username: UsernameFormMessages;
  appearance: string;
  language: string;
  theme: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  leaderboard: string;
  mayAppear: string;
  mayAppearBody: string;
  ineligible: string;
  turnOff: string;
  optOutSuccess: string;
  optedOut: string;
  failed: string;
  help: string;
  tour: string;
  shortcuts: string;
  history: string;
  forms: string;
  subscription: string;
  signOutTitle: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
};

type Action<S> = (previous: S, formData: FormData) => Promise<S>;

/**
 * P7-9 — client settings (Apple inset-grouped list; segmented controls from
 * 21st Segmented Control 23552, sliding thumb). Keeps the F24 contract of
 * /account/settings: h1 accountSettings.title, the labelled username field,
 * the participation heading/body, the opt-out button and its status.
 * `mode="demo"` (showcase) never signs out.
 */
export function SettingsView({
  locale,
  strings: s,
  username,
  leaderboard,
  usernameAction,
  optOutAction,
  tourHref,
  mode = 'live',
}: {
  locale: Locale;
  strings: SettingsStrings;
  username: string;
  leaderboard: { optedOut: boolean; eligible: boolean };
  usernameAction: Action<UsernameActionState>;
  optOutAction: Action<OptOutActionState>;
  tourHref: string;
  mode?: 'live' | 'demo';
}) {
  const chevron = locale === 'ar' ? styles.flip : '';
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{s.title}</h1>

      <div className={styles.column}>
        <section className={styles.group} aria-labelledby="cp-set-account">
          <h2 id="cp-set-account" className={styles.groupTitle}>
            {s.account}
          </h2>
          <div className={styles.card}>
            <UsernameRow
              action={usernameAction}
              current={username}
              strings={s}
            />
          </div>
        </section>

        <section className={styles.group} aria-labelledby="cp-set-appearance">
          <h2 id="cp-set-appearance" className={styles.groupTitle}>
            {s.appearance}
          </h2>
          <div className={styles.card}>
            <LanguageRow key={locale} locale={locale} label={s.language} />
            <ThemeRow strings={s} />
          </div>
        </section>

        <section
          className={styles.group}
          aria-labelledby="leaderboard-participation"
        >
          <div className={`${styles.card} ${styles.padded}`}>
            <h2 id="leaderboard-participation" className={styles.rowTitle}>
              {s.mayAppear}
            </h2>
            <p className={styles.body}>{s.mayAppearBody}</p>
            {!leaderboard.optedOut && !leaderboard.eligible ? (
              <p className={styles.fine}>{s.ineligible}</p>
            ) : null}
            <OptOut
              action={optOutAction}
              optedOut={leaderboard.optedOut}
              strings={s}
            />
          </div>
        </section>
      </div>
      <div className={styles.column}>
        <section className={styles.group} aria-labelledby="cp-set-help">
          <h2 id="cp-set-help" className={styles.groupTitle}>
            {s.help}
          </h2>
          <ul className={`${styles.card} ${styles.links}`}>
            {(
              [
                [tourHref, Sparkles, s.tour],
                ['/progress#timeline', History, s.history],
                ['/my-forms', ClipboardList, s.forms],
                ['/subscription', CreditCard, s.subscription],
              ] as const
            ).map(([href, Icon, label]) => (
              <li key={label}>
                <Link href={href} className={`${styles.linkRow} cp-press`}>
                  <span className={styles.icon} aria-hidden>
                    <Icon size={18} />
                  </span>
                  <span className={styles.linkLabel}>{label}</span>
                  <ChevronRight
                    size={18}
                    aria-hidden
                    className={`${styles.chev} ${chevron}`}
                  />
                </Link>
              </li>
            ))}
            <li className={styles.kbdOnly}>
              <button
                type="button"
                className={`${styles.linkRow} ${styles.rowButton} cp-press`}
                onClick={() =>
                  window.dispatchEvent(new CustomEvent('cp:shortcuts'))
                }
              >
                <span className={styles.icon} aria-hidden>
                  <Keyboard size={18} />
                </span>
                <span className={styles.linkLabel}>{s.shortcuts}</span>
                <ChevronRight
                  size={18}
                  aria-hidden
                  className={`${styles.chev} ${chevron}`}
                />
              </button>
            </li>
          </ul>
        </section>

        <section className={styles.group} aria-label={s.signOutTitle}>
          <SignOutRow strings={s} demo={mode === 'demo'} />
        </section>
      </div>
    </div>
  );
}

function UsernameRow({
  action,
  current,
  strings: s,
}: {
  action: Action<UsernameActionState>;
  current: string;
  strings: SettingsStrings;
}) {
  const [state, formAction, pending] = useActionState(action, {
    status: 'idle',
  } satisfies UsernameActionState);
  const error = usernameErrorMessage(state.status, s.username);
  const notice = usernameNotice(state.status, s.username);
  const id = useId();
  return (
    <form action={formAction} className={styles.usernameForm} noValidate>
      <label htmlFor={`${id}-u`} className={styles.fieldLabel}>
        {s.username.label}
      </label>
      <div className={styles.fieldRow}>
        <input
          id={`${id}-u`}
          name="username"
          defaultValue={current}
          autoComplete="username"
          dir="ltr"
          required
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-h${error ? ` ${id}-e` : ''}`}
          className={styles.input}
        />
        <button
          type="submit"
          disabled={pending}
          className={`${styles.save} cp-press`}
        >
          {s.username.save}
        </button>
      </div>
      <p id={`${id}-h`} className={styles.fine}>
        {s.usernameHint}
      </p>
      {error ? (
        <p id={`${id}-e`} className={styles.error}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={styles.notice}
          data-tone={notice.tone}
        >
          {notice.title}
        </p>
      ) : null}
    </form>
  );
}

function OptOut({
  action,
  optedOut,
  strings: s,
}: {
  action: Action<OptOutActionState>;
  optedOut: boolean;
  strings: SettingsStrings;
}) {
  const [state, formAction, pending] = useActionState(action, {
    status: 'idle',
  } satisfies OptOutActionState);
  if (state.status === 'opted_out' || state.status === 'already_opted_out')
    return (
      <p role="status" className={styles.notice} data-tone="success">
        {s.optOutSuccess}
      </p>
    );
  if (optedOut) return <p className={styles.state}>{s.optedOut}</p>;
  const failed =
    state.status === 'unavailable' || state.status === 'not_permitted';
  return (
    <form action={formAction} className={styles.optOut}>
      <button
        type="submit"
        disabled={pending}
        className={`${styles.secondary} cp-press`}
      >
        {s.turnOff}
      </button>
      {failed ? (
        <p role="alert" className={styles.notice} data-tone="error">
          {s.failed}
        </p>
      ) : null}
    </form>
  );
}

type Option<V extends string> = { value: V; label: string; lang?: string };

function Segmented<V extends string>({
  label,
  options,
  value,
  onChange,
  busy,
}: {
  label: string;
  options: readonly Option<V>[];
  value: V;
  onChange: (value: V) => void;
  busy?: boolean;
}) {
  const id = useId();
  const reduced = usePrefersReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    let next = index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else {
      const forward =
        event.key === 'ArrowDown' ||
        event.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
      next = (index + (forward ? 1 : -1) + options.length) % options.length;
    }
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div className={styles.row}>
      <span id={`${id}-l`} className={styles.rowLabel}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-l`}
        aria-busy={busy || undefined}
        className={styles.segmented}
        onKeyDown={onKey}
      >
        {options.map((option, i) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              lang={option.lang}
              className={styles.segment}
              onClick={() => onChange(option.value)}
            >
              {checked ? (
                <motion.span
                  layoutId={`${id}-thumb`}
                  className={styles.thumb}
                  transition={reduced ? { duration: 0 } : spring.ui}
                  aria-hidden
                />
              ) : null}
              <span className={styles.segmentLabel}>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LanguageRow({ locale, label }: { locale: Locale; label: string }) {
  // Null-safe router read, as in CpPreferences (static/unit contexts).
  const router = useContext(AppRouterContext);
  const [pending, start] = useTransition();
  // Optimistic until the refreshed page re-keys this row (key={locale}).
  const [value, setValue] = useState<Locale>(locale);
  return (
    <Segmented
      label={label}
      busy={pending}
      value={value}
      options={[
        { value: 'ar', label: 'العربية', lang: 'ar' },
        { value: 'en', label: 'English', lang: 'en' },
      ]}
      onChange={(next) => {
        if (next === value) return;
        setValue(next);
        document.cookie = serializePreferenceCookie(LOCALE_COOKIE, next);
        syncLocaleMetadata(next);
        if (router) start(() => router.refresh());
        else window.location.reload();
      }}
    />
  );
}

function ThemeRow({ strings: s }: { strings: SettingsStrings }) {
  const { preference: value } = useThemePreference();
  return (
    <Segmented
      label={s.theme}
      value={value}
      options={[
        { value: 'system', label: s.themeSystem },
        { value: 'light', label: s.themeLight },
        { value: 'dark', label: s.themeDark },
      ]}
      onChange={(next: ThemePreference) => {
        document.cookie = serializePreferenceCookie(THEME_COOKIE, next);
        if (next === 'system') delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = next;
      }}
    />
  );
}

/** Same action and storage cleanup as AccountMenu / SignOutForm. */
function SignOutRow({
  strings: s,
  demo,
}: {
  strings: SettingsStrings;
  demo: boolean;
}) {
  const router = useContext(AppRouterContext);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const { ask, question } = useSignOutQuestion();
  const go = () =>
    start(async () => {
      try {
        if (!(await signOut())) {
          setFailed(true);
          return;
        }
        clearPendingClientNotes();
        clearAllPaletteRecents();
        router?.replace('/login');
      } catch {
        setFailed(true);
      }
    });
  return (
    <div className={styles.card}>
      {question}
      <button
        type="button"
        className={`${styles.signOut} cp-press`}
        aria-busy={pending}
        disabled={pending}
        onClick={() => {
          if (demo || pending) return;
          setFailed(false);
          ask(go);
        }}
      >
        <LogOut size={18} aria-hidden />
        {pending ? s.signingOut : s.signOut}
      </button>
      {failed ? (
        <p
          role="alert"
          className={`${styles.notice} ${styles.signOutError}`}
          data-tone="error"
        >
          {s.signOutFailed}
        </p>
      ) : null}
    </div>
  );
}
