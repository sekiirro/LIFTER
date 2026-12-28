'use client';

import { pageKeyAllowed } from '../deck/pageKeys';

/** The small parts the Team page is made of. */
import {
  Check,
  Dumbbell,
  Handshake,
  KeyRound,
  Mail,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { put } from './copy';
import {
  LINK_MINUTES,
  standing,
  type Person,
  type Role,
} from '../../../lib/platform-owner/people';
import { useTeam, type Space } from './store';

export const ROLE_ICON = {
  owner: KeyRound,
  coach: Dumbbell,
  sales: Handshake,
} as const;
export function RoleIcon({ role, size = 16 }: { role: Role; size?: number }) {
  const I = ROLE_ICON[role];
  return <I size={size} strokeWidth={2} aria-hidden />;
}
export function WsTile({ ws, small }: { ws: Space; small?: boolean }) {
  const words = ws.name.split(/\s+/);
  return (
    <span
      className="ptr-tm-ws"
      data-scope-theme="light"
      data-finish={ws.finish}
      data-s={small || undefined}
      aria-hidden
    >
      {(words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')}
    </span>
  );
}

/* ---------------------------------------------------------- segments */
export function Segments<T extends string>({
  label,
  value,
  items,
  onChange,
  plain,
}: {
  label: string;
  value: T;
  items: { id: T; label: string; n?: number }[];
  onChange: (v: T) => void;
  plain?: boolean;
}) {
  const { rtl } = useTeam();
  const row = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState<string | null>(null);
  const key = items.map((i) => `${i.label}${i.n ?? ''}`).join('|');
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const read = () => {
      const on = el.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!on) return;
      const l = on.offsetLeft - el.offsetLeft,
        r = el.offsetWidth - l - on.offsetWidth;
      setCut(`inset(0 ${r}px 0 ${l}px round 9px)`);
    };
    read();
    const on = el.querySelector<HTMLElement>('[aria-checked="true"]'),
      box = el.closest<HTMLElement>('.ptr-tm-seg');
    if (on && box && box.scrollWidth > box.clientWidth) {
      const a = on.getBoundingClientRect(),
        b = box.getBoundingClientRect();
      if (a.left < b.left + 24 || a.right > b.right - 24)
        box.scrollBy({
          left: a.left + a.width / 2 - b.left - b.width / 2,
          behavior: 'smooth',
        });
    }
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [value, key]);
  const move = (by: number) => {
    const i = items.findIndex((x) => x.id === value);
    const next = items[(i + by + items.length) % items.length]!;
    onChange(next.id);
    requestAnimationFrame(() =>
      row.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(),
    );
  };
  return (
    <div className="ptr-tm-seg" data-plain={plain || undefined}>
      <div className="ptr-tm-seg-track">
        <div
          ref={row}
          role="radiogroup"
          aria-label={label}
          onKeyDown={(e) => {
            const by = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[
              e.key
            ];
            if (by) {
              e.preventDefault();
              move(by);
            }
          }}
        >
          {items.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={x.id === value}
              tabIndex={x.id === value ? 0 : -1}
              onClick={() => onChange(x.id)}
            >
              {x.label}
              {x.n === undefined ? null : <i>{x.n}</i>}
            </button>
          ))}
        </div>
        <div
          className="ptr-tm-seg-on"
          aria-hidden
          style={{ clipPath: cut ?? 'inset(0 100% 0 0)' }}
        >
          {items.map((x) => (
            <span key={x.id} data-item>
              {x.label}
              {x.n === undefined ? null : <i>{x.n}</i>}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Find({
  value,
  onChange,
  hint,
}: {
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const { t } = useTeam();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (
        (e.key !== '/' && e.code !== 'Slash') ||
        e.shiftKey ||
        !pageKeyAllowed(e)
      )
        return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  return (
    <label className="ptr-tm-find">
      <Search size={17} aria-hidden />
      <input
        ref={box}
        type="search"
        aria-label={t.find}
        placeholder={hint ?? t.findHint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onChange('');
            box.current?.blur();
          }
        }}
      />
      {value ? (
        <button
          type="button"
          className="ptr-tm-ico"
          style={{ inlineSize: 28, blockSize: 28 }}
          aria-label={t.clear}
          onClick={() => {
            onChange('');
            box.current?.focus();
          }}
        >
          <X size={15} aria-hidden />
        </button>
      ) : (
        <kbd aria-hidden>/</kbd>
      )}
    </label>
  );
}
export const fits = (
  p: Person,
  q: string,
  roles: Record<Role, string>,
  wsName: (id: string) => string,
) => {
  const s = q.trim().toLocaleLowerCase();
  return (
    !s ||
    [p.name, p.email, roles[p.role], ...p.places.map((x) => wsName(x.ws))].some(
      (x) => x.toLocaleLowerCase().includes(s),
    )
  );
};

/* ----------------------------------------------------------- popover */
/** Anchored to what was pressed, and it grows out of exactly there. */
export function Pop({
  anchor,
  onClose,
  children,
  label,
  side = 'below',
  from = 'middle',
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  label: string;
  side?: 'below' | 'above';
  /** Which edge of the anchor it lines up with. */ from?: 'middle' | 'start';
}) {
  const box = useRef<HTMLDivElement>(null);
  const { locale, rtl } = useTeam();
  const place = useCallback(() => {
    const el = box.current;
    if (!el || !anchor) return;
    const vw = document.documentElement.clientWidth,
      vh = window.innerHeight;
    /* The room there really is, without the scrollbar. */
    el.style.setProperty('--room', `${vw - 24}px`);
    const a = anchor.getBoundingClientRect(),
      w = el.offsetWidth,
      h = el.offsetHeight;
    const x = Math.max(
      12,
      Math.min(
        vw - w - 12,
        from === 'middle'
          ? a.left + a.width / 2 - w / 2
          : rtl
            ? a.right - w
            : a.left,
      ),
    );
    const under = a.bottom + 8 + h < vh - 12,
      up = side === 'above' ? a.top - h - 8 > 12 : !under && a.top - h - 8 > 12;
    const y = up
      ? a.top - h - 8
      : Math.min(a.bottom + 8, Math.max(12, vh - h - 12));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.transformOrigin = `${a.left + a.width / 2 - x}px ${up ? h + 4 : -4}px`;
  }, [anchor, side, from, rtl]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !anchor) return;
    if (!el.matches(':popover-open')) el.showPopover();
    place();
    const o = new ResizeObserver(place);
    o.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    (
      el.querySelector<HTMLElement>('[data-first]') ??
      el.querySelector<HTMLElement>('button, input, a')
    )?.focus({ preventScroll: true });
    return () => {
      o.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, place]);
  const shut = useRef(false);
  const close = useCallback(() => {
    if (shut.current) return;
    shut.current = true;
    const el = box.current,
      back = el?.contains(document.activeElement);
    if (el?.matches(':popover-open')) el.hidePopover();
    if (back) anchor?.focus({ preventScroll: true });
    setTimeout(onClose, 170);
  }, [anchor, onClose]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (
        !box.current?.contains(e.target as Node) &&
        !anchor?.contains(e.target as Node)
      )
        close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
      /* It lies over the page, so the page behind it is not reachable until it closes. */
      if (e.key !== 'Tab' || !box.current) return;
      const all = [
        ...box.current.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], [tabindex]',
        ),
      ].filter(
        (x) =>
          x.tabIndex >= 0 &&
          !x.hasAttribute('disabled') &&
          x.offsetParent !== null,
      );
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (!all.length) return e.preventDefault();
      if (i < 0 || (e.shiftKey ? i === 0 : i === all.length - 1)) {
        e.preventDefault();
        all[e.shiftKey ? all.length - 1 : 0]!.focus();
      }
    };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [anchor, close]);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label={label}
      lang={locale}
      className="ptr-tm-pop"
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------- invitations */
export const minutesLeft = (p: Person, now: number) =>
  p.invite
    ? Math.max(0, Math.ceil(LINK_MINUTES - (now - p.invite.sentAt) / 60_000))
    : 0;

