'use client';

/** Something that opens at a field, above everything else, and closes by itself. */
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { calm } from '../../po/links/logic';
import { play } from '../../po/links/motion';
import { OUT } from './motion';

export function Pop({
  at,
  open,
  onClose,
  label,
  role = 'dialog',
  id,
  wide = 0,
  children,
}: {
  /** What it opens at; it gets the focus back. */
  at: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  label: string;
  role?: 'dialog' | 'listbox';
  id?: string;
  wide?: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    const el = ref.current,
      a = at.current;
    if (!open || !el || !a) return;
    /* Longer than its place: the last visible one fades, until the end is reached. */
    const more = () =>
      el.toggleAttribute(
        'data-more',
        el.scrollHeight - el.clientHeight - el.scrollTop > 8,
      );
    const place = () => {
      const r = a.getBoundingClientRect(),
        w = Math.min(Math.max(r.width, wide), innerWidth - 16),
        rtl = getComputedStyle(a.closest('.ad') ?? a).direction === 'rtl';
      /* Every side is let go first: from the right to the left a held right side would win over the left one. */
      el.style.inset = 'auto';
      el.dir = getComputedStyle(a.closest('.ad') ?? a).direction;
      el.style.width = `${w}px`;
      const view = window.visualViewport,
        low = (view?.height ?? innerHeight) + (view?.offsetTop ?? 0),
        under = low - r.bottom - 14,
        over = r.top - 14,
        h = el.scrollHeight,
        up = under < Math.min(h, 260) && over > under;
      el.style.maxHeight = `${Math.min(430, up ? over : under)}px`;
      /* It begins where its button begins; where that would hang out of the modal, it ends where the button ends. */
      const box = a.closest('.ad')?.getBoundingClientRect(),
        first = rtl ? r.right - w : r.left,
        other = rtl ? r.left : r.right - w,
        out = box && (first < box.left + 8 || first + w > box.right - 8);
      el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, out ? other : first))}px`;
      el.style.top = up ? 'auto' : `${r.bottom + 6}px`;
      el.style.bottom = up ? `${innerHeight - r.top + 6}px` : 'auto';
      more();
      return up;
    };
    el.showPopover();
    const up = place();
    if (!calm())
      play(
        el,
        [
          {
            opacity: 0,
            clipPath: `inset(${up ? '40% 0 0' : '0 0 40%'} round 16px)`,
            transform: `translateY(${up ? 6 : -6}px)`,
          },
          { opacity: 1, clipPath: 'inset(0 round 16px)', transform: 'none' },
        ],
        { duration: 180, easing: OUT },
      );
    (
      el.querySelector<HTMLElement>('[data-start], [aria-selected="true"]') ??
      el.querySelector<HTMLElement>('button, input')
    )?.focus({ preventScroll: true });
    el.querySelector('[aria-selected="true"]')?.scrollIntoView({
      block: 'center',
    });
    const gone = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'closed') return;
      if (
        el.contains(document.activeElement) ||
        document.activeElement === document.body
      )
        a.focus({ preventScroll: true });
      close.current();
    };
    el.addEventListener('beforetoggle', gone);
    window.addEventListener('resize', place);
    el.addEventListener('scroll', more);
    return () => {
      el.removeEventListener('beforetoggle', gone);
      window.removeEventListener('resize', place);
      el.removeEventListener('scroll', more);
      const mine = el.contains(document.activeElement);
      if (el.matches(':popover-open')) el.hidePopover();
      if (mine) a.focus({ preventScroll: true });
    };
  }, [open, at, wide]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      id={id}
      popover="auto"
      role={role}
      aria-label={label}
      className="ad-pop"
    >
      {children}
    </div>
  );
}

/** Arrows, Home, End and the first letters, over whatever options are inside. */
export function walk(e: KeyboardEvent<HTMLElement>, across = 1) {
  const all = [
    ...e.currentTarget.querySelectorAll<HTMLElement>(
      '[role="option"], [data-cell]:not(:disabled)',
    ),
  ];
  const i = all.indexOf(document.activeElement as HTMLElement);
  const rtl = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1;
  const to =
    e.key === 'ArrowDown'
      ? i + across
      : e.key === 'ArrowUp'
        ? i - across
        : across > 1 && e.key === 'ArrowRight'
          ? i + rtl
          : across > 1 && e.key === 'ArrowLeft'
            ? i - rtl
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? all.length - 1
                : null;
  if (to === null) {
    if (
      e.key.length === 1 &&
      /\S/.test(e.key) &&
      !(e.target instanceof HTMLInputElement)
    ) {
      const k = e.key.toLowerCase();
      const next = [...all.slice(i + 1), ...all].find((x) =>
        x.textContent?.trim().toLowerCase().startsWith(k),
      );
      next?.focus();
    }
    return;
  }
  e.preventDefault();
  all[
    Math.max(0, Math.min(all.length - 1, i < 0 && across > 1 ? 0 : to))
  ]?.focus();
}

export type Option = {
  id: string;
  text: ReactNode;
  /** What it is found by. */
  find: string;
  end?: ReactNode;
  sub?: ReactNode;
};
/** One of several, in a field. With many, the first letters are typed. */
export function Choose({
  id,
  label,
  value,
  shown,
  options,
  onPick,
  empty,
  search,
  wide,
  describedBy,
  invalid,
  className = 'ad-in',
}: {
  id?: string;
  label: string;
  value: string | null;
  /** What the closed field says. */
  shown: ReactNode;
  options: Option[];
  onPick: (id: string) => void;
  empty?: boolean;
  /** Words for looking, where there are many. */
  search?: { place: string; none: string };
  wide?: number;
  describedBy?: string;
  invalid?: boolean;
  className?: string;
}) {
  const own = useId();
  const at = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const q = term.trim().toLowerCase();
  const list = q
    ? options.filter((o) => o.find.toLowerCase().includes(q))
    : options;
  return (
    <>
      <button
        ref={at}
        id={id}
        type="button"
        className={`${className} ad-choose`}
        data-empty={empty || undefined}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${own}-list`}
        aria-label={id ? undefined : label}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onClick={() => {
          setTerm('');
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setTerm('');
          setOpen(true);
        }}
      >
        <span>{shown}</span>
        <ChevronDown size={18} aria-hidden />
      </button>
      <Pop
        at={at}
        open={open}
        onClose={() => setOpen(false)}
        label={label}
        wide={wide}
      >
        <div className="ad-options" onKeyDown={walk}>
          {search ? (
            <label className="ad-find">
              <Search size={18} aria-hidden />
              <input
                data-start
                value={term}
                aria-label={search.place}
                placeholder={search.place}
                autoComplete="off"
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (list[0]) {
                    onPick(list[0].id);
                    setOpen(false);
                  }
                }}
              />
            </label>
          ) : null}
          <div role="listbox" id={`${own}-list`} aria-label={label}>
            {list.map((o) => (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={o.id === value}
                onClick={() => {
                  onPick(o.id);
                  setOpen(false);
                }}
              >
                <span>
                  {o.text}
                  {o.sub ? <small>{o.sub}</small> : null}
                </span>
                {o.end}
                <Check size={18} strokeWidth={2.6} aria-hidden />
              </button>
            ))}
            {list.length ? null : <p>{search?.none}</p>}
          </div>
        </div>
      </Pop>
    </>
  );
}
