'use client';
import { Check, ChevronDown, X } from 'lucide-react';
import { Dialog, DropdownMenu } from 'radix-ui';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import './dialog.css';
import type { Said } from './answers';
import type { Client, Lang, TermPage } from './model';
import type { Done, Port, Why } from './port';
import type { Proof } from './proof';

/** How the reading of older pieces stands. */
export type Older = { [k in 'terms' | 'readings']: '' | 'busy' | 'failed' };
/* ---- the file that is open, and what can be done with it */
export type File = {
  c: Client;
  port: Port;
  /** Does it, reads the file again, and answers once the page shows how it is now. */
  act: (what: () => Promise<Done>, did?: Proof) => Promise<Done>;
  /** What was done and is worth a line of its own, until the next thing is done. */
  told: string | null;
  tell: (line: string | null) => void;
  /** A press nobody knows the end of. Looks once more; until it is settled no money or days are recorded here. */
  doubt: (() => Promise<Done>) | null;
  /** Reads the file again now. Null when it could not be read. */
  look: () => Promise<Client | null>;
  past: Older;
  /** Subscriptions before the first one here, or as far back as the subscription, payment or check-in `at`. */
  olderTerms: (at?: string) => Promise<TermPage | null>;
  /** Readings back to that day; null: all of them. Does nothing when they are here already. */
  olderReadings: (since: string | null) => Promise<void>;
  answers: Record<string, Said>;
  /** Check-ins whose answers could not be read. */
  unread: ReadonlySet<string>;
  ask: (ids: string[]) => void;
  drafts: Record<string, string>;
  draft: (key: string, text: string) => void;
};
const Ctx = createContext<File | null>(null);
export const FileProvider = Ctx.Provider;
export const useFile = () => useContext(Ctx)!;

