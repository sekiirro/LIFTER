'use client';

/** The person. Every fact is written where it will stand, once. */
import {
  Check,
  ChevronDown,
  CircleAlert,
  ClipboardPaste,
  RefreshCw,
} from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Locale } from '../../lib/design/preferences';
import { calculateSignupAge } from '../../lib/forms/signup-policy';
import { digits, latin, spoken, whole, type Fact } from './model';
import type { Newcomer } from './store';
import { dayText, wordsFor } from './words';

export const goTo = (fact: Fact | 'package') => {
  const el = document.querySelector<HTMLElement>(
    `[data-fact="${fact}"] :is(input, button)`,
  );
  el?.focus({ preventScroll: true });
  el?.closest('[data-fact]')?.scrollIntoView({
    block: 'center',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  });
};
/** Enter goes on to what is still missing. */
export const onward = (who: Newcomer, at: Fact) => (e: KeyboardEvent) => {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  e.preventDefault();
  who.leave(at);
  const next = who.missing.find((m) => m !== at);
  if (next) goTo(next);
};
const paste = (who: Newcomer) => (e: ClipboardEvent) => {
  if (who.pasted(e.clipboardData.getData('text'))) e.preventDefault();
};

/** Letters of a name, there from the first one typed. */
export function Initials({ name }: { name: string }) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  const en = /^[A-Za-z]/.test(name);
  return (
    <span className="pi-face" data-blank={!w.length || undefined} aria-hidden>
      {w.length ? (
        w
          .slice(0, 2)
          .map((x) => [...x][0])
          .join(en ? '' : '\u200c')
      ) : (
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="8.6" r="4.1" />
          <path d="M3.8 21.4c.9-4.6 4.100-7 8.200-7s7.300 2.400 8.200 7z" />
        </svg>
      )}
    </span>
  );
}

