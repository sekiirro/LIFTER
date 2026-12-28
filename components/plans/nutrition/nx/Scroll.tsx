'use client';

/*
 * Scrolling without a bar standing in the design. What goes on past an edge fades there, and a thin mark shows the
 * place while the hand is on it: scrolling, or the pointer inside. It can be pulled, and the keyboard scrolls the box
 * itself. The box is the browser's own, so touch, wheel and "find in page" work as everywhere.
 */
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from 'react';
import { cx } from './ui';

export function Scroll({
  children,
  className,
  innerRef,
  fade = true,
  label,
  inert,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  innerRef?: Ref<HTMLDivElement>;
  fade?: boolean;
  /** Said when the keyboard lands on the box. */
  label?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) {
  const box = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  /* Put away and brought back, it is where it was left. */
  const left = useRef(0);
  useLayoutEffect(() => {
    if (box.current && left.current) box.current.scrollTop = left.current;
  }, []);
  useImperativeHandle(innerRef, () => box.current!, []);
  useEffect(() => {
    const node = box.current;
    const thumb = mark.current;
    if (!node || !thumb) return;
    let frame = 0;
    let off = 0;
    const draw = () => {
      frame = 0;
      const { scrollTop, scrollHeight, clientHeight } = node;
      const more = scrollHeight - clientHeight;
      const some = more > 4;
      node.toggleAttribute('data-more-up', some && scrollTop > 4);
      node.toggleAttribute('data-more-down', some && scrollTop < more - 4);
      thumb.toggleAttribute('data-some', some);
      if (!some) return;
      const track = clientHeight - 12;
      const size = Math.max(36, (clientHeight / scrollHeight) * track);
      thumb.style.blockSize = `${size}px`;
      thumb.style.transform = `translateY(${6 + (scrollTop / more) * (track - size)}px)`;
    };
    const ask = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const scrolled = () => {
      left.current = node.scrollTop;
      ask();
      thumb.setAttribute('data-live', '');
      window.clearTimeout(off);
      off = window.setTimeout(() => thumb.removeAttribute('data-live'), 900);
    };
    const down = (event: PointerEvent) => {
      if (event.button) return;
      event.preventDefault();
      event.stopPropagation();
      const from = event.clientY;
      const start = node.scrollTop;
      const per =
        (node.scrollHeight - node.clientHeight) /
        Math.max(1, node.clientHeight - 12 - thumb.offsetHeight);
      thumb.setPointerCapture(event.pointerId);
      thumb.setAttribute('data-held', '');
      const move = (at: PointerEvent) => {
        node.scrollTop = start + (at.clientY - from) * per;
      };
      const end = () => {
        thumb.removeAttribute('data-held');
        thumb.removeEventListener('pointermove', move);
        thumb.removeEventListener('pointerup', end);
        thumb.removeEventListener('pointercancel', end);
      };
      thumb.addEventListener('pointermove', move);
      thumb.addEventListener('pointerup', end);
      thumb.addEventListener('pointercancel', end);
    };
    draw();
    const watch = new ResizeObserver(ask);
    watch.observe(node);
    for (const child of node.children) watch.observe(child);
    const grown = new MutationObserver(() => {
      for (const child of node.children) watch.observe(child);
      ask();
    });
    grown.observe(node, { childList: true });
    node.addEventListener('scroll', scrolled, { passive: true });
    thumb.addEventListener('pointerdown', down);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(off);
      watch.disconnect();
      grown.disconnect();
      node.removeEventListener('scroll', scrolled);
      thumb.removeEventListener('pointerdown', down);
    };
  }, []);
  /* Put away, all of it is: the box itself has a place on the page, and would take every press meant for what lies there. */
  return (
    <div
      className="nx-scrollbox"
      data-fade={fade || undefined}
      inert={inert || undefined}
    >
      <div
        {...rest}
        ref={box}
        className={cx('nx-scrollbox-in', className)}
        {...(label ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
      >
        {children}
      </div>
      <span ref={mark} className="nx-scrollmark" aria-hidden />
    </div>
  );
}
