'use client';

/** What the page knows: how money, time and state are said, and how an address that exists once is handled. */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { currencyExponent } from '../../../lib/packages/money';
import {
  decimalToMinor,
  minorToDecimal,
  type LinkOffer,
} from '../../../lib/registration-links/list-model';
import { parseSchedule } from '../../../lib/registration-links/validation';
import { useDeckContext } from '../deck/context';
import { useReportUnsaved } from '../deck/useReportUnsaved';
import type { Link } from '../../../lib/platform-owner/registration-links';
import type { Outcome } from './store';
import {
  addPart,
  canDivide,
  moveJoint,
  planFor,
  removePart,
  rescale,
  setAmount,
  setDays,
  toInstallments,
  total,
  type Mode,
  type Part,
  type Plan,
} from './plan';
import { useData } from './store';
import { wordsFor, type Words } from './words';

export function useWords(): { locale: Locale; t: Words; wsName: string } {
  const shell = useDeckContext()!;
  return {
    locale: shell.locale,
    t: wordsFor(shell.locale),
    wsName: shell.ws?.label ?? '',
  };
}

/* --------------------------------------------------------------- money */

const exponents = new Map<string, number>();
export function placesOf(currency: string) {
  let places = exponents.get(currency);
  if (places === undefined)
    exponents.set(currency, (places = currencyExponent(currency) ?? 2));
  return places;
}
export const unitOf = (currency: string) => 10n ** BigInt(placesOf(currency));
/** `3,780` or `1,234.50`: exact, and whole amounts lose their empty decimals. */
export function amountText(minor: string | bigint, currency: string) {
  const [whole, part] = minorToDecimal(String(minor), placesOf(currency)).split(
    '.',
  );
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return part && !/^0+$/.test(part) ? `${grouped}.${part}` : grouped;
}
/** Money inside a sentence, isolated so an Arabic line cannot turn it round. */
export const moneyIn = (minor: string | bigint, currency: string) =>
  `\u2066${amountText(minor, currency)}\u00a0${currency}\u2069`;
export function Money({
  minor,
  currency,
  className = '',
}: {
  minor: string | bigint;
  currency: string;
  className?: string;
}) {
  return (
    <bdi dir="ltr" className={`lrs-money ${className}`}>
      {amountText(minor, currency)}
      <small>{'\u00a0' + currency}</small>
    </bdi>
  );
}
/** Arabic digits and marks are read as what they are. */
export const plainDigits = (text: string) =>
  text
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/٫/g, '.')
    .replace(/[٬،]/g, ',');
/** Exact, or nothing: a comma only separates thousands, and anything that is not a plain amount is refused, not repaired. */
export const parseAmount = (text: string, currency: string) => {
  const plain = plainDigits(text).trim();
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d*)?$/.test(plain)
    ? decimalToMinor(
        plain.replace(/,/g, '').replace(/\.$/, ''),
        placesOf(currency),
      )
    : null;
};
export const percent = (bp: number) => String(bp / 100);

/* ---------------------------------------------------------------- time */

const tag = (l: Locale) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const CAIRO = 'Africa/Cairo';
const formats = new Map<string, Intl.DateTimeFormat>();
function format(l: Locale, key: 'clock' | 'day') {
  const id = l + key;
  let f = formats.get(id);
  if (!f)
    formats.set(
      id,
      (f = new Intl.DateTimeFormat(
        tag(l),
        key === 'clock'
          ? {
              timeZone: CAIRO,
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            }
          : { timeZone: CAIRO, day: 'numeric', month: 'short' },
      )),
    );
  return f;
}
const dayKeys = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO });
/** The day in Cairo, as `2026-12-24`. */
export const dayKey = (at: number | string) => dayKeys.format(new Date(at));
export const clock = (at: number | string, l: Locale) =>
  /* The time never parts from its am or pm. */
  format(l, 'clock').format(new Date(at)).replace(/ /g, '\u00a0');
