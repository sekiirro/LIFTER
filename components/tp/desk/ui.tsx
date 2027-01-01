'use client';
/** What the two queues share: their head, the choice of whose clients, search, the ways to reach a client, letters. */
import {
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  Phone,
  RotateCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Look } from '../../../lib/platform-owner/look';
import { telegramHref } from '../../../lib/trainer-portal/contact';
import { Peep } from '../../po/people/Peep';
import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';
import { useSay } from './say';

export const css = (x: Record<string, string | number>) => x as CSSProperties;
export const still = () =>
  typeof window !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The gym's own settle, once for everything that travels here. */
export const EASE = 'cubic-bezier(0.32,0.72,0,1)';

/** Own clients stand in full on a tile, a colleague's is a line drawing in a ring: told by shape, not by colour. */
export function Who({
  look,
  mine,
  size = 44,
}: {
  look: Look;
  mine: boolean;
  size?: number;
}) {
  return (
    <span
      className="tdk-who"
      data-mine={mine || undefined}
      style={css({ '--face': `${size}px` })}
      aria-hidden
    >
      <Peep f={look} tone={mine ? 'full' : 'line'} />
    </span>
  );
}
export const Name = ({ children }: { children: string }) => (
  <bdi
    className="tdk-name"
    data-ar={/[\u0600-\u06ff]/.test(children) || undefined}
  >
    {children}
  </bdi>
);

export type KeyRow = readonly [
  string,
  readonly string[],
  (e: KeyboardEvent) => void,
  string[],
];
/** Letters of this page: listed in the shell's own help, silent while somebody types, holds a layer open or turned them off. */
export function useKeys(title: string, rows: KeyRow[]) {
  const now = useRef(rows);
  useLayoutEffect(() => {
    now.current = rows;
  });
  const list = JSON.stringify(rows.map(([say, keys]) => [say, keys]));
  useEffect(
    () => tellPageKeys(title, JSON.parse(list) as [string, string[]][]),
    [title, list],
  );
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      /* On some layouts the question mark is the slash key without Shift: it belongs to the shell's list. */
      if (e.shiftKey || /[?؟]/.test(e.key) || !pageKeyAllowed(e)) return;
      const hit = now.current.find((r) => r[3].includes(e.code));
      if (!hit) return;
      /* Arrows belong to whatever is focused, unless that is this list or nothing. */
      if (
        e.code.startsWith('Arrow') &&
        document.activeElement &&
        document.activeElement !== document.body &&
        !document.activeElement.closest('[data-desk-row]')
      )
        return;
      e.preventDefault();
      hit[2](e);
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);
}
/** Escape undoes one thing at a time: the innermost one that listens. */
const layers: (() => void)[] = [];
export function useEscape(on: boolean, close: () => void) {
  const run = useRef(close);
  useLayoutEffect(() => {
    run.current = close;
  });
  useEffect(() => {
    if (!on) return;
    const me = () => run.current();
    layers.push(me);
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        layers.at(-1) !== me
      )
        return;
      if (document.querySelector('dialog[open],[aria-modal="true"]')) return;
      e.preventDefault();
      me();
    };
    document.addEventListener('keydown', key);
    return () => {
      layers.splice(layers.indexOf(me), 1);
      document.removeEventListener('keydown', key);
    };
  }, [on]);
}
/** J, K and the arrows walk the list; what is focused is only looked at, never opened. */
export function walk(root: RefObject<HTMLElement | null>, by: 1 | -1) {
  const all = [
    ...(root.current?.querySelectorAll<HTMLElement>('[data-desk-row]') ?? []),
  ];
  if (!all.length) return;
  const at = all.indexOf(document.activeElement as HTMLElement),
    on = all.findIndex(
      (x) =>
        x.getAttribute('aria-expanded') === 'true' ||
        x.getAttribute('aria-current') === 'true',
    ),
    to =
      all[
        Math.max(
          0,
          Math.min(all.length - 1, at < 0 ? (on < 0 ? 0 : on + by) : at + by),
        )
      ]!;
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

export function Head({
  mark,
  title,
  tour,
  children,
}: {
  mark: ReactNode;
  title: string;
  /** Where a product tour points when it speaks of the choices. */
  tour?: string;
  children?: ReactNode;
}) {
  return (
    <header className="tdk-head">
      <span className="tdk-mark" aria-hidden>
        {mark}
      </span>
      <h1 tabIndex={-1}>{title}</h1>
      <div className="tdk-tools" data-tour={tour}>
        {children}
      </div>
    </header>
  );
}
/** One control for "whose": the count is read first, the chosen half slides. Its width never depends on what is chosen. */
export function Scope({
  mine,
  set,
  all,
  own,
}: {
  mine: boolean;
  set: (v: boolean) => void;
  all: number | null;
  own: number | null;
}) {
  const { t } = useSay(),
    box = useRef<HTMLDivElement>(null);
  return (
    <div
      className="tdk-scope"
      role="radiogroup"
      aria-label={t('متابعات مين', 'Whose clients')}
      data-mine={mine || undefined}
      ref={box}
      onKeyDown={(e) => {
        if (
          !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
        )
          return;
        e.preventDefault();
        set(!mine);
        requestAnimationFrame(() =>
          box.current
            ?.querySelector<HTMLElement>('[aria-checked="true"]')
            ?.focus(),
        );
      }}
    >
      <i aria-hidden />
      {(
        [
          [false, all, t('في الجيم كله', 'in the whole gym')],
          [true, own, t('من عملائي', 'my clients')],
        ] as const
      ).map(([v, n, say]) => (
        <button
          key={say}
          type="button"
          role="radio"
          aria-checked={mine === v}
          tabIndex={mine === v ? 0 : -1}
          onClick={() => set(v)}
          data-tip={
            v
              ? t('عملائي بس', 'My clients only')
              : t('كل عملاء الجيم', 'Everybody in the gym')
          }
          data-tip-key="M"
        >
          <b>{n ?? '–'}</b> {say}
        </button>
      ))}
    </div>
  );
}
/** Opens in its own place, looks through everybody of the chosen side, and closes by clearing. */
export function Find({
  value,
  set,
  open,
  setOpen,
  busy,
  about,
}: {
  value: string;
  set: (v: string) => void;
  open: boolean;
  setOpen: (v: boolean) => void;
  busy: boolean;
  about: string;
}) {
  const { t } = useSay(),
    field = useRef<HTMLInputElement>(null),
    button = useRef<HTMLButtonElement>(null),
    id = useId();
  const shut = useCallback(() => {
    set('');
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  }, [set, setOpen]);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  return (
    <div className="tdk-find" data-open={open || undefined} role="search">
      <button
        ref={button}
        type="button"
        className="tdk-icon"
        aria-expanded={open}
        aria-controls={id}
        data-tip={about}
        data-tip-key="/"
        aria-label={about}
        onClick={() => (open ? field.current?.focus() : setOpen(true))}
      >
        <Search size={18} aria-hidden />
      </button>
      <input
        ref={field}
        id={id}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        dir="auto"
        value={value}
        aria-label={about}
        placeholder={about}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open || undefined}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          e.stopPropagation();
          if (value) set('');
          else shut();
        }}
      />
      {open && (
        <button
          type="button"
          className="tdk-clear"
          aria-label={t('اقفل البحث', 'Close search')}
          data-tip={t('اقفل البحث', 'Close search')}
          onClick={shut}
        >
          {busy ? (
            <RotateCw size={16} data-spin aria-hidden />
          ) : (
            <X size={16} aria-hidden />
          )}
        </button>
      )}
    </div>
  );
}