/* ---- words, numbers and days */
export function useSay() {
  const lang = useContext(LangCtx);
  return useMemo(() => sayIn(lang), [lang]);
}
const made: Partial<Record<Lang, ReturnType<typeof build>>> = {};
/** One set of formatters for each language: making them is what is slow. */
export const sayIn = (lang: Lang) => (made[lang] ??= build(lang));
function build(lang: Lang) {
  const ar = lang === 'ar',
    loc = ar ? 'ar-EG-u-nu-latn' : 'en-GB';
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const numbers = [0, 1, 2].map(
      (d) =>
        new Intl.NumberFormat(ar ? loc : 'en', { maximumFractionDigits: d }),
    ),
    kinds = {
      short: {},
      long: { year: 'numeric' },
      day: { weekday: 'long' },
    } as const;
  const dates = Object.fromEntries(
    (['UTC', 'Africa/Cairo'] as const).flatMap((z) =>
      (Object.keys(kinds) as (keyof typeof kinds)[]).map((k) => [
        z + k,
        new Intl.DateTimeFormat(loc, {
          day: 'numeric',
          month: 'short',
          ...kinds[k],
          timeZone: z,
        }),
      ]),
    ),
  );
  const clock = new Intl.DateTimeFormat(loc, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Africa/Cairo',
    }),
    cash = [0, 2].map(
      (d) => new Intl.NumberFormat('en', { minimumFractionDigits: d }),
    );
  const n = (v: number, digits: 0 | 1 | 2 = 2) => numbers[digits]!.format(v);
  const signed = (v: number) =>
    `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v))}`;
  const date = (d: string, how: 'short' | 'long' | 'day' = 'short') =>
    dates[(d.length > 10 ? 'Africa/Cairo' : 'UTC') + how]!.format(
      new Date(d.length > 10 ? d : `${d}T00:00:00Z`),
    );
  const time = (iso: string) => clock.format(new Date(iso));
  /* Counted the way people say it in Egypt: يوم، يومين، 5 أيام، 14 يوم. */
  const AR = {
    day: ['يوم', 'يومين', 'أيام'],
    hour: ['ساعة', 'ساعتين', 'ساعات'],
    week: ['أسبوع', 'أسبوعين', 'أسابيع'],
    month: ['شهر', 'شهرين', 'شهور'],
  } as const;
  const units = Object.fromEntries(
    (Object.keys(AR) as (keyof typeof AR)[]).map((u) => [
      u,
      new Intl.NumberFormat('en', {
        style: 'unit',
        unit: u,
        unitDisplay: 'long',
        maximumFractionDigits: 0,
      }),
    ]),
  );
  const unit = (v: number, u: keyof typeof AR) => {
    if (!ar) return units[u]!.format(v);
    const [one, two, few] = AR[u],
      m = v % 100;
    return v === 1
      ? one
      : v === 2
        ? two
        : `${n(v)} ${m >= 3 && m <= 10 ? few : one}`;
  };
  const ago = (iso: string, now: number) => {
    const h = Math.floor((now - Date.parse(iso)) / 3_600_000);
    return h < 1
      ? t('just now', 'دلوقتي')
      : h < 48
        ? t(`${unit(h, 'hour')} ago`, `من ${unit(h, 'hour')}`)
        : t(
            `${unit(Math.floor(h / 24), 'day')} ago`,
            `من ${unit(Math.floor(h / 24), 'day')}`,
          );
  };
  const money = (minor: number, cur: string) =>
    `\u2066${cash[minor % 100 ? 1 : 0]!.format(minor / 100)} ${cur}\u2069`;
  /** Why it did not happen, and what that means for what was typed. */
  const why = (w: Why, kept = '') => {
    const words: Record<Why, [string, string]> = {
      failed: [
        'It was not saved. Nothing changed. Try again.',
        'ما اتحفظش، ومفيش حاجة اتغيرت. جرّب تاني.',
      ],
      changed: [
        'This changed meanwhile. You see it as it is now; check it and try again.',
        'حاجة اتغيرت في النص. اللي قدامك هو الوضع دلوقتي، راجعه وجرّب تاني.',
      ],
      denied: [
        'Your account cannot do this any more. Sign in again.',
        'حسابك مش مسموح له بده دلوقتي. سجّل دخول تاني.',
      ],
      refused: [
        'This is not possible as it is. Nothing changed.',
        'ده مش ممكن بالشكل ده. مفيش حاجة اتغيرت.',
      ],
      taken: [
        'This day already has a reading. Correct that one.',
        'اليوم ده ليه قراءة. صحّحها هي.',
      ],
      closed: [
        'This account is not open, so nothing can be added.',
        'الحساب ده مش مفتوح، فمفيش حاجة تتضاف.',
      ],
      off: [
        'Measurements are switched off in this workspace.',
        'القياسات مقفولة في المساحة دي.',
      ],
      limited: [
        'Too many in a short time. Try again later.',
        'عدد كبير في وقت قصير. جرّب بعد شوية.',
      ],
      nolink: [
        'The connection broke before the link came. Make another one.',
        'النت قطع قبل ما اللينك يوصل. اعمل واحد تاني.',
      ],
      lost: [
        'The connection broke and nothing was recorded. You can press again.',
        'النت قطع ومفيش حاجة اتسجلت. تقدر تضغط تاني.',
      ],
      unsure: [
        'The connection broke before the answer came, so it may be recorded already. Don’t record it again until you have checked.',
        'النت قطع قبل ما الرد يوصل، فممكن يكون اتسجّل خلاص. ما تسجّلوش تاني قبل ما تتأكد.',
      ],
    };
    return t(...words[w]) + (kept ? ` ${kept}` : '');
  };
  return { ar, t, n, signed, date, time, unit, ago, money, why, lang };
}
export type Say = ReturnType<typeof build>;
const LangCtx = createContext<Lang>('en');
export const LangProvider = LangCtx.Provider;
export { firstName } from './names';