export function Name({
  who,
  l,
  solid,
}: {
  who: Newcomer;
  l: Locale;
  solid?: boolean;
}) {
  const t = wordsFor(l);
  const why = useId();
  const bad = who.said('name');
  const { name } = who.person;
  const [none, setNone] = useState(false);
  return (
    <div className="pi-name" data-fact="name" data-bad={bad || undefined}>
      <Initials name={name} />
      <div>
        {solid ? (
          <h2 dir="auto" tabIndex={-1}>
            {name}
          </h2>
        ) : (
          /* The heading and the field are one thing; the hidden copy gives it the height of its lines. */
          <label className="pi-grow" data-copy={name || t.namePlace}>
            <span className="sr-only">{t.fact.name}</span>
            <textarea
              rows={1}
              value={name}
              dir={name ? 'auto' : undefined}
              placeholder={t.namePlace}
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={100}
              aria-invalid={!!bad || undefined}
              aria-describedby={why}
              onChange={(e) =>
                who.set({ name: e.target.value.replace(/\n/g, ' ') })
              }
              onBlur={() => who.leave('name')}
              onPaste={paste(who)}
              onKeyDown={onward(who, 'name')}
            />
          </label>
        )}
        {solid ? null : (
          <div className="pi-under">
            <p
              id={why}
              className="pi-say"
              data-bad={bad || undefined}
              aria-live="polite"
            >
              {bad ? (
                <>
                  <CircleAlert size={16} aria-hidden />
                  {t.fault.name[bad]}
                </>
              ) : none ? (
                t.pasteNone
              ) : (
                t.nameHint
              )}
            </p>
            {name ? null : (
              <button
                type="button"
                className="pi-link"
                onClick={async () => {
                  const text = await navigator.clipboard
                    .readText()
                    .catch(() => '');
                  setNone(!who.pasted(text));
                }}
              >
                <ClipboardPaste size={17} aria-hidden />
                {t.pasteAll}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Line({
  fact,
  label,
  who,
  l,
  ok,
  children,
}: {
  fact: Fact;
  label: string;
  who: Newcomer;
  l: Locale;
  /** What was found out about a good value. */
  ok: ReactNode;
  children: (why: string) => ReactNode;
}) {
  const t = wordsFor(l);
  const why = useId();
  const bad = who.said(fact);
  const fine = !who.faults[fact];
  return (
    <div
      className="pi-line"
      data-fact={fact}
      data-bad={bad || undefined}
      data-new={who.landed?.facts.includes(fact) || undefined}
    >
      <span className="pi-label">{label}</span>
      {children(why)}
      <p
        id={why}
        className="pi-say"
        data-bad={bad || undefined}
        aria-live="polite"
      >
        {bad ? (
          <>
            <CircleAlert size={16} aria-hidden />
            {t.fault[fact][bad]}
          </>
        ) : who.asking === fact ? (
          <span className="pi-ask">{t.checking}</span>
        ) : fine ? (
          ok
        ) : null}
      </p>
    </div>
  );
}

function Birth({ who, l, why }: { who: Newcomer; l: Locale; why: string }) {
  const t = wordsFor(l);
  const [y = '', m = '', d = ''] = who.person.birth.split('-');
  const box = useRef<HTMLSpanElement>(null);
  const put = (at: 0 | 1 | 2, raw: string) => {
    /* 3/4/1998 may be typed as it is said: the stroke goes on to the next part. */
    const on = /[/.\-،\s]$/.test(raw);
    const v = digits(raw).slice(0, at === 2 ? 4 : 2);
    const p = [d, m, y];
    p[at] = v;
    who.set({ birth: `${p[2]}-${p[1]}-${p[0]}` });
    const full =
      (on && !!v) ||
      (at === 2 ? v.length === 4 : v.length === 2 || Number(v) > (at ? 1 : 3));
    if (full && at < 2) box.current!.querySelectorAll('input')[at + 1]!.focus();
  };
  const bad = !!who.said('birth');
  return (
    <span
      ref={box}
      className="pi-birth"
      role="group"
      aria-label={t.fact.birth}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) who.leave('birth');
      }}
      onPaste={paste(who)}
    >
      {(
        [
          [t.day, d, 'bday-day'],
          [t.month, m, 'bday-month'],
          [t.year, y, 'bday-year'],
        ] as const
      ).map(([label, v], i) => (
        <input
          key={label}
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          placeholder={label}
          aria-invalid={bad || undefined}
          aria-describedby={why}
          data-year={i === 2 || undefined}
          value={v}
          onChange={(e) => put(i as 0 | 1 | 2, e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !v && i) {
              e.preventDefault();
              box.current!.querySelectorAll('input')[i - 1]!.focus();
            } else onward(who, 'birth')(e);
          }}
        />
      ))}
    </span>
  );
}

/** Mobile, e-mail, birthday and the way in, as lines of the record. */
export function Facts({
  who,
  l,
  solid,
}: {
  who: Newcomer;
  l: Locale;
  solid?: boolean;
}) {
  const t = wordsFor(l);
  const { person: p, code } = who;
  const age = calculateSignupAge(whole(p.birth));
  const free = (
    <>
      <Check size={16} strokeWidth={2.4} aria-hidden />
      {t.free}
    </>
  );
  return (
    <div className="pi-facts" data-solid={solid || undefined}>
      <Line
        fact="phone"
        label={t.fact.phone}
        who={who}
        l={l}
        ok={solid ? null : free}
      >
        {(why) =>
          solid ? (
            <b dir="ltr">
              {p.country === 'EG' ? '' : `+${code} `}
              {spoken(p.country, p.phone, code)}
            </b>
          ) : (
            <span className="pi-tel" dir="ltr">
              <label>
                <span className="sr-only">{t.country}</span>
                <select
                  value={p.country}
                  onChange={(e) => who.set({ country: e.target.value })}
                >
                  {who.countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} +{c.callingCode}
                    </option>
                  ))}
                </select>
                <span aria-hidden>
                  +{code}
                  <ChevronDown size={15} />
                </span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="off"
                enterKeyHint="next"
                aria-label={t.fact.phone}
                aria-invalid={!!who.said('phone') || undefined}
                aria-describedby={why}
                placeholder={p.country === 'EG' ? '0100 000 0000' : ''}
                value={p.phone}
                onChange={(e) => {
                  const v = latin(e.target.value).replace(/[^\d+\s()-]/g, '');
                  /* A whole number with its country says which country it is. */
                  const c = /^(\+|00)/.test(v)
                    ? [...who.countries]
                        .sort(
                          (a, b) => b.callingCode.length - a.callingCode.length,
                        )
                        .find(
                          (x) =>
                            digits(v)
                              .replace(/^00/, '')
                              .startsWith(x.callingCode) &&
                            (x.callingCode !== '1' || x.code === 'US'),
                        )
                    : null;
                  who.set({
                    phone: v,
                    ...(c && digits(v).length > 7 ? { country: c.code } : {}),
                  });
                }}
                onBlur={() => {
                  if (
                    !who.faults.phone ||
                    who.faults.phone === 'taken' ||
                    who.faults.phone === 'here'
                  )
                    if (p.country === 'EG') {
                      const s = spoken(p.country, p.phone, code);
                      if (s !== p.phone && !who.faults.phone)
                        who.set({ phone: s });
                    }
                  who.leave('phone');
                }}
                onPaste={paste(who)}
                onKeyDown={onward(who, 'phone')}
              />
            </span>
          )
        }
      </Line>
      <Line
        fact="email"
        label={t.fact.email}
        who={who}
        l={l}
        ok={solid ? null : free}
      >
        {(why) =>
          solid ? (
            <b dir="ltr">{p.email}</b>
          ) : (
            <input
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              aria-label={t.fact.email}
              aria-invalid={!!who.said('email') || undefined}
              aria-describedby={why}
              placeholder="name@example.com"
              value={p.email}
              onChange={(e) => who.set({ email: e.target.value })}
              onBlur={() => who.leave('email')}
              onPaste={paste(who)}
              onKeyDown={onward(who, 'email')}
            />
          )
        }
      </Line>
      <Line
        fact="birth"
        label={t.fact.birth}
        who={who}
        l={l}
        ok={age === null ? null : t.age(age)}
      >
        {(why) =>
          solid ? (
            <b>{dayText(whole(p.birth), l)}</b>
          ) : (
            <Birth who={who} l={l} why={why} />
          )
        }
      </Line>
      {/* The way in stands where it always stood; once somebody exists it is something to hand over. */}
      <div className="pi-line" data-quiet data-new={solid || undefined}>
        <span className="pi-label">{t.signIn}</span>
        {who.password ? (
          <b dir="ltr" className="pi-pass" key={who.password}>
            {who.password}
          </b>
        ) : (
          <span className="pi-later">{t.signInHint}</span>
        )}
        <div className="pi-say">
          {solid ? (
            who.copied ? (
              <>
                <Check size={16} strokeWidth={2.4} aria-hidden />
                {t.copied}
              </>
            ) : null
          ) : who.password ? (
            <button type="button" className="pi-link" onClick={who.again}>
              <RefreshCw size={15} aria-hidden />
              {t.another}
            </button>
          ) : null}
        </div>
        {solid ? <small className="pi-once">{t.onceOnly}</small> : null}
      </div>
    </div>
  );
}