/** The preview: nothing leaves the page, each way to a client says what it would have done. */
export const Pretend = createContext(false);
/* ── reaching a client. Always the coach's own press: no text filled in, nothing sent, nothing recorded. ── */
export function Contact({
  who,
  wide,
  waiting,
  file,
  note,
}: {
  /** The number is on its way: its button keeps its place, so nothing moves when it comes. */
  waiting?: boolean;
  who: {
    id: string;
    name: string;
    /** undefined: not asked for, so nothing is said about it. */
    telegram: string | null | undefined;
    phone: string | null | undefined;
  };
  wide?: boolean;
  file: string;
  note: (say: string) => void;
}) {
  const { t, first } = useSay(),
    pretend = useContext(Pretend),
    href = telegramHref(who.telegram ?? null),
    name = first(who.name);
  return (
    <div
      className="tdk-reach"
      role="group"
      aria-label={t(`تواصل مع ${name}`, `Reach ${name}`)}
    >
      {who.telegram === undefined ? null : href ? (
        <a
          className={wide ? 'tdk-btn tdk-plain' : 'tdk-icon'}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-tip={t(
            `افتح شات ${name} على تيليجرام`,
            `Open the Telegram chat with ${name}`,
          )}
          aria-label={t(
            `افتح شات ${name} على تيليجرام`,
            `Open the Telegram chat with ${name}`,
          )}
          onClick={(e) => {
            if (!pretend) return;
            e.preventDefault();
            note(
              t(
                `تجربة: هنا كان هيفتح شات ${who.telegram} على تيليجرام. مفيش حاجة اتبعتت.`,
                `Mockup: this would open the Telegram chat with ${who.telegram}. Nothing was sent.`,
              ),
            );
          }}
        >
          <Send size={18} aria-hidden />
          {wide && <span>{t('تيليجرام', 'Telegram')}</span>}
        </a>
      ) : (
        <button
          type="button"
          className={wide ? 'tdk-btn tdk-plain' : 'tdk-icon'}
          aria-disabled
          data-tip={t(
            `${name}: مفيش يوزر تيليجرام`,
            `${name} has no Telegram username`,
          )}
          aria-label={t(`تيليجرام: مفيش يوزر`, 'Telegram: no username')}
          onClick={() =>
            note(
              t(
                `مفيش يوزر تيليجرام متسجل. افتح ملف العميل وضيفه.`,
                'No Telegram username on file. Add it in the client file.',
              ),
            )
          }
        >
          <Send size={18} aria-hidden />
          {wide && (
            <span>
              <span className="tdk-no">{t('مفيش ', 'No ')}</span>
              {t('تيليجرام', 'Telegram')}
            </span>
          )}
        </button>
      )}
      {who.phone !== undefined ? (
        <Call who={{ name: who.name, phone: who.phone }} note={note} />
      ) : (
        waiting && (
          <span
            className="tdk-icon"
            style={{ visibility: 'hidden' }}
            aria-hidden
          />
        )
      )}
      <a
        className="tdk-icon"
        href={file}
        data-tip={t(`ملف ${name}`, `${name}’s file`)}
        aria-label={t(`افتح ملف ${name}`, `Open ${name}’s file`)}
      >
        <FolderOpen size={18} aria-hidden />
        <small aria-hidden>{t('الملف', 'File')}</small>
      </a>
    </div>
  );
}
/** The first press shows the number. Copying and calling are two different presses after it. */
function Call({
  who,
  note,
}: {
  who: { name: string; phone: string | null };
  note: (say: string) => void;
}) {
  const { t, first } = useSay(),
    pretend = useContext(Pretend),
    [open, setOpen] = useState(false),
    [copied, setCopied] = useState(false),
    box = useRef<HTMLSpanElement>(null),
    name = first(who.name),
    say = who.phone
      ? t(`اعرض رقم ${name}`, `Show ${name}’s number`)
      : t(`${name}: مفيش رقم متسجل`, `${name} has no phone number`);
  const close = () => {
    setOpen(false);
    box.current?.querySelector('button')?.focus({ preventScroll: true });
  };
  useEscape(open, close);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  return (
    <span className="tdk-call" ref={box}>
      <button
        type="button"
        className="tdk-icon"
        aria-expanded={who.phone ? open : undefined}
        aria-disabled={!who.phone || undefined}
        aria-label={say}
        data-tip={open ? undefined : say}
        onClick={() =>
          who.phone
            ? (setCopied(false), setOpen(!open))
            : note(t('مفيش رقم متسجل للعميل ده.', 'No phone number on file.'))
        }
      >
        <Phone size={18} aria-hidden />
        <small aria-hidden>{t('الرقم', 'Number')}</small>
      </button>
      {open && who.phone && (
        <span className="tdk-pop" role="group" aria-label={say}>
          <bdi dir="ltr">{who.phone}</bdi>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(who.phone!)
                .catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? (
              <Check size={16} aria-hidden />
            ) : (
              <Copy size={16} aria-hidden />
            )}
            {copied ? t('اتنسخ', 'Copied') : t('انسخ', 'Copy')}
          </button>
          <a
            href={`tel:${who.phone.replace(/\s/g, '')}`}
            onClick={(e) => {
              if (!pretend) return;
              e.preventDefault();
              note(
                t(
                  'تجربة: هنا كان التليفون هيتصل. مفيش مكالمة اتعملت.',
                  'Mockup: the phone would call now. No call was made.',
                ),
              );
            }}
          >
            <ArrowUpRight size={16} aria-hidden />
            {t('اتصل', 'Call')}
          </a>
        </span>
      )}
    </span>
  );
}
/** One line at the foot of the page that says what just happened, read out and gone by itself. */
export function useNote() {
  const [say, setSay] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    if (!say) return;
    const id = setTimeout(() => setSay(null), 5200);
    return () => clearTimeout(id);
  }, [say]);
  const note = useCallback(
    (text: string) => setSay((s) => ({ text, n: (s?.n ?? 0) + 1 })),
    [],
  );
  return [
    say ? (
      <p key={say.n} className="tdk-note" role="status">
        {say.text}
      </p>
    ) : (
      <p className="tdk-sr" role="status" />
    ),
    note,
  ] as const;
}
/** Opens to the height of what is in it, and can be turned round half way. */
export function Fold({
  on,
  children,
  className,
  onGone,
}: {
  on: boolean;
  children: ReactNode;
  className?: string;
  onGone?: () => void;
}) {
  const [there, setThere] = useState(on),
    [wide, setWide] = useState(on),
    [kept, setKept] = useState(children),
    gone = useRef(onGone);
  useLayoutEffect(() => {
    gone.current = onGone;
  });
  if (on && !there) setThere(true);
  if (on && kept !== children) setKept(children);
  useEffect(() => {
    if (on) {
      let id = requestAnimationFrame(
        () => (id = requestAnimationFrame(() => setWide(true))),
      );
      return () => cancelAnimationFrame(id);
    }
    const start = requestAnimationFrame(() => setWide(false)),
      id = setTimeout(
        () => {
          setThere(false);
          gone.current?.();
        },
        still() ? 0 : 400,
      );
    return () => {
      cancelAnimationFrame(start);
      clearTimeout(id);
    };
  }, [on]);
  return there ? (
    <div
      className={`tdk-fold ${className ?? ''}`}
      data-on={(on && wide) || undefined}
      inert={!on}
    >
      <div>{on ? children : kept}</div>
    </div>
  ) : null;
}
export function Blank({
  title,
  why,
  alert,
  calm,
  children,
}: {
  /** Nothing waits: the line is there, and it ends in a tick. */
  calm?: boolean;
  title: string;
  why?: string;
  alert?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="tdk-blank" role={alert ? 'alert' : 'status'}>
      {calm && (
        <span className="tdk-calm" aria-hidden>
          <i />
          <Check size={16} strokeWidth={3} />
        </span>
      )}
      <h2>{title}</h2>
      {why && <p>{why}</p>}
      {children}
    </section>
  );
}
/** The gym was taken from this coach while the page stood open. Nothing of it stays on the screen. */
export function NotYours() {
  const { t } = useSay();
  return (
    <Blank
      alert
      title={t(
        'مبقاش ليك صلاحية في الجيم ده',
        'You no longer have access to this gym',
      )}
      why={t(
        'اختار جيم تاني من القايمة، أو كلّم صاحب الجيم.',
        'Choose another gym in the menu, or ask its owner.',
      )}
    />
  );
}
export const Again = ({
  busy,
  go,
  children,
}: {
  busy?: boolean;
  go: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    className="tdk-btn tdk-plain"
    aria-disabled={busy || undefined}
    onClick={() => busy || go()}
  >
    <RotateCw size={18} aria-hidden data-spin={busy || undefined} />
    {children}
  </button>
);
/** Online or not, as the browser sees it. */
export function useOffline(forced: boolean) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const see = () => setOff(!navigator.onLine);
    see();
    addEventListener('online', see);
    addEventListener('offline', see);
    return () => {
      removeEventListener('online', see);
      removeEventListener('offline', see);
    };
  }, []);
  return off || forced;
}
/** Rows that stay go to their new place, new ones appear, and a change half way starts from where they are at that moment. */
export function useTravel(
  list: RefObject<HTMLElement | null>,
  rows: string,
  narrow = false,
) {
  const key = `${rows}${narrow ? '|' : ''}`;
  const was = useRef<{ key: string; at: Map<string, number> } | null>(null);
  useLayoutEffect(() => {
    const old = was.current;
    if (old?.key === key) return;
    const box = list.current;
    if (!box) return;
    const items = [
        ...box.querySelectorAll<HTMLElement>(':scope > [data-item]'),
      ],
      at = new Map(items.map((el) => [el.dataset.item!, el.offsetTop]));
    was.current = { key, at };
    if (!old || still()) return;
    /* On a phone the list and the opened one are two screens: the list is simply there again. */
    if (
      old.key.endsWith('|') !== narrow &&
      matchMedia('(max-width: 1023px)').matches
    )
      return;
    /* Everything is read first and written afterwards, so the page is laid out once however many rows there are. */
    const top = box.getBoundingClientRect().top - box.offsetTop,
      seen = items.filter((el) => {
        const y = at.get(el.dataset.item!)! + top;
        return y > -200 && y < innerHeight + 200;
      }),
      moves = seen.map((el) => {
        const id = el.dataset.item!,
          under = el.getAnimations().find((a) => a.id === 'travel'),
          left = under
            ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m42
            : 0,
          from = old.at.get(id);
        return {
          el,
          under,
          by: from === undefined ? null : from + left - at.get(id)!,
        };
      });
    for (const { el, under, by } of moves) {
      under?.cancel();
      if (by === null)
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 200,
          easing: 'ease',
        });
      else if (Math.abs(by) > 1)
        el.animate(
          [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
          { duration: 340, easing: EASE, id: 'travel' },
        );
    }
  });
}
