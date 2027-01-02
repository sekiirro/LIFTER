'use client';

/** One person, in three steps that are one form: what was written stays, and is never asked for twice. */
import {
  Check,
  CircleAlert,
  Copy,
  LoaderCircle,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import { amountText, calm, moneyIn } from '../../po/links/logic';
import {
  digits,
  FACTS,
  firstName,
  latin,
  passwordFits,
  spoken,
  telegramFits,
  usernameFits,
  whole,
  type Fact,
} from '../model';
import { dayFrom } from '../read';
import { useNewcomer, type Country, type Port } from '../store';
import { dayText, wordsFor } from '../words';
import type { Lost } from './AddPeople';
import { Agree, lengthOf, Sum, useShelf } from './Agree';
import { Birth } from './Birth';
import { Moments } from './Moments';
import { play, stop } from '../../po/links/motion';
import { GLIDE, turn } from './motion';
import { Choose } from './Pop';
import { SecretInput, SecretText } from './Secret';

type Extra = 'telegram' | 'username' | 'password';
const focus = (home: HTMLElement | null, id: string) => {
  const el = home?.querySelector<HTMLElement>(
    id === 'len' ? '.ad-method:not([hidden]) .ad-lengths input' : `#ad-${id}`,
  );
  el?.focus({ preventScroll: true });
  el?.closest('.ad-field')?.scrollIntoView({ block: 'nearest' });
};

export function Field({
  id,
  label,
  hint,
  bad,
  good,
  wide,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  bad?: ReactNode;
  good?: boolean;
  wide?: boolean;
  children: (say: string) => ReactNode;
}) {
  const say = `ad-${id}-say`;
  return (
    <div
      className="ad-field"
      data-bad={bad ? true : undefined}
      data-good={good || undefined}
      data-wide={wide || undefined}
    >
      <div className="ad-label">
        <label htmlFor={`ad-${id}`}>{label}</label>
        {hint ? <small>{hint}</small> : null}
        <svg
          className="ad-tick"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          aria-hidden
        >
          <path d="M3 8.500l3.300 3.300L13 4.800" pathLength={1} />
        </svg>
      </div>
      {children(say)}
      <p id={say} className="ad-say" aria-live="polite">
        {bad}
      </p>
    </div>
  );
}

function Rail({
  at,
  done,
  go,
  l,
}: {
  at: number;
  /** What is said in the place of the steps once they are over. */
  done: string | null;
  go: (to: number) => void;
  l: Locale;
}) {
  const t = wordsFor(l);
  const nav = useRef<HTMLElement>(null);
  const mover = useRef<HTMLElement>(null);
  const was = useRef(at);
  const last = useRef<DOMRect | null>(null);
  /* The light walks along the line to where one is now, from wherever it has got to. */
  useLayoutEffect(() => {
    const el = mover.current!,
      rail = nav.current!,
      from = was.current;
    was.current = at;
    if (from === at || calm()) return;
    const dots = rail.querySelectorAll('.ad-dot'),
      base = rail.getBoundingClientRect();
    const place = (r: DOMRect) =>
      `translate(${r.left + r.width / 2 - base.left - 18}px, ${r.top + r.height / 2 - base.top - 18}px)`;
    const start = rail.dataset.gliding === undefined ? dots[from]! : el;
    const a = place(start.getBoundingClientRect()),
      b = place(dots[at]!.getBoundingClientRect());
    stop(el);
    rail.dataset.gliding = '';
    const run = play(
      el,
      [
        { transform: a, opacity: 1 },
        { transform: b, opacity: 1 },
      ],
      { duration: 440, easing: GLIDE },
    );
    run.onfinish = () => delete rail.dataset.gliding;
  }, [at]);
  /* Saved: the steps are over. Their light goes to the head of the line and says what has become of it. */
  useLayoutEffect(() => {
    const rail = nav.current!;
    if (!done) {
      last.current =
        rail.querySelector('[data-on] .ad-dot')?.getBoundingClientRect() ??
        null;
      return;
    }
    const el = rail.querySelector<HTMLElement>('.ad-seal'),
      from = last.current;
    if (!el || !from || calm()) return;
    /* Once: what is copied afterwards doesn't say it again. */
    last.current = null;
    const to = el.getBoundingClientRect();
    play(
      el,
      [
        {
          transform: `translate(${from.x + from.width / 2 - to.x - to.width / 2}px, ${from.y + from.height / 2 - to.y - to.height / 2}px)`,
        },
        { transform: 'none' },
      ],
      { duration: 560, easing: GLIDE },
    );
    play(
      rail.querySelector('.ad-done b')!,
      [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }],
      { duration: 560, easing: 'ease-out' },
    );
  });
  if (done)
    return (
      <div
        ref={nav as RefObject<HTMLDivElement>}
        className="ad-rail"
        data-at={at}
      >
        <p className="ad-done">
          <span className="ad-seal" aria-hidden>
            <svg className="ad-tick" viewBox="0 0 16 16" width={18}>
              <path d="M3 8.500l3.300 3.300L13 4.800" pathLength={1} />
            </svg>
          </span>
          <b>{done}</b>
        </p>
      </div>
    );
  return (
    <nav
      ref={nav}
      className="ad-rail"
      aria-label={t.m.stepOf(at + 1, t.m.steps[at]!)}
      data-at={at}
    >
      <ol>
        {t.m.steps.map((s, i) => (
          <li
            key={s}
            data-done={i < at || undefined}
            data-on={i === at || undefined}
          >
            <button
              type="button"
              aria-current={i === at ? 'step' : undefined}
              onClick={() => go(i)}
            >
              <span className="ad-dot" aria-hidden>
                <b>{i + 1}</b>
                <svg viewBox="0 0 16 16" width="15" height="15">
                  <path d="M3 8.500l3.300 3.300L13 4.800" pathLength={1} />
                </svg>
              </span>
              <span>{s}</span>
              {i < at || done ? (
                <span className="sr-only">, {t.m.done}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      <i ref={mover} className="ad-mover" aria-hidden />
    </nav>
  );
}

export function NoOffers({ lost, l }: { lost: NonNullable<Lost>; l: Locale }) {
  const t = wordsFor(l);
  return (
    <div className="ad-empty" role="alert">
      <b>{lost.denied ? t.m.failed.denied : t.m.lostOffers}</b>
      {lost.denied ? null : (
        <button type="button" className="ad-soft" onClick={lost.retry}>
          {t.m.retry}
        </button>
      )}
    </div>
  );
}

export type Draft = {
  name: string | null;
  back: (() => void) | null;
  /** Saved, and the password is still to be taken along. */
  signs?: boolean;
  /** Finished: the next time starts with nobody. */
  over?: boolean;
};
export function Manual({
  offers,
  lost,
  countries,
  port,
  l,
  home,
  active,
  onDraft,
  onAgain,
}: {
  /** null: still being read. */
  offers: LinkOffer[] | null;
  lost: Lost;
  countries: Country[];
  port: Port;
  l: Locale;
  home: RefObject<HTMLElement | null>;
  active: boolean;
  /** Tells the page behind who is half written, and how Back steps back. */
  onDraft: (d: Draft) => void;
  onAgain: () => void;
}) {
  const t = wordsFor(l);
  /** Taken off sale while this was open: not offered twice. */
  const [gone, setGone] = useState<readonly string[]>([]);
  const onSale = useMemo(
    () => (offers ?? []).filter((x) => !gone.includes(x.versionId)),
    [offers, gone],
  );
  const who = useNewcomer({ offers: onSale, countries, port });
  const shelf = useShelf(onSale, who.draft);
  const { person: p, draft, state } = who;
  const [step, setStep] = useState(0);
  const [asked, setAsked] = useState(false);
  const [extraLeft, setExtraLeft] = useState<ReadonlySet<Extra>>(new Set());
  const saved = state.name === 'saved';
  const busy = state.name === 'saving' || state.name === 'unsure';
  const extra: Record<Extra, boolean> = {
    telegram: !!p.telegram && !telegramFits(p.telegram.replace(/^@/, '')),
    username:
      !!who.taken.username ||
      (!!who.whole.username && !usernameFits(who.whole.username)),
    password: !passwordFits(who.password),
  };
  const first = firstName(p.name);
  const some = !saved && !!(p.name || p.phone || p.email || draft.offer);

  const go = (to: number) => {
    if (to === step || busy || saved) return;
    if (to > step) {
      for (let i = step; i < to; i++) {
        const bad = wrong(i);
        if (!bad) continue;
        if (i !== step) turn(home.current, () => setStep(i), { x: 1 });
        if (i === 0) {
          who.showAll();
          setExtraLeft(new Set(['telegram', 'username', 'password']));
        } else setAsked(true);
        requestAnimationFrame(() => focus(home.current, bad));
        return;
      }
    }
    turn(home.current, () => setStep(to), { x: to > step ? 1 : -1 });
    /* The hand goes on without the mouse. */
    const el = home.current?.querySelector<HTMLElement>('.ad-now [data-start]');
    if (to || matchMedia('(pointer: fine)').matches)
      el?.focus({ preventScroll: true });
  };
  const wrong = (i: number): string | null => {
    if (i === 0) {
      const f = FACTS.find((x) => who.faults[x]);
      return (
        f ??
        (['telegram', 'username', 'password'] as const).find((x) => extra[x]) ??
        null
      );
    }
    if (i === 1) {
      if (!draft.offer) return shelf.name ? 'len' : 'pack';
      if (draft.terms() === undefined) return 'pack';
    }
    return null;
  };
  const save = async () => {
    const chosen = draft.offer?.versionId;
    const got = await who.save();
    if (got === 'taken') {
      turn(home.current, () => setStep(0), { x: -1 });
      requestAnimationFrame(() =>
        home.current
          ?.querySelector<HTMLElement>('.ad-now [aria-invalid="true"]')
          ?.focus(),
      );
    } else if (got === 'gone')
      turn(
        home.current,
        () => {
          if (chosen) setGone((x) => [...x, chosen]);
          setStep(1);
        },
        { x: -1 },
      );
  };
  const back = useRef<() => void>(() => undefined);
  useEffect(() => {
    back.current = () => go(step - 1);
  });
  const signs = saved && !who.taking;
  /** Said once before the password is let go. */
  const [sure, setSure] = useState(false);
  const name = some || signs ? first || '' : null;
  const canBack = step > 0 && !busy && !saved;
  useEffect(() => {
    onDraft({
      name,
      back: canBack ? () => back.current() : null,
      signs,
      over: saved && !signs,
    });
  }, [name, canBack, signs, saved, onDraft]);

  /* Enter goes to what is still missing, and on when nothing is. */
  const onward = (at: Fact | Extra) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.repeat) return;
    e.preventDefault();
    if (at in extra) setExtraLeft((s) => new Set(s).add(at as Extra));
    else who.leave(at as Fact);
    const next = FACTS.find((f) => f !== at && who.faults[f] && !who.said(f));
    if (next && !(e.ctrlKey || e.metaKey)) focus(home.current, next);
    else go(1);
  };
  const paste = (e: ClipboardEvent) => {
    if (who.pasted(e.clipboardData.getData('text'))) e.preventDefault();
  };
  const fault = (f: Fact) => {
    const bad = who.said(f);
    return bad
      ? f === 'phone' && bad === 'short'
        ? t.m.phoneShort
        : t.fault[f][bad]
      : null;
  };
  const good = (f: Fact) => !!p[f] && !who.faults[f] && who.asking !== f;
  const uid = useId();

  /* Selected for whoever has to copy it themselves; the browser's own word that it was copied counts. */
  const byHand = useRef<HTMLTextAreaElement>(null);
  const copy = async () => {
    if (await who.copy(home.current)) return;
    requestAnimationFrame(() => {
      byHand.current?.focus({ preventScroll: true });
      byHand.current?.select();
    });
  };
  const trouble =
    who.blocked && step === 2 ? (
      <div className="ad-trouble ad-by-hand" role="alert">
        <CircleAlert size={18} aria-hidden />
        <span>{t.m.blockedCopy}</span>
        <textarea
          ref={byHand}
          readOnly
          rows={2}
          dir="ltr"
          aria-label={t.m.byHand}
          value={who.signIn}
          onFocus={(e) => e.currentTarget.select()}
          onCopy={(e) => {
            const {
              selectionStart: a,
              selectionEnd: b,
              value,
            } = e.currentTarget;
            if (b - a === value.length) who.took('copied');
          }}
        />
      </div>
    ) : state.name === 'unsure' ? (
      <p className="ad-trouble" role="status">
        <LoaderCircle className="ad-spin" size={18} aria-hidden />
        <span>
          <b>{t.lost}.</b> {t.lostSub}
        </span>
      </p>
    ) : state.name === 'failed' ? (
      <p className="ad-trouble" data-bad role="alert">
        <CircleAlert size={18} aria-hidden />
        <span>
          {state.why === 'gone' ? t.gone : t.m.failed[state.why]}
          {state.why === 'earlier' ? (
            <a className="ad-way" href={port.approval('')}>
              {t.openWaiting}
            </a>
          ) : null}
        </span>
      </p>
    ) : who.landed && step === 0 ? (
      <p className="ad-trouble" role="status">
        <Check size={18} aria-hidden />
        <span>
          {t.landed}: {who.landed.facts.map((f) => t.fact[f]).join(t.comma)}
          {who.landed.doubt
            ? (['dmy', 'mdy'] as const).map((o) => {
                const day = dayFrom(who.landed!.doubt!, o)!;
                return (
                  <button
                    key={o}
                    type="button"
                    className="ad-text"
                    aria-pressed={p.birth === day}
                    onClick={() => who.settle(day)}
                  >
                    {dayText(day, l)}
                  </button>
                );
              })
            : null}
        </span>
        <button type="button" className="ad-text" onClick={who.unland}>
          <Undo2 size={18} aria-hidden />
          {t.undo}
        </button>
      </p>
    ) : null;

  const country = who.countries.find((c) => c.code === p.country);
  const one = (
    <div className="ad-grid">
      <Field
        id="name"
        label={t.namePlace}
        hint={good('name') ? null : t.nameHint}
        bad={fault('name')}
        good={good('name')}
        wide
      >
        {(say) => (
          <span className="ad-in">
            <input
              id="ad-name"
              data-start
              data-carry="name"
              value={p.name}
              dir="auto"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={100}
              aria-invalid={!!fault('name') || undefined}
              aria-describedby={say}
              onChange={(e) => who.set({ name: e.target.value })}
              onBlur={() => who.leave('name')}
              onPaste={paste}
              onKeyDown={onward('name')}
            />
          </span>
        )}
      </Field>
      <Field
        id="phone"
        label={t.fact.phone}
        hint={who.asking === 'phone' ? t.checking : null}
        bad={fault('phone')}
        good={good('phone')}
      >
        {(say) => (
          <span className="ad-in ad-tel" dir="ltr">
            <Choose
              className="ad-code"
              label={t.country}
              value={p.country}
              shown={`+${who.code}`}
              wide={300}
              search={{ place: t.m.findCountry, none: t.m.noCountry }}
              options={who.countries.map((c) => ({
                id: c.code,
                text: c.name,
                find: `${c.name} ${c.code} +${c.callingCode}`,
                end: <em dir="ltr">+{c.callingCode}</em>,
              }))}
              onPick={(c) => who.set({ country: c })}
            />
            <input
              id="ad-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              enterKeyHint="next"
              data-carry="phone"
              aria-invalid={!!fault('phone') || undefined}
              aria-describedby={say}
              placeholder={country?.code === 'EG' ? '0100 000 0000' : ''}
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
                const s = spoken(p.country, p.phone, who.code);
                if (p.country === 'EG' && !who.faults.phone && s !== p.phone)
                  who.set({ phone: s });
                who.leave('phone');
              }}
              onPaste={paste}
              onKeyDown={onward('phone')}
            />
          </span>
        )}
      </Field>
      <Field
        id="email"
        label={t.fact.email}
        hint={who.asking === 'email' ? t.checking : null}
        bad={fault('email')}
        good={good('email')}
      >
        {(say) => (
          <span className="ad-in">
            <input
              id="ad-email"
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              aria-invalid={!!fault('email') || undefined}
              aria-describedby={say}
              placeholder="name@example.com"
              value={p.email}
              onChange={(e) => who.set({ email: e.target.value })}
              onBlur={() => who.leave('email')}
              onPaste={paste}
              onKeyDown={onward('email')}
            />
          </span>
        )}
      </Field>
      <Field
        id="birth"
        label={t.fact.birth}
        bad={fault('birth')}
        good={good('birth')}
      >
        {(say) => (
          <Birth
            who={who}
            l={l}
            id="ad-birth"
            describedBy={say}
            onEnter={onward('birth')}
            onPaste={paste}
          />
        )}
      </Field>
      <Field
        id="telegram"
        label={t.m.telegram}
        hint={t.m.optional}
        bad={
          extra.telegram && extraLeft.has('telegram') ? t.m.badTelegram : null
        }
      >
        {(say) => (
          <span className="ad-in">
            <input
              id="ad-telegram"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={
                (extra.telegram && extraLeft.has('telegram')) || undefined
              }
              aria-describedby={say}
              placeholder="@username"
              value={p.telegram}
              onChange={(e) => who.set({ telegram: e.target.value.trim() })}
              onBlur={() => setExtraLeft((s) => new Set(s).add('telegram'))}
              onKeyDown={onward('telegram')}
            />
          </span>
        )}
      </Field>
      <Field
        id="username"
        label={t.m.username}
        bad={
          who.taken.username
            ? t.m.takenUsername
            : extra.username && extraLeft.has('username')
              ? t.m.badUsername
              : null
        }
      >
        {(say) => (
          <span className="ad-in">
            <input
              id="ad-username"
              dir={who.whole.username ? 'ltr' : undefined}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={
                (extra.username && extraLeft.has('username')) || undefined
              }
              aria-describedby={say}
              placeholder={t.m.fromMail}
              value={who.whole.username}
              onChange={(e) => who.set({ username: e.target.value.trim() })}
              onBlur={() => setExtraLeft((s) => new Set(s).add('username'))}
              onKeyDown={onward('username')}
            />
          </span>
        )}
      </Field>
      <Field
        id="password"
        label={t.m.password}
        hint={t.m.ready}
        bad={
          extra.password && extraLeft.has('password') ? t.m.badPassword : null
        }
      >
        {(say) => (
          <SecretInput
            /* Another one, or another tab: covered again. */
            cover={`${active}${who.made}`}
            home={home}
            l={l}
            id="ad-password"
            aria-invalid={
              (extra.password && extraLeft.has('password')) || undefined
            }
            aria-describedby={say}
            value={who.password}
            onChange={(e) => who.setPassword(e.target.value)}
            onBlur={() => setExtraLeft((s) => new Set(s).add('password'))}
            onKeyDown={onward('password')}
            tools={
              <button
                type="button"
                className="ad-tool"
                aria-label={t.another}
                onClick={who.again}
              >
                <RefreshCw
                  key={who.password}
                  className="ad-turned"
                  size={18}
                  aria-hidden
                />
              </button>
            }
          />
        )}
      </Field>
    </div>
  );

  /* On a phone what has happened comes first once it is saved: everything goes to its new place instead of jumping. */
  const review = useRef<HTMLDivElement>(null);
  const stood = useRef<number[]>([]);
  useLayoutEffect(() => {
    const all = [...(review.current?.children ?? [])] as HTMLElement[];
    const now = all.map((el) => el.offsetTop);
    if (saved && !calm() && stood.current.length === all.length) {
      review.current!.closest('.ad-scroll')?.scrollTo({ top: 0 });
      all.forEach((el, i) => {
        const by = stood.current[i]! - now[i]!;
        if (Math.abs(by) > 2)
          play(
            el,
            [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
            { duration: 460, easing: GLIDE },
          );
      });
    }
    stood.current = now;
  }, [saved, step]);

  /* What was saved is what is shown, also when it was an earlier try that got through. */
  const as = state.name === 'saved' ? state.as : null;
  const o = as?.offer ?? draft.offer;
  const parts = as?.parts
    ? as.parts.map((x) => ({
        amount: BigInt(x.amountMinor),
        days: x.dueOffsetDays,
      }))
    : as
      ? [{ amount: BigInt(as.offer.priceMinor), days: 0 }]
      : draft.plan.parts;
  const two = (
    <>
      <div className="ad-who">
        <p>
          <b data-carry="name" dir="auto">
            {p.name.trim()}
          </b>
          <span dir="ltr" data-carry="phone">
            {p.phone}
          </span>
        </p>
        <button type="button" className="ad-text" onClick={() => go(0)}>
          {t.m.edit}
          <span className="sr-only"> {t.m.client}</span>
        </button>
      </div>
      {lost && !offers ? (
        <NoOffers lost={lost} l={l} />
      ) : offers && !onSale.length ? (
        <div className="ad-empty">
          <b>{t.m.noPacks}</b>
          <p>{t.m.noPacksSub}</p>
          <button type="button" className="ad-soft" onClick={port.packages}>
            {t.openPackages}
          </button>
        </div>
      ) : (
        <Agree
          draft={draft}
          shelf={shelf}
          l={l}
          home={home}
          loading={!offers}
          bad={
            asked && !draft.offer ? (shelf.name ? 'length' : 'package') : null
          }
        />
      )}
    </>
  );

  const line = (label: string, value: ReactNode, ltr = true) => (
    <div>
      <dt>{label}</dt>
      <dd dir={ltr ? 'ltr' : undefined}>{value}</dd>
    </div>
  );
  const three = o ? (
    <div ref={review} className="ad-review" data-saved={saved || undefined}>
      <section aria-labelledby={`${uid}a`}>
        <header>
          <h3 id={`${uid}a`}>{t.m.client}</h3>
          {saved || busy ? null : (
            <button type="button" className="ad-text" onClick={() => go(0)}>
              {t.m.edit}
            </button>
          )}
        </header>
        <strong data-start tabIndex={-1} data-carry="name" dir="auto">
          {p.name.trim()}
        </strong>
        <dl>
          <div>
            <dt>{t.fact.phone}</dt>
            <dd dir="ltr">
              {p.country === 'EG' ? '' : `+${who.code} `}
              <span data-carry="phone">{p.phone}</span>
            </dd>
          </div>
          {line(t.fact.email, p.email)}
          {line(t.fact.birth, dayText(whole(p.birth), l), false)}
          {p.telegram ? line(t.m.telegram, p.telegram) : null}
          {line(t.m.username, who.whole.username)}
          {line(
            t.m.password,
            <SecretText
              home={home}
              l={l}
              value={who.password}
              onCopy={() => void copy()}
            />,
            false,
          )}
        </dl>
      </section>
      <section className="ad-lit" aria-labelledby={`${uid}b`}>
        <header>
          <h3 id={`${uid}b`}>
            <bdi>{o.nameEn}</bdi>
            <small>
              {lengthOf(o, l)}
              {o.market ? `${t.comma}${t.market[o.market] ?? o.market}` : ''}
            </small>
          </h3>
          {saved || busy ? null : (
            <button type="button" onClick={() => go(1)}>
              {t.m.edit}
              <span className="sr-only"> {t.m.agreed}</span>
            </button>
          )}
        </header>
        <strong dir="ltr" data-carry="price">
          {amountText(o.priceMinor, o.currency)} <small>{o.currency}</small>
        </strong>
        <ol>
          {parts.length === 1 ? (
            <li>{t.m.allThen}</li>
          ) : (
            parts.map((x, i) => (
              <li key={i}>
                <b dir="ltr">{amountText(x.amount, o.currency)}</b>
                <span>{i ? t.m.after(x.days) : t.m.onApproval}</span>
              </li>
            ))
          )}
        </ol>
      </section>
      <Moments
        at={saved ? 1 : 0}
        way={
          signs ? (
            <a className="ad-way" href={port.approval(state.id)}>
              {t.openWaiting}
            </a>
          ) : null
        }
        of={[
          saved ? [t.m.saved, t.m.savedSub] : [t.m.now, t.m.nowSub],
          [saved ? t.m.waitsYou : t.m.then, t.m.thenSub],
          [t.m.money, t.m.moneySub(moneyIn(parts[0]!.amount, o.currency))],
        ]}
      />
    </div>
  ) : null;

  return (
    <section
      className="ad-method"
      role="tabpanel"
      id="ad-panel-client"
      aria-labelledby="ad-tab-client"
      hidden={!active}
    >
      <Rail at={step} done={saved ? t.waiting(first) : null} go={go} l={l} />
      <div className="ad-scroll">
        <div className={active ? 'ad-now' : undefined}>
          {step === 0 ? one : step === 1 ? two : three}
        </div>
      </div>
      <p className="sr-only" role="status">
        {saved
          ? t.waiting(first)
          : busy
            ? t.adding(first)
            : t.m.stepOf(step + 1, t.m.steps[step]!)}
      </p>
      {trouble}
      <footer className="ad-foot">
        {saved ? (
          <button
            type="button"
            className="ad-soft"
            onClick={() => (signs && !sure ? setSure(true) : onAgain())}
          >
            {signs && sure ? t.m.without : t.addAnother}
          </button>
        ) : step ? (
          <button
            type="button"
            className="ad-soft"
            disabled={busy}
            onClick={() => go(step - 1)}
          >
            {t.m.back}
          </button>
        ) : null}
        <div className="ad-tells">
          {saved ? (
            <p aria-live="polite" data-bad={(signs && sure) || undefined}>
              {signs && sure
                ? t.m.notCopied
                : who.taking === 'noted'
                  ? t.m.notedSub
                  : who.taking
                    ? t.copied
                    : t.m.copyWhy}
            </p>
          ) : step === 1 ? (
            <Sum draft={draft} l={l} />
          ) : step === 2 ? (
            <p className="ad-only-phone">{t.m.waitsNoMoney}</p>
          ) : null}
        </div>
        {saved ? (
          who.taking ? (
            <a className="ad-go" href={port.approval(state.id)}>
              {t.openWaiting}
            </a>
          ) : (
            <button
              type="button"
              className="ad-go"
              data-first
              onClick={() => (who.blocked ? who.took('noted') : void copy())}
            >
              {who.blocked ? (
                <Check size={18} aria-hidden />
              ) : (
                <Copy size={18} aria-hidden />
              )}
              {who.blocked ? t.m.noted : t.copySign}
            </button>
          )
        ) : step === 1 && (offers ? !onSale.length : !!lost) ? null : (
          <button
            type="button"
            className="ad-go"
            aria-busy={busy || undefined}
            onKeyDown={(e) => e.repeat && e.preventDefault()}
            onClick={() => (step < 2 ? go(step + 1) : void save())}
          >
            <span key={busy ? 'b' : step < 2 ? 'n' : 's'}>
              {step < 2 ? t.m.next : busy ? t.adding(first) : t.add(first)}
            </span>
            {busy ? (
              <LoaderCircle className="ad-spin" size={18} aria-hidden />
            ) : null}
          </button>
        )}
      </footer>
    </section>
  );
}