/** One button through its whole life: ask, on the way, gone, and when it may be asked again. */
export function SendAgain({
  ids,
  main,
  label,
  onSent,
}: {
  ids: string[];
  main?: boolean;
  label?: string;
  onSent?: () => void;
}) {
  const { t, send, waitFor } = useTeam();
  const [phase, setPhase] = useState<'rest' | 'going' | 'done' | 'pause'>(
    'rest',
  );
  const [left, setLeft] = useState(0);
  const one = ids[0]!;
  useEffect(() => {
    if (phase !== 'pause') return;
    const tick = () => {
      const n = waitFor(one);
      setLeft(n);
      if (!n) setPhase('rest');
    };
    tick();
    const x = setInterval(tick, 1000);
    return () => clearInterval(x);
  }, [phase, one, waitFor]);
  const go = async () => {
    if (phase !== 'rest') return;
    if (ids.length === 1 && waitFor(one)) return setPhase('pause');
    setPhase('going');
    if (await send(ids)) {
      setPhase('done');
      onSent?.();
      setTimeout(() => setPhase('pause'), 1900);
    } else setPhase('rest');
  };
  const shown =
    label ?? (ids.length === 1 ? t.send : put(t.sendAll, { n: ids.length }));
  return (
    <button
      type="button"
      className="ptr-tm-btn ptr-tm-send"
      data-main={main || undefined}
      data-phase={phase}
      aria-disabled={phase !== 'rest' || undefined}
      onClick={() => void go()}
    >
      <span className="ptr-tm-send-ico" aria-hidden>
        <Mail size={17} />
        <Check size={17} strokeWidth={2.6} />
      </span>
      <span className="ptr-tm-swap">
        <span data-off={phase === 'rest' ? undefined : 'up'}>{shown}</span>
        <span
          data-off={
            phase === 'going' ? undefined : phase === 'rest' ? 'down' : 'up'
          }
        >
          {t.sending}
        </span>
        <span
          data-off={
            phase === 'done' ? undefined : phase === 'pause' ? 'up' : 'down'
          }
        >
          {t.sent}
        </span>
        <span
          className="ptr-tm-num"
          data-off={phase === 'pause' ? undefined : 'down'}
        >
          {put(t.soon, { n: left })}
        </span>
      </span>
    </button>
  );
}

