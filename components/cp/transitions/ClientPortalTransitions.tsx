'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PageTransition } from '../../animate-ui/page-transition';
import {
  isPrintPath,
  recordTransitionOrigin,
} from '../../shell/transitions/transition-helpers';
import './client-portal-transitions.css';

/**
 * Client Portal centralized transition wrapper using the official
 * Animate UI Next.js PageTransition component (components/animate-ui/page-transition.tsx).
 *
 * Scoped exclusively inside app/(client)/layout.tsx — zero impact on
 * WO, PO, Trainer Portal, or Auth pages.
 *
 * - Keeps pathname stable inside /forms/[assignmentId] so the Intake Smoke Shader
 *   and form state never remount between questions.
 * - Skips transitions on print routes (/print, /nutrition-print).
 * - Tracks the latest pointer coordinate passively so Theme Iris transitions
 *   radiate from the real interaction point.
 */
export function ClientPortalTransitions({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const pageKey = isPrintPath(pathname) ? 'cp-print' : pathname;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      recordTransitionOrigin(event.clientX, event.clientY);
    };
    document.addEventListener('pointerdown', onPointerDown, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, {
        capture: true,
      });
    };
  }, []);

  return (
    <PageTransition
      effect="slide"
      pageKey={pageKey}
      className="cp-page-transition"
      data-cp-transitions=""
    >
      {children}
    </PageTransition>
  );
}