export function dayName(at: number | string, now: number, l: Locale) {
  const t = wordsFor(l);
  const key = dayKey(at);
  if (key === dayKey(now)) return t.today;
  if (key === dayKey(now - 86_400_000)) return t.yesterday;
  if (key === dayKey(now + 86_400_000)) return t.tomorrow;
  return format(l, 'day').format(new Date(at));
}
/** Inside a sentence an English "Tomorrow" loses its capital. */
export function moment(
  at: number | string,
  now: number,
  l: Locale,
  alone = false,
) {
  const day = dayName(at, now, l);
  return wordsFor(l).at(
    !alone && /^[TY]/.test(day) ? day.toLowerCase() : day,
    clock(at, l),
  );
}
export const apart = (until: number | string, now: number) => {
  const all = Math.max(0, Math.ceil((+new Date(until) - now) / 60_000));
  return { h: Math.floor(all / 60), m: all % 60, all };
};
export const isOpen = (l: Link) =>
  l.status === 'valid' || l.status === 'opened';
/** Under an hour is the one deadline worth a colour. */
export const isSoon = (l: Link, now: number) =>
  isOpen(l) && apart(l.valid_until, now).all < 60;
/** How much of its day a link has left, 0 to 1. */
export const lifeOf = (l: Link, now: number) =>
  Math.min(1, Math.max(0, (Date.parse(l.valid_until) - now) / 86_400_000));

/* --------------------------------------------------------------- links */

/** A package keeps its Latin name in Arabic too, set apart from the words around it (owner rule S85-PO-2). */
export const nameOf = (o: { name_en: string }) => o.name_en;
export const offerName = (o: LinkOffer) => o.nameEn;
export function stateText(l: Link, t: Words) {
  if (l.status === 'expired')
    return l.opened_at ? t.expiredAfter : t.expiredNever;
  return t.status[l.status];
}
export const partsOf = (l: Link) =>
  l.installments.length
    ? l.installments.map((i) => ({
        amount: BigInt(i.amount_minor),
        days: i.due_offset_days,
      }))
    : [{ amount: BigInt(l.price_minor), days: 0 }];
export const partWhen = (days: number, t: Words) =>
  days ? t.after(days) : t.onApproval;

/* ----------------------------------------------------------- the draft */

const alike = (o: LinkOffer, p: LinkOffer) =>
  o.nameEn === p.nameEn &&
  o.nameAr === p.nameAr &&
  o.durationDays === p.durationDays &&
  o.currency === p.currency &&
  o.market === p.market;
const sameOffer = (offers: readonly LinkOffer[], was: LinkOffer) =>
  offers.find((o) => o.versionId === was.versionId) ??
  offers.find((o) => alike(o, was)) ??
  null;
/** The package an earlier link sold, if it can still be sold. */
export const offerOf = (offers: readonly LinkOffer[], l: Link) =>
  offers.find((o) => o.versionId === l.package_version_id) ??
  offers.find(
    (o) =>
      o.nameEn === l.name_en &&
      o.durationDays === l.duration_days &&
      o.currency === l.currency &&
      o.market === l.market,
  ) ??
  null;