/* -------------------------------------------------------------- note */
export function NoteBar() {
  const { note, hush, t, locale } = useTeam();
  const still = useReducedMotion();
  return (
    <div className="ptr-tm-note" role="status" lang={locale}>
      <AnimatePresence mode="popLayout">
        {note ? (
          <motion.div
            key={note.id}
            data-bad={note.bad || undefined}
            initial={{
              opacity: 0,
              transform: still ? 'none' : 'translateY(18px) scale(0.96)',
            }}
            animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
            exit={{
              opacity: 0,
              transform: still ? 'none' : 'translateY(12px) scale(0.97)',
              transition: { duration: 0.16 },
            }}
            transition={{
              type: 'spring',
              duration: 0.42,
              bounce: 0.12,
              /* Good news waits until the page has settled, so it never lies over what is still moving. */ delay:
                note.bad ? 0 : 0.24,
            }}
          >
            {note.bad ? (
              <TriangleAlert size={17} aria-hidden />
            ) : (
              <Check size={17} strokeWidth={2.6} aria-hidden />
            )}
            <span>{note.text}</span>
            <button type="button" aria-label={t.dismiss} onClick={hush}>
              <X size={15} aria-hidden />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* -------------------------------------------------------- page states */
export function Reading({ children }: { children: ReactNode }) {
  const { status, t, retry } = useTeam();
  if (status === 'ready') return children;
  if (status === 'loading') return null;
  return (
    <div
      className="ptr-tm-state"
      role={status === 'failed' ? 'alert' : undefined}
    >
      <h2>{status === 'failed' ? t.loadFailed : t.denied}</h2>
      {status === 'failed' ? (
        <button type="button" className="ptr-tm-btn" data-big onClick={retry}>
          {t.retry}
        </button>
      ) : null}
    </div>
  );
}
export function useWaiting() {
  const { people, now } = useTeam();
  const waiting = people.filter((p) => p.invite);
  return {
    waiting,
    ended: waiting.filter((p) => standing(p, now) === 'ended'),
  };
}
