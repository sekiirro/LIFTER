'use client';

/** Opens where it stands: the height follows what is inside, from wherever it is, and lets go once it has arrived. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export function Unfold({
  open,
  watch,
  className = '',
  children,
}: {
  open: boolean;
  /** Something inside was exchanged: travel to its new height. */ watch?: string;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null),
    inner = useRef<HTMLDivElement>(null),
    last = useRef(0),
    first = useRef(true);
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  useEffect(() => {
    const el = box.current!;
    const o = new ResizeObserver(() => {
      if (el.style.height === 'auto') last.current = el.offsetHeight;
    });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = box.current!;
    if (first.current) {
      first.current = false;
      el.style.height = open ? 'auto' : '0px';
      return;
    }
    const from =
        el.style.height === 'auto'
          ? last.current
          : el.getBoundingClientRect().height,
      to = open ? inner.current!.offsetHeight : 0;
    const done = () => {
      clearTimeout(late);
      el.removeEventListener('transitionend', end);
      if (open) {
        el.style.height = 'auto';
        last.current = el.offsetHeight;
      } else setKept(false);
    };
    const end = (e: TransitionEvent) => {
      if (e.target === el && e.propertyName === 'height') done();
    };
    const late = window.setTimeout(done, 520);
    /* From `auto` nothing travels, so this only pins where it is. Switching transitions off here would hide what is inside at once. */
    el.style.height = `${from}px`;
    void el.offsetHeight;
    el.style.height = `${to}px`;
    el.addEventListener('transitionend', end);
    /* What opened below the edge is brought up, as long as the line it belongs to stays in sight. */
    if (open && el.closest('.ptr-pf')) {
      const b = el.getBoundingClientRect(),
        up = Math.min(
          b.top + to + 20 - window.innerHeight,
          (el.parentElement?.getBoundingClientRect().top ?? 0) - 88,
        );
      if (up > 4)
        window.scrollBy({
          top: up,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        });
    }
    return () => {
      clearTimeout(late);
      el.removeEventListener('transitionend', end);
    };
  }, [open, watch]);
  return (
    <div
      ref={box}
      className={`ptr-uf ${className}`}
      data-open={open || undefined}
      inert={open ? undefined : true}
    >
      <div ref={inner}>{open || kept ? children : null}</div>
    </div>
  );
}
