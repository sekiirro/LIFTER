'use client';

/**
 * The password opens in its own row. The current one stands alone; the new one and its repeat stand together, over the
 * three things a password needs. Same fields, same rule and same answers as Trainer Settings.
 */
import { Check, CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChangePasswordResult } from '../../../lib/auth/change-password';
import { validatePassword } from '../../../lib/auth/password-policy';
import type { Locale } from '../../../lib/design/preferences';
import { trainerSettingsCopy } from '../../../lib/trainer-portal/settings-copy';
import type { SettingsPort } from './port';
import type { SettingsWords } from './words';

type Status = ChangePasswordResult['status'];
type Field = 'current' | 'password' | 'confirm';
type Said = { status: Status | 'missing'; at: Field | null };
const LABEL = {
  current: 'currentPassword',
  password: 'newPassword',
  confirm: 'confirmPassword',
} as const;
const AT: Partial<Record<Status, Field>> = {
  wrong_password: 'current',
  weak_password: 'password',
  same_password: 'password',
  mismatch: 'confirm',
};
const NONE: Record<Field, string> = { current: '', password: '', confirm: '' };
/** The parts of the policy a person can see while typing. `validatePassword` still decides. */
const RULES = [
  ['long', (v: string) => Array.from(v).length >= 8],
  ['digit', (v: string) => /\p{Nd}/u.test(v)],
  ['symbol', (v: string) => /[^\p{L}\p{Nd}\p{Z}\p{C}\s]/u.test(v)],
] as const;

const bring = (el: Element | null | undefined) =>
  el?.scrollIntoView({
    block: 'nearest',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  });

/** One eye. The line is drawn across it while the password can be read. */
function Eye({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-open={open || undefined}
      aria-hidden
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.9" />
      <path className="ps-eye-gap" d="M4.5 3.5 20.5 19.5" />
      <path className="ps-eye-line" d="M4 4 20 20" />
    </svg>
  );
}

