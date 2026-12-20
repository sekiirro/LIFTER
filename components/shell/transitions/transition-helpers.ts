'use client';

import type { MouseEvent as ReactMouseEvent } from 'react';

type ViewTransitionLike = {
  ready?: Promise<void>;
  finished?: Promise<void>;
};

type DocumentWithVT = Document & {
  startViewTransition?: (
    callbackOrOptions:
      | (() => void | Promise<void>)
      | { update: () => void | Promise<void>; types?: string[] },
  ) => ViewTransitionLike;
};

let lastPointerOrigin: { x: number; y: number } | null = null;

export function recordTransitionOrigin(x: number, y: number) {
  lastPointerOrigin = { x, y };
}

export function originFromEventOrElement(
  event?: ReactMouseEvent<HTMLElement> | MouseEvent | null,
  el?: HTMLElement | null,
): { x: number; y: number } {
  if (event && (event.clientX > 0 || event.clientY > 0)) {
    return { x: event.clientX, y: event.clientY };
  }
  const rect = el?.getBoundingClientRect();
  if (rect && rect.width > 0 && rect.height > 0) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  if (lastPointerOrigin) return lastPointerOrigin;
  return {
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function runViewTransition(
  update: () => void,
  type: string,
): ViewTransitionLike | null {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    update();
    return null;
  }
  const doc = document as DocumentWithVT;
  if (typeof doc.startViewTransition !== 'function') {
    update();
    return null;
  }
  document.documentElement.dataset.cpVt = type;
  const clear = () => {
    if (document.documentElement.dataset.cpVt === type) {
      delete document.documentElement.dataset.cpVt;
    }
  };
  try {
    const vt = doc.startViewTransition({ update, types: [type] });
    void vt.finished?.finally(clear);
    return vt;
  } catch {
    try {
      const vt = doc.startViewTransition(update);
      void vt.finished?.finally(clear);
      return vt;
    } catch {
      clear();
      update();
      return null;
    }
  }
}

/**
 * Circular Iris reveal radiating from the actual click/pointer coordinates.
 * Unnames nested elements via :root:active-view-transition-type(theme-iris)
 * so headers and shared elements wipe uniformly without competing crossfades.
 */
export function startThemeIrisTransition(
  update: () => void,
  origin?: { x: number; y: number } | null,
) {
  if (typeof window === 'undefined' || prefersReducedMotion()) {
    update();
    return;
  }
  const pt = origin ?? lastPointerOrigin ?? {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  };
  const root = document.documentElement;
  const maxRadius = Math.hypot(
    Math.max(pt.x, window.innerWidth - pt.x),
    Math.max(pt.y, window.innerHeight - pt.y),
  );

  const vt = runViewTransition(() => {
    update();
    window.dispatchEvent(new CustomEvent('lifter:theme-iris-snap'));
  }, 'theme-iris');
  if (!vt?.ready) return;

  void vt.ready
    .then(() => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${pt.x}px ${pt.y}px)`,
            `circle(${maxRadius}px at ${pt.x}px ${pt.y}px)`,
          ],
        },
        {
          duration: 380,
          easing: 'cubic-bezier(0.4, 0, 0.1, 1)',
          pseudoElement: '::view-transition-new(root)',
          fill: 'both',
        },
      );
    })
    .catch(() => {
      /* interrupted or unsupported pseudo-element animation */
    });
}

/**
 * Elegant Fade + subtle blur transition for EN/AR language switching.
 */
export function startLocaleFadeTransition(update: () => void) {
  runViewTransition(update, 'locale-fade');
}

export function isPrintPath(pathname: string): boolean {
  return (
    pathname.endsWith('/print') || pathname.endsWith('/nutrition-print')
  );
}

const CP_ROUTE_RANK: Record<string, number> = {
  '/welcome': 0,
  '/home': 1,
  '/plans': 2,
  '/plans/workout': 3,
  '/plans/nutrition': 4,
  '/progress': 5,
  '/leaderboard': 6,
  '/my-forms': 7,
  '/notifications': 8,
  '/subscription': 9,
  '/subscription-expired': 9,
  '/account/status': 10,
  '/account/settings': 11,
};

export function rankForCpPath(pathname: string): number {
  if (pathname in CP_ROUTE_RANK) return CP_ROUTE_RANK[pathname]!;
  if (pathname.startsWith('/plans/')) return 2.5;
  if (pathname.startsWith('/forms/')) return 7.5;
  return 5;
}
