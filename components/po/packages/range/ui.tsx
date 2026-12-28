'use client';

/** The small parts: fields, choices, faces and one dialog. */
import NumberFlow from '@number-flow/react';
import { X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { major, type Locale } from './model';
import { dates, words } from './words';
import { water } from './water';

export const Tongue = createContext<Locale>('en');
export function useSay() {
  const l = useContext(Tongue);
  return { l, t: words(l), d: dates(l) };
}

export function Money({
  minor,
  currency,
}: {
  minor: number;
  currency: string;
}) {
  return (
    <bdi dir="ltr" className="pk-money">
      {major(minor)}
      <small>{`\u00a0${currency}`}</small>
    </bdi>
  );
}

const WHOLE = { minimumFractionDigits: 0, maximumFractionDigits: 2 };
const CENTS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
/** The figure of a price. Its digits turn when it changes; the currency stays small beside it. */
export function Price({
  minor,
  currency,
}: {
  minor: number;
  currency: string;
}) {
  return (
    <bdi dir="ltr" className="pk-num">
      <NumberFlow
        value={minor / 100}
        locales="en-US"
        format={minor % 100 ? CENTS : WHOLE}
        transformTiming={{
          duration: 420,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        spinTiming={{ duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
        opacityTiming={{ duration: 180, easing: 'ease-out' }}
        willChange
      />
      <small>{currency}</small>
    </bdi>
  );
}
/** The light of a pane. It takes the colour of the level it lies in and shares its flow with every other one in the same `data-water`. */
export function Light() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    return water().add(el, el.closest<HTMLElement>('[data-water]') ?? el);
  }, []);
  return <canvas ref={ref} className="pk-light" aria-hidden />;
}
export function initials(name: string) {
  const w = name.trim().split(/\s+/);
  return /^[A-Za-z]/.test(name)
    ? w
        .slice(0, 2)
        .map((x) => x[0])
        .join('')
    : [...w[0]!][0];
}

export function Face({ name }: { name: string }) {
  const w = name.trim().split(/\s+/);
  const latin = /^[A-Za-z]/.test(name);
  return (
    <span className="pk-face" aria-hidden>
      {latin
        ? w
            .slice(0, 2)
            .map((x) => x[0])
            .join('')
        : [...w[0]!][0]}
    </span>
  );
}

const mac = () => /Mac|iPhone|iPad/i.test(navigator.platform);
/** The key of a control, shown where there is a keyboard. */
export function Keys({ k }: { k: string }) {
  const apple = useSyncExternalStore(
    () => () => {},
    mac,
    () => false,
  );
  return (
    <span className="pk-keys" aria-hidden dir="ltr">
      {k.split(' ').map((x) => (
        <kbd key={x}>
          {x === 'mod' ? (apple ? '⌘' : 'Ctrl') : x === 'Enter' ? '↵' : x}
        </kbd>
      ))}
    </span>
  );
}

export function Btn({
  main,
  quiet,
  busy,
  children,
  ...rest
}: {
  main?: boolean;
  quiet?: boolean;
  busy?: boolean;
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className="pk-btn"
      data-main={main || undefined}
      data-quiet={quiet || undefined}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      {...rest}
      onClick={busy ? (e) => e.preventDefault() : rest.onClick}
    >
      {busy ? <i className="pk-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

/** One thumb for a row of choices. It travels from the old choice to the new one; when only the row changes size it is simply there. */
export function Thumb({ of, value }: { of: string; value: unknown }) {
  const thumb = useRef<HTMLElement>(null);
  const place = useCallback(() => {
    const i = thumb.current!;
    const el = i.parentElement!.querySelector<HTMLElement>(of);
    i.style.opacity = el ? '1' : '0';
    if (!el) return;
    i.style.translate = `${el.offsetLeft}px ${el.offsetTop}px`;
    i.style.width = `${el.offsetWidth}px`;
    i.style.height = `${el.offsetHeight}px`;
  }, [of]);
  /* The first time, the observer below places it once the page is laid out: asking sooner would lay it out twice. */
  const there = useRef(false);
  useLayoutEffect(() => {
    if (there.current) place();
    there.current = true;
  }, [place, value]);
  useLayoutEffect(() => {
    const i = thumb.current!;
    let id = 0;
    const o = new ResizeObserver(() => {
      i.style.transition = 'none';
      place();
      cancelAnimationFrame(id);
      id = requestAnimationFrame(
        () => (id = requestAnimationFrame(() => (i.style.transition = ''))),
      );
    });
    o.observe(i.parentElement!);
    return () => {
      o.disconnect();
      cancelAnimationFrame(id);
    };
  }, [place]);
  return <i ref={thumb} className="pk-thumb" aria-hidden />;
}

export function Seg<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { key: T; text: string; note?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[
      e.key
    ];
    if (!by) return;
    e.preventDefault();
    const flip =
      /Left|Right/.test(e.key) &&
      getComputedStyle(e.currentTarget).direction === 'rtl';
    const n = options.length;
    const i =
      (options.findIndex((o) => o.key === value) + (flip ? -by : by) + n) % n;
    onChange(options[i]!.key);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="pk-seg"
      onKeyDown={move}
    >
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={o.key === value}
          tabIndex={o.key === value ? 0 : -1}
          onClick={() => onChange(o.key)}
        >
          {o.text}
          {o.note ? <small>{o.note}</small> : null}
        </button>
      ))}
      <Thumb of="[aria-checked=true]" value={value} />
    </div>
  );
}

export function Switch({
  on,
  label,
  onChange,
  busy,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-busy={busy || undefined}
      className="pk-switch"
      onClick={() => !busy && onChange(!on)}
    >
      <span>{label}</span>
      <i aria-hidden>
        <b />
      </i>
    </button>
  );
}

/** A label, a field, and one line under it: why it was refused, or what it was before. */
export function Field({
  name,
  label,
  wrong,
  was,
  onReset,
  area,
  after,
  say,
  lang,
  ...rest
}: {
  name: string;
  label: string;
  wrong?: string | false;
  was?: string | null;
  onReset?: () => void;
  area?: boolean;
  after?: ReactNode;
  /** What the value means, when the field cannot say it plainly. */
  say?: string | null;
  lang?: Locale;
} & Omit<ComponentProps<'input'>, 'onChange'> & {
    onChange: (v: string) => void;
  }) {
  const id = useId();
  const { t } = useSay();
  const { onChange, ...field } = rest;
  const shared = {
    id,
    'data-field': name,
    'aria-invalid': wrong ? (true as const) : undefined,
    'aria-describedby': wrong || was ? `${id}-s` : undefined,
    lang,
    dir: lang === 'ar' ? 'rtl' : lang === 'en' ? 'ltr' : undefined,
  };
  return (
    <div className="pk-field" data-wrong={!!wrong || undefined}>
      <label htmlFor={id}>{label}</label>
      <span
        className="pk-well"
        dir={typeof after === 'object' && after ? 'ltr' : undefined}
      >
        {area ? (
          <textarea
            {...shared}
            rows={4}
            value={field.value as string}
            placeholder={field.placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            {...shared}
            {...field}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
        {after}
      </span>
      {wrong ? (
        <p id={`${id}-s`} className="pk-err">
          {wrong}
        </p>
      ) : was ? (
        <p id={`${id}-s`} className="pk-was">
          <span>{t.was(was)}</span>
          {onReset ? (
            <button
              type="button"
              onClick={onReset}
              aria-label={`${t.reset}: ${label}`}
            >
              {t.reset}
            </button>
          ) : null}
        </p>
      ) : say ? (
        <p className="pk-was">{say}</p>
      ) : null}
    </div>
  );
}

/** One dialog: in the middle on a desk, from the bottom on a phone. The browser keeps focus and Escape. */
export function Sheet({
  open,
  title,
  onClose,
  wide,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const id = useId();
  const { t } = useSay();
  /* What it holds stays until it has left the screen. */
  const [held, setHeld] = useState(children);
  if (open && held !== children) setHeld(children);
  useEffect(() => {
    const el = ref.current!;
    if (open && !el.open) {
      from.current = document.activeElement as HTMLElement | null;
      el.showModal();
      const r = from.current?.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (r?.width) {
        el.style.setProperty(
          '--ox',
          `${Math.round(r.x + r.width / 2 - b.x)}px`,
        );
        el.style.setProperty(
          '--oy',
          `${Math.round(r.y + r.height / 2 - b.y)}px`,
        );
      }
      (el.querySelector<HTMLElement>('[data-first]') ?? el).focus({
        preventScroll: true,
      });
    } else if (!open && el.open) {
      el.close();
      if (from.current?.isConnected)
        from.current.focus({ preventScroll: true });
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="pk-dialog"
      data-wide={wide || undefined}
      aria-labelledby={id}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          onClose();
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="pk-icon"
          aria-label={t.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      {open ? children : held}
    </dialog>
  );
}

const NARROW = '(max-width: 767px)';
const narrow = (tell: () => void) => {
  const m = window.matchMedia(NARROW);
  m.addEventListener('change', tell);
  return () => m.removeEventListener('change', tell);
};
export const usePhone = () =>
  useSyncExternalStore(
    narrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
/** What a form ends with, at the bottom of a phone. On a desk it stands beside the work instead. */
export const Foot = ({ children }: { children: ReactNode }) =>
  usePhone() ? <Above className="pk-foot">{children}</Above> : null;
/** Stands above the shell's own bars, which sit above every page. */
export function Above({
  on = true,
  className,
  children,
  ...rest
}: { on?: boolean } & ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (on && !el.matches(':popover-open')) el.showPopover();
    if (!on && el.matches(':popover-open')) el.hidePopover();
  }, [on, children]);
  return (
    <div ref={ref} popover="manual" className={className} {...rest}>
      {children}
    </div>
  );
}

/** What a client gets, one thing on a line. */
export function Gets({ text, l }: { text: string; l: Locale }) {
  return (
    <ul className="pk-gets" lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'}>
      {text
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x, i) => (
          <li key={i}>{x}</li>
        ))}
    </ul>
  );
}