/* ---- one dialog. On a phone it is a sheet. It says whose it is, every time. */
export function Ask({
  open,
  close,
  title,
  who,
  children,
  tone,
}: {
  open: boolean;
  close: () => void;
  title: string;
  who?: Client;
  children: ReactNode;
  tone?: 'wide';
}) {
  const { ar, t, lang } = useSay(),
    from = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="cd-veil" />
        <Dialog.Content
          className="cd cx-ask"
          data-tone={tone}
          dir={ar ? 'rtl' : 'ltr'}
          lang={lang}
          aria-describedby={undefined}
          /* What was in hand before it opened gets the keyboard back, however it closes. */
          onOpenAutoFocus={() => {
            from.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const x = from.current,
              y =
                x?.isConnected &&
                x !== document.body &&
                !x.closest('[role=menu]')
                  ? x
                  : document.querySelector<HTMLElement>('.cx-more');
            requestAnimationFrame(() => y?.focus());
          }}
        >
          <header>
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {who && (
                <p className="cx-whose">
                  <b>
                    <bdi>{who.name}</bdi>
                  </b>{' '}
                  {who.username && <bdi dir="ltr">@{who.username}</bdi>} ·{' '}
                  <bdi>{who.wsName}</bdi>
                </p>
              )}
            </div>
            <Dialog.Close className="cd-x" aria-label={t('Close', 'اقفل')}>
              <X size={18} aria-hidden />
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
/** The two buttons of a dialog, and what happened when it did not work. What was typed or picked stays. */
export function Act({
  label,
  busyLabel,
  go,
  close,
  disabled,
  bad,
  ready,
}: {
  /** Says what is still missing, and stops. */
  ready?: () => boolean;
  label: string;
  busyLabel: string;
  go: () => Promise<Done>;
  close: () => void;
  disabled?: boolean;
  bad?: boolean;
}) {
  const { t, why } = useSay();
  const [busy, setBusy] = useState(false),
    { doubt } = useFile(),
    [failed, setFailed] = useState<Extract<Done, { ok: false }> | null>(null);
  /* Opened while an earlier press is still unknown: it starts by looking, too. */
  const late: Extract<Done, { ok: false }> | null =
      failed ??
      (doubt && !busy ? { ok: false, why: 'unsure', again: doubt } : null),
    look = late?.again,
    words = useRef<HTMLParagraphElement>(null),
    run = async (f: () => Promise<Done>) => {
      setBusy(true);
      const done = await f();
      setBusy(false);
      if (done.ok) close();
      else setFailed(done);
    };
  /* In a long sheet the answer must not wait below the edge. */
  const heard = !!late;
  useEffect(() => {
    if (heard) words.current?.scrollIntoView({ block: 'nearest' });
  }, [heard]);
  return (
    <>
      <p
        ref={words}
        role="alert"
        className="cd-bad"
        data-ask={look ? '' : undefined}
        hidden={!late}
      >
        {late && why(late.why)}
      </p>
      <footer>
        <button type="button" className="cd-plain" onClick={close}>
          {look ? t('Close', 'اقفل') : t('Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="cd-main"
          data-bad={(bad && !look) || undefined}
          disabled={(disabled && !look) || busy}
          onClick={() => {
            if (busy) return;
            /* Nobody knows whether it was written: from here it can only be looked at, never pressed a second time. */
            if (look) return void run(look);
            if (ready && !ready()) return;
            setFailed(null);
            void run(go);
          }}
        >
          {look
            ? busy
              ? t('Checking', 'بنتأكد')
              : t('Check what was recorded', 'اتأكد اتسجّل إيه')
            : busy
              ? busyLabel
              : label}
        </button>
      </footer>
    </>
  );
}

/** One choice out of a few, in LIFTER's own menu. */
export function Pick({
  label,
  value,
  set,
  options,
}: {
  label: string;
  value: string;
  set: (id: string) => void;
  options: { id: string; label: string; about?: string }[];
}) {
  const { ar, lang } = useSay(),
    on = options.find((o) => o.id === value);
  return (
    <DropdownMenu.Root dir={ar ? 'rtl' : 'ltr'} modal={false}>
      <DropdownMenu.Trigger className="cx-pick">
        <span className="sr-only">{label}: </span>
        <b>
          <bdi>{on?.label}</bdi>
        </b>
        {on?.about && <small>{on.about}</small>}
        <ChevronDown size={16} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="cx-menu"
          align="start"
          sideOffset={6}
          lang={lang}
        >
          <DropdownMenu.RadioGroup value={value} onValueChange={set}>
            {options.map((o) => (
              <DropdownMenu.RadioItem key={o.id} value={o.id}>
                <i>{o.id === value && <Check size={16} aria-hidden />}</i>
                <span>
                  <bdi>{o.label}</bdi>
                  {o.about && <small>{o.about}</small>}
                </span>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
