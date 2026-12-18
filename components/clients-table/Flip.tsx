'use client';

/*
 * C02 (animate-ui flip-button): ANIMATION ONLY. Motion, springs and face variants are the upstream
 * primitives (components/vendor/animate-ui__flip-button commit-a, registry/primitives/buttons/flip), with
 * from="top" (rotateX 90 <-> 0, y +-50%, opacity). Per governance 3.5 there is NO button element:
 * the host is an inert span; the trigger (hover / focus / tap) is driven from the owning cell via useFlip().
 * Delta table: components/vendor/animate-ui__flip-button/DELTA-P04.md
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { motion, useReducedMotion, type Variant } from 'motion/react';

const SPRING = { type: 'spring', stiffness: 280, damping: 20 } as const;

export type FlipTrigger = {
  active: boolean;
  /** Spread on the cell that owns the hover / focus / tap interaction. */
  bind: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
  };
  /** Touch / no-hover tap toggles. Attach as onClick on the tapped element (a click handler also keeps Chrome's touch adjustment from snapping to a neighbouring link). */
  tap: () => void;
  /** Keyboard / AT activation of the owning control: pins the flipped face until toggled again. */
  toggle: () => void;
  pinned: boolean;
};

/** hover (mouse) / focus-within / tap (touch toggles, auto-reverts) -> one boolean. `external` lets a row force the flip (keyboard row focus). */
export function useFlip(external = false): FlipTrigger {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const tap = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      !window.matchMedia('(hover: none)').matches
    )
      return;
    setTapped((value) => {
      const next = !value;
      if (timer.current) clearTimeout(timer.current);
      if (next) timer.current = setTimeout(() => setTapped(false), 3200);
      return next;
    });
  }, []);
  return {
    active: hover || focus || tapped || pinned || external,
    bind: {
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      onFocus: () => setFocus(true),
      onBlur: () => setFocus(false),
    },
    tap,
    toggle: () => setPinned((value) => !value),
    pinned,
  };
}

const rotate = (opacity: number, rotation: number, y: string): Variant => ({
  opacity,
  rotateX: rotation,
  y,
});

/** Decorative host (aria-hidden): the owning cell carries the full text for assistive tech. Two faces stacked in one grid cell; `active` swaps them with the upstream flip motion (opacity-only under reduced motion). */
export function Flip({
  active,
  front,
  back,
  className,
  style,
}: {
  active: boolean;
  front: ReactNode;
  back: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const reduced = useReducedMotion();
  const frontVariants = reduced
    ? { initial: { opacity: 1 }, hover: { opacity: 0 } }
    : { initial: rotate(1, 0, '0%'), hover: rotate(0, 90, '50%') };
  const backVariants = reduced
    ? { initial: { opacity: 0 }, hover: { opacity: 1 } }
    : { initial: rotate(0, 90, '-50%'), hover: rotate(1, 0, '0%') };
  const transition = reduced ? { duration: 0.12 } : SPRING;
  const face: CSSProperties = {
    gridArea: '1 / 1',
    display: 'inline-flex',
    alignItems: 'center',
    minWidth: 0,
  };
  return (
    <motion.span
      data-slot="flip"
      data-active={active ? 'true' : 'false'}
      aria-hidden="true"
      initial="initial"
      animate={active ? 'hover' : 'initial'}
      className={className}
      style={{
        display: 'inline-grid',
        perspective: '1000px',
        minWidth: 0,
        ...style,
      }}
    >
      <motion.span
        data-slot="flip-front"
        variants={frontVariants}
        transition={transition}
        style={face}
      >
        {front}
      </motion.span>
      <motion.span
        data-slot="flip-back"
        variants={backVariants}
        transition={transition}
        style={face}
      >
        {back}
      </motion.span>
    </motion.span>
  );
}
