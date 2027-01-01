'use client';
import {
  ArrowLeft,
  ArrowRight,
  CalendarX2,
  CircleAlert,
  ClipboardCheck,
  PenLine,
  ReceiptText,
  RotateCw,
  ShieldX,
  TimerOff,
  TrendingUp,
  Undo2,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Gym, Reason } from './model';
import { initialsOf } from '../../../shell/wo/types';
import { useLang } from './parts';

export const REASON_ICON: Record<Reason, LucideIcon> = {
  plans: ClipboardCheck,
  cover: UsersRound,
  results: TrendingUp,
  back: Undo2,
  hand: PenLine,
  missed: TimerOff,
  refused: ShieldX,
  delay: CircleAlert,
  planLate: CalendarX2,
  refund: ReceiptText,
};

/** A gym by its first letter, in one neutral mark: its colour belongs to the frame. */
export const Mark = ({ g }: { g: Pick<Gym, 'name' | 'left'> }) => (
  <i className="fin-mark" data-left={g.left || undefined} aria-hidden>
    {initialsOf(g.name)}
  </i>
);

/** An action that says itself at rest; under the hand the arrow moves the way it leads
 *  (after Sliding Arrow Label, 21st.dev/@henriquegpb). */
export const Go = ({
  children,
  back,
}: {
  children: ReactNode;
  back?: boolean;
}) => {
  const { l } = useLang();
  const Arrow = (l === 'ar') !== !!back ? ArrowLeft : ArrowRight;
  return (
    <span className="fin-go" data-back={back || undefined}>
      {back ? <Arrow aria-hidden /> : null}
      <span>{children}</span>
      {back ? null : <Arrow aria-hidden />}
    </span>
  );
};

/** Lays the surface on what is chosen. */
function lay(el: HTMLElement) {
  const on = el.querySelector<HTMLElement>('[data-on]');
  el.toggleAttribute('data-none', !on);
  if (!on) return;
  const rtl = getComputedStyle(el).direction === 'rtl';
  const gx = rtl
    ? -(el.clientWidth - on.offsetLeft - on.offsetWidth)
    : on.offsetLeft;
  el.style.setProperty('--gx', `${gx}px`);
  el.style.setProperty('--gy', `${on.offsetTop}px`);
  el.style.setProperty('--gw', `${on.offsetWidth}px`);
  el.style.setProperty('--gh', `${on.offsetHeight}px`);
}

/** One surface that travels to whatever is chosen (after Fluid Hover Highlight, 21st.dev/@educalvolpz, and Sliding
 *  Tabs, 21st.dev/@ruixen.ui). It is measured, so names may be of any length; a change of size never travels. */
export function useGlide<T extends HTMLElement>(
  chosen: string | null,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    lay(el);
    if (el.hasAttribute('data-glides')) return;
    void el.offsetWidth;
    el.setAttribute('data-glides', '');
  }, [chosen]);
  useLayoutEffect(() => {
    const el = ref.current!;
    let size = `${el.offsetWidth} ${el.offsetHeight}`;
    const watch = new ResizeObserver(() => {
      const now = `${el.offsetWidth} ${el.offsetHeight}`;
      if (now === size) return;
      size = now;
      el.removeAttribute('data-glides');
      lay(el);
      void el.offsetWidth;
      el.setAttribute('data-glides', '');
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return ref;
}

/** Says in which direction a list goes on, only while it does. */
export function useMoreBelow(key: string) {
  const list = useRef<HTMLOListElement>(null);
  const [edge, setEdge] = useState({ up: false, down: false });
  const look = () => {
    const el = list.current;
    if (!el) return;
    const up = el.scrollTop > 2,
      down = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    setEdge((e) => (e.up === up && e.down === down ? e : { up, down }));
  };
  const looked = useRef(look);
  useLayoutEffect(() => {
    looked.current = look;
  });
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    el.scrollTop = 0;
    looked.current();
    const o = new ResizeObserver(() => looked.current());
    o.observe(el);
    return () => o.disconnect();
  }, [key]);
  return { list, edge, look };
}

/** Could not be read: never the same as nothing there. Only this part asks again. */
export function Failed({
  what,
  retry,
}: {
  what: string;
  retry: () => Promise<void> | void;
}) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  return (
    <div className="fin-none" role="status">
      <strong>{what}</strong>
      <button
        type="button"
        className="fin-soft"
        aria-disabled={busy || undefined}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          await retry();
          setBusy(false);
        }}
      >
        <RotateCw aria-hidden data-busy={busy || undefined} />
        {busy ? t('بنجرّب تاني', 'Trying again') : t('جرّب تاني', 'Try again')}
      </button>
    </div>
  );
}