export function Password({
  port,
  w,
  locale,
  recovery,
}: {
  port: Pick<SettingsPort, 'changePassword'>;
  w: SettingsWords;
  locale: Locale;
  recovery: string;
}) {
  const c = trainerSettingsCopy(locale);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState(NONE);
  const [shown, setShown] = useState<Partial<Record<Field, boolean>>>({});
  const [caps, setCaps] = useState<Field | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  const input = (name: Field) =>
    form.current?.querySelector<HTMLInputElement>(`[name=${name}]`);
  useEffect(() => {
    const before = was.current;
    was.current = open;
    if (!open) {
      if (before) button.current?.focus();
      return;
    }
    /* Once the fold is visible: a hidden field takes no focus. */
    const t = window.setTimeout(
      () =>
        form.current?.querySelector('input')?.focus({ preventScroll: true }),
      40,
    );
    /* Opened low on the page, the whole form comes into view, its button included. */
    const u = window.setTimeout(() => bring(form.current), 320);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(u);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    setShown({});
    setCaps(null);
    setTyped(NONE);
  };
  const say = (status: Said['status'], at: Field | null) => {
    setSaid({ status, at });
    if (at) input(at)?.focus({ preventScroll: true });
    /* With what it says, which is under it. */
    window.setTimeout(
      () => bring(at ? input(at)?.closest('.ps-field') : form.current),
      220,
    );
  };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!typed.current) return say('missing', 'current');
    if (!validatePassword(typed.password).valid)
      return say('weak_password', 'password');
    if (typed.password !== typed.confirm) return say('mismatch', 'confirm');
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setSaid(null);
    /* Nothing stays readable while it is sent. */
    setShown({});
    let got: ChangePasswordResult = { status: 'unavailable' };
    try {
      got = await port.changePassword(data);
    } catch {
      // No answer. The form keeps what was typed.
    }
    setBusy(false);
    if (got.status === 'ok') {
      setSaid({ status: 'ok', at: null });
      close();
    } else say(got.status, AT[got.status] ?? null);
  };
  const wrong = !said
    ? ''
    : said.status === 'missing'
      ? w.needCurrent
      : said.status === 'ok'
        ? ''
        : c.passwordErrors[said.status];
  const same =
    typed.confirm !== '' &&
    typed.confirm === typed.password &&
    validatePassword(typed.password).valid;

  const field = (name: Field, about?: string) => {
    const bad = said?.at === name;
    const see = Boolean(shown[name]);
    const label = c[LABEL[name]];
    /* A weak password is told by the marks right under it. The sentence is for who cannot see them. */
    const marked = bad && said?.status === 'weak_password';
    const note = bad ? wrong : caps === name ? w.caps : '';
    const describe =
      [note && `ps-${name}-say`, about].filter(Boolean).join(' ') || undefined;
    return (
      <div className="ps-field" data-field={name}>
        <div className="ps-field-top">
          <label htmlFor={`ps-${name}`}>{label}</label>
          {name === 'current' ? (
            <Link href={recovery} className="ps-forgot">
              {w.forgot}
            </Link>
          ) : null}
        </div>
        <div
          className="ps-input"
          data-bad={bad || undefined}
          data-good={(name === 'confirm' && same) || undefined}
        >
          <input
            id={`ps-${name}`}
            name={name}
            type={see ? 'text' : 'password'}
            dir="ltr"
            value={typed[name]}
            autoComplete={
              name === 'current' ? 'current-password' : 'new-password'
            }
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={name === 'confirm' ? 'done' : 'next'}
            aria-invalid={bad || undefined}
            aria-describedby={describe}
            onChange={(e) => {
              const { value } = e.target;
              setTyped((v) => ({ ...v, [name]: value }));
              /* Two that differ may be made the same in either of them. */
              if (
                bad ||
                said?.at === null ||
                (name === 'password' && said?.status === 'mismatch')
              )
                setSaid(null);
            }}
            onKeyUp={(e) =>
              setCaps(e.getModifierState?.('CapsLock') ? name : null)
            }
            onBlur={() => {
              setCaps(null);
              /* Said as soon as both are written, not only once it is sent. */
              if (
                name === 'confirm' &&
                typed.confirm &&
                typed.password &&
                typed.confirm !== typed.password
              )
                setSaid({ status: 'mismatch', at: 'confirm' });
            }}
          />
          {name === 'confirm' ? (
            <Check
              className="ps-same"
              size={18}
              strokeWidth={2.6}
              aria-hidden
            />
          ) : null}
          <button
            type="button"
            aria-pressed={see}
            aria-label={see ? w.hide(w.fields[name]) : w.show(w.fields[name])}
            /* The field keeps its focus, so a phone's keyboard stays where it is. */
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setShown((v) => ({ ...v, [name]: !v[name] }))}
          >
            <Eye open={see} />
          </button>
        </div>
        <p
          className="ps-say"
          id={`ps-${name}-say`}
          data-on={note && !marked ? '' : undefined}
          data-bad={bad || undefined}
          role={bad ? 'alert' : undefined}
        >
          <span>
            {bad ? <CircleAlert size={15} aria-hidden /> : null}
            {note}
          </span>
        </p>
        {name === 'password' ? (
          <ul
            className="ps-rules"
            data-short={marked || undefined}
            id="ps-rules"
            aria-label={c.passwordRule}
          >
            {RULES.map(([id, ok]) => (
              <li key={id} data-ok={ok(typed.password) || undefined}>
                <i aria-hidden>
                  <Check size={11} strokeWidth={3.4} />
                </i>
                {w.rules[id]}
                <span className="ps-sr">
                  {ok(typed.password) ? w.ruleDone : w.ruleLeft}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  };
  return (
    <div className="ps-row" data-open={open || undefined}>
      <div className="ps-row-top">
        <span>
          <b id="ps-password-title">{w.password}</b>
          <small role="status" data-done={said?.status === 'ok' || undefined}>
            {said?.status === 'ok' ? (
              <>
                <Check size={15} strokeWidth={2.6} aria-hidden />
                {c.passwordChanged}
              </>
            ) : (
              w.passwordWhy
            )}
          </small>
        </span>
        <button
          ref={button}
          type="button"
          className="ps-btn"
          aria-expanded={open}
          onClick={() => {
            if (open) close();
            else setOpen(true);
            setSaid(null);
          }}
        >
          {open ? w.cancel : w.change}
        </button>
      </div>
      <div className="ps-fold" inert={!open}>
        <form
          ref={form}
          onSubmit={send}
          noValidate
          aria-labelledby="ps-password-title"
          aria-busy={busy || undefined}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !busy) {
              close();
              setSaid(null);
            }
          }}
        >
          {field('current')}
          <div className="ps-pair">
            {field('password', 'ps-rules')}
            {field('confirm')}
          </div>
          <div className="ps-form-end">
            <button
              type="submit"
              className="ps-btn"
              data-main
              aria-disabled={busy || undefined}
              data-busy={busy || undefined}
            >
              <span aria-hidden={busy || undefined}>{c.changePassword}</span>
              {busy ? <i>{c.saving}</i> : null}
            </button>
            {wrong && said?.at === null ? (
              <p role="alert" data-bad>
                <CircleAlert size={15} aria-hidden />
                {wrong}
              </p>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