/** One link being made: package, payments and note. */
/** `given`: what is on sale, for a page that is not the links page (adding a client by hand). */
export function useDraft(given?: { offers: LinkOffer[]; canSplit: boolean }) {
  return useDraftOf(given ?? useData());
}
function useDraftOf({
  offers,
  canSplit,
}: {
  offers: LinkOffer[];
  canSplit: boolean;
}) {
  /* What was chosen, not only its version: a package changed meanwhile is still the same package, and one that is gone
     leaves the choice open. It never becomes another one. */
  const [chosen, choose] = useState<LinkOffer | null>(null);
  const offer = chosen ? sameOffer(offers, chosen) : null;
  const price = BigInt(offer?.priceMinor ?? 1);
  const currency = offer?.currency ?? 'EGP';
  const unit = unitOf(currency);
  const [plan, setPlan] = useState<Plan>(() => planFor('full', price, unit));
  const [note, setNote] = useState('');
  const [custom, keepCustom] = useState<Part[] | null>(null);
  const held = useRef<Part[] | null>(null);
  /* A new package, or a new price for the same one, keeps the shape of the plan and recalculates the money. */
  const [basis, setBasis] = useState({ price, unit });
  if (basis.price !== price || basis.unit !== unit) {
    setBasis({ price, unit });
    setPlan((old) => rescale(old, basis.price, price, basis.unit, unit));
  }
  const divisible = canSplit && canDivide(price);
  return {
    offer,
    price,
    currency,
    unit,
    plan,
    note,
    setNote,
    divisible,
    pick: (id: string) =>
      choose(offers.find((o) => o.versionId === id) ?? null),
    /** Going to another way of paying and back finds the custom plan as it was left. */
    mode: (mode: Mode) => {
      if (plan.mode === 'custom') keepCustom(plan.parts);
      const back =
        mode === 'custom' && custom && total(custom) === price
          ? { mode, parts: custom }
          : plan;
      setPlan(planFor(mode, price, unit, back));
    },
    /** One edit works from the amounts as they were when it began, so going too far and back changes nothing else. */
    hold: () => {
      held.current ??= plan.parts;
    },
    letGo: () => {
      held.current = null;
    },
    undo: () => {
      const parts = held.current;
      if (parts) setPlan((old) => ({ ...old, parts }));
    },
    amount: (i: number, to: bigint) => {
      const from = held.current;
      setPlan((old) => ({
        ...old,
        parts: setAmount(from ?? old.parts, i, to),
      }));
    },
    joint: (i: number, first: bigint) =>
      setPlan((old) => ({ ...old, parts: moveJoint(old.parts, i, first) })),
    days: (i: number, to: number) =>
      setPlan((old) => ({ ...old, parts: setDays(old.parts, i, to) })),
    /** Ask for a number of payments; the ones already there keep their shape. */
    count: (n: number) =>
      setPlan((old) => {
        if (n < 2) return planFor('full', price, unit);
        let parts = old.parts;
        while (parts.length < n) {
          const next = addPart(parts, unit);
          if (next.length === parts.length) break;
          parts = next;
        }
        while (parts.length > n)
          parts = removePart(parts, parts.length - 1, unit);
        return { mode: 'custom', parts };
      }),
    add: () =>
      setPlan((old) => ({ mode: 'custom', parts: addPart(old.parts, unit) })),
    remove: (i: number) =>
      setPlan((old) => {
        const parts = removePart(old.parts, i, unit);
        return parts.length < 2
          ? planFor('full', price, unit)
          : { mode: 'custom', parts };
      }),
    /** Start from an earlier link; a package that is gone leaves the choice open. */
    like: (l: Link) => {
      const same = offerOf(offers, l);
      choose(same);
      setNote('');
      const p = BigInt(same?.priceMinor ?? price);
      const u = unitOf(same?.currency ?? currency);
      setBasis({ price: p, unit: u });
      const parts = partsOf(l);
      const fits =
        same &&
        canSplit &&
        parts.length > 1 &&
        parts.reduce((s, x) => s + x.amount, 0n) === p;
      setPlan(
        fits
          ? {
              mode:
                parts.length === 2 && parts[1]!.days === 30
                  ? 'split'
                  : 'custom',
              parts,
            }
          : planFor('full', p, u),
      );
    },
    fresh: (first?: LinkOffer) => {
      choose(first ?? null);
      keepCustom(null);
      setNote('');
      setPlan(planFor('full', price, unit));
    },
    /** Checked by the product's own rule before anything is asked for. */
    terms: () => {
      const terms = toInstallments(plan);
      return parseSchedule(terms, String(price)) === undefined
        ? undefined
        : terms;
    },
  };
}
export type Draft = ReturnType<typeof useDraft>;

/* ----------------------------------------------------------- creating */

