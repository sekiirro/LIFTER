'use client';

import { useRef, type ReactNode } from 'react';

/**
 * <details> whose popup menu stays on screen: on open, if the menu would
 * cross a viewport edge, `data-align="end"` flips it to the other inline
 * edge (the summary can wrap to either side of a narrow header).
 */
export function EdgeAwareDetails({
  className,
  menuSelector,
  children,
  'data-tour': tour,
}: {
  className?: string;
  /** Selector of the menu inside the details, e.g. "[data-menu]". */
  menuSelector: string;
  children: ReactNode;
  /** Product-tour name (PC-TOUR-1). */
  'data-tour'?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className={className}
      data-tour={tour}
      onToggle={() => {
        const el = ref.current;
        if (!el?.open) return;
        el.removeAttribute('data-align');
        const menu = el.querySelector<HTMLElement>(menuSelector);
        if (!menu) return;
        const r = menu.getBoundingClientRect();
        if (r.left < 8 || r.right > window.innerWidth - 8)
          el.setAttribute('data-align', 'end');
      }}
    >
      {children}
    </details>
  );
}