export type Trouble = Exclude<Outcome['status'], 'ok'> | 'pick' | 'check';
export function useIssue(onFull: () => void) {
  const { issue } = useData();
  const { t } = useWords();
  const [busy, setBusy] = useState(false);
  /* Said in words when it takes longer than the motion explains, and at once when there is no motion. */
  const [working, setWorking] = useState(false);
  const [trouble, setTrouble] = useState<{
    kind: Trouble;
    text: string;
  } | null>(null);
  const sending = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  /* The answer may hold the only copy of an address: nothing leaves quietly while it is on its way. */
  useReportUnsaved(busy);
  return {
    busy,
    working,
    trouble,
    clear: useCallback(() => setTrouble(null), []),
    run: async (draft: Draft) => {
      if (sending.current) return null;
      const terms = draft.terms();
      if (!draft.offer || terms === undefined) {
        setTrouble(
          draft.offer
            ? { kind: 'check', text: t.checkPlan }
            : { kind: 'pick', text: t.pickFirst },
        );
        return null;
      }
      sending.current = true;
      setBusy(true);
      const slow = setTimeout(() => setWorking(true), calm() ? 0 : 450);
      setTrouble(null);
      const { currency } = draft.offer;
      let r: Outcome;
      try {
        r = await issue(draft.offer, terms, draft.note);
      } catch {
        /* No answer is not a no: the same request can be sent again safely. */
        r = { status: 'unsure' };
      } finally {
        sending.current = false;
        clearTimeout(slow);
      }
      if (!here.current) return null;
      setBusy(false);
      setWorking(false);
      if (r.status === 'ok') return r;
      if (r.status === 'full') onFull();
      setTrouble({
        kind: r.status,
        text:
          r.status === 'stale'
            ? r.to === null
              ? t.gone
              : r.to === r.from
                ? t.staleOther
                : t.stale(moneyIn(r.from, currency), moneyIn(r.to, currency))
            : r.status === 'full'
              ? t.refused
              : t[r.status],
      });
      return null;
    },
  };
}

/** Copying, sharing and leaving, for an address that exists once. The value always comes from `address`, never the screen. */
/** How the address was taken. A message can be copied without the address in it, and then nothing was taken. */
export type Took = 'link' | 'message' | 'other';
export function useHandover(
  address: string | null,
  onLeave: () => void,
  /** Runs what changes on the screen, so it can move. */
  change: (fn: () => void) => void = (fn) => fn(),
) {
  const [took, setTook] = useState<Took | null>(null);
  const taken = took !== null;
  const [fresh, setFresh] = useState<'link' | 'message' | null>(null);
  const [problem, setProblem] = useState<
    'blocked' | 'noShare' | 'stopped' | null
  >(null);
  const [asking, setAsking] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const [seen, setSeen] = useState(address);
  if (seen !== address) {
    setSeen(address);
    /* Leaving keeps the last word that was said: a warning must not come back while the page closes. */
    if (address) {
      setTook(null);
      setFresh(null);
    }
    setProblem(null);
    setAsking(false);
  }
  const risky = !!address && !taken;
  useReportUnsaved(risky);
  const live = useRef(address);
  useEffect(() => {
    live.current = address;
  }, [address]);
  return {
    taken,
    took,
    /** Which copy has just worked. */
    fresh,
    problem,
    asking,
    copy: async (which: 'link' | 'message', text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        if (live.current !== address) return true;
        change(() => {
          setAsking(false);
          setProblem(null);
          if (address && text.includes(address)) setTook(which);
          setFresh(which);
        });
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setFresh(null), 2200);
        return true;
      } catch {
        change(() => {
          setAsking(false);
          setProblem('blocked');
        });
        return false;
      }
    },
    share: async (data: ShareData) => {
      setAsking(false);
      if (!navigator.share) return setProblem('noShare');
      try {
        await navigator.share(data);
        change(() => {
          setProblem(null);
          setTook('other');
        });
      } catch {
        setProblem('stopped');
      }
    },
    /** Selected and copied by hand counts as having it. */
    tookByHand: () => {
      change(() => {
        setTook('other');
        setProblem(null);
      });
    },
    /** Only the button that says so throws an uncopied address away. */
    leave: () => {
      if (risky) setAsking(true);
      else onLeave();
    },
    stay: () => setAsking(false),
    goAnyway: onLeave,
  };
}
export type Handover = ReturnType<typeof useHandover>;

/* -------------------------------------------------------------- typing */

/** A typed amount. It keeps exactly what was typed until the field is left, and never moves the caret. */
export function useAmount({
  value,
  currency,
  max,
  step,
  onChange,
  onHold,
  onLetGo,
  onUndo,
}: {
  value: bigint;
  currency: string;
  max: bigint;
  step: bigint;
  onChange: (to: bigint) => void;
  onHold: () => void;
  onLetGo: () => void;
  onUndo: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const read = draft === null ? null : parseAmount(draft, currency);
  const wrong = (minor: string | null) =>
    minor === null || BigInt(minor) > max || BigInt(minor) < 1n;
  const bad = draft !== null && wrong(read);
  return {
    bad,
    props: {
      inputMode: 'decimal' as const,
      autoComplete: 'off',
      dir: 'ltr' as const,
      value: draft ?? amountText(value, currency),
      'aria-invalid': bad || undefined,
      onChange: (e: { target: { value: string } }) => {
        const text = plainDigits(e.target.value).slice(0, 24);
        setDraft(text);
        const minor = parseAmount(text, currency);
        /* What cannot be used changes nothing: the plan goes back to how it was. */
        if (wrong(minor)) onUndo();
        else onChange(BigInt(minor!));
      },
      onFocus: onHold,
      onBlur: () => {
        setDraft(null);
        onLetGo();
      },
      onKeyDown: (e: ReactKeyboardEvent<HTMLInputElement>) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const by = e.shiftKey ? step * 10n : step;
        const to = e.key === 'ArrowUp' ? value + by : value - by;
        setDraft(null);
        onChange(to < 1n ? 1n : to > max ? max : to);
      },
    },
  };
}
export function useDays({
  value,
  onChange,
}: {
  value: number;
  onChange: (to: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && /^\d+$/.test(draft)) onChange(Number(draft));
    setDraft(null);
  };
  return {
    inputMode: 'numeric' as const,
    autoComplete: 'off',
    dir: 'ltr' as const,
    value: draft ?? String(value),
    onChange: (e: { target: { value: string } }) =>
      setDraft(plainDigits(e.target.value).replace(/\D/g, '').slice(0, 4)),
    onBlur: commit,
    onKeyDown: (e: ReactKeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') commit();
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      setDraft(null);
      onChange(value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    },
  };
}

/** Says a change once to assistive technology. The region exists before its words do. */
export function useSay() {
  const [said, setSaid] = useState('');
  return {
    say: useCallback((text: string) => setSaid(text), []),
    region: (
      <p className="sr-only" role="status">
        {said}
      </p>
    ),
  };
}
/** Selecting any part of the address and copying gives the whole address, whatever the letters on screen are doing. */
export function useExactCopy(address: string | null, selector: string) {
  useEffect(() => {
    if (!address) return;
    const onCopy = (e: ClipboardEvent) => {
      const at = getSelection();
      if (e.defaultPrevented || !at || at.isCollapsed) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea'))
        return;
      for (const el of document.querySelectorAll(selector))
        if (at.containsNode(el, true)) {
          e.preventDefault();
          e.clipboardData?.setData('text/plain', address);
          return;
        }
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [address, selector]);
}
/** The browser's Back closes what is open on this page before it leaves the page, the way Escape does. */
export function useBack(open: boolean, onBack: () => void) {
  const now = useRef({ open, onBack });
  useEffect(() => {
    now.current = { open, onBack };
  });
  const ours = () => !!(history.state as { lrs?: boolean } | null)?.lrs;
  const at = useRef(false);
  const step = useCallback(() => {
    /* The browser's own method: the router's version of it would draw the whole app again, for the same address. */
    History.prototype.pushState.call(
      history,
      { ...history.state, lrs: true },
      '',
    );
    at.current = true;
  }, []);
  useEffect(() => {
    at.current = ours();
    const onPop = () => {
      const was = at.current;
      at.current = ours();
      if (!was || at.current) return;
      if (!now.current.open) return history.back();
      now.current.onBack();
      /* Something may still be open: a question, or the step before. */
      setTimeout(() => {
        if (now.current.open && !at.current) step();
      }, 60);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);
  useEffect(() => {
    if (open && !at.current) step();
  }, [open, step]);
}
/** A held Enter is one press, not a journey. */
export const oncePerPress = (e: ReactKeyboardEvent) => {
  if (
    e.repeat &&
    (e.key === 'Enter' || e.key === ' ') &&
    (e.target as HTMLElement).closest('button')
  )
    e.preventDefault();
};
export const calm = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
