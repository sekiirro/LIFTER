'use client';

/*
 * C37 ibelick morphing-popover, Commit B. Upstream: components/vendor/ibelick__morphing-popover/commit-a/upstream/component.tsx
 * Kept: context + usePopoverLogic, MotionConfig spring (bounce 0.1, 0.4s), shared layoutId trigger -> content morph,
 * AnimatePresence, Escape + click-outside close, aria-expanded / aria-controls, role=dialog.
 * Fixed (S04/S18): programmatic dialog name (aria-label / aria-labelledby), initial focus inside on open,
 * Tab/Shift+Tab modal focus confinement, focus restoration to trigger on close, no extra blur filter.
 * Deltas: components/vendor/ibelick__morphing-popover/DELTA-P05.md.
 */
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
  type Transition,
  type Variants,
} from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../lib/utils';

const TRANSITION: Transition = { type: 'spring', bounce: 0.1, duration: 0.4 };

const FOCUSABLE =
  'textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

type Ctx = {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  uniqueId: string;
  variants?: Variants;
};
const MorphingPopoverContext = createContext<Ctx | null>(null);

function useClickOutside(
  ref: RefObject<HTMLElement | null>,
  handler: () => void,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const listener = (event: MouseEvent | TouchEvent) => {
      if (!ref.current || ref.current.contains(event.target as Node)) return;
      handler();
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler, active]);
}

export function MorphingPopover({
  children,
  transition = TRANSITION,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  variants,
  className,
  ...props
}: {
  children: ReactNode;
  transition?: Transition;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  variants?: Variants;
  className?: string;
} & ComponentProps<'div'>) {
  const uniqueId = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const reduced = useReducedMotion();
  const isOpen = controlledOpen ?? uncontrolled;
  const open = () => {
    if (controlledOpen === undefined) setUncontrolled(true);
    onOpenChange?.(true);
  };
  const close = () => {
    if (controlledOpen === undefined) setUncontrolled(false);
    onOpenChange?.(false);
  };
  return (
    <MorphingPopoverContext.Provider
      value={{
        isOpen,
        open,
        close,
        uniqueId,
        variants,
      }}
    >
      <MotionConfig transition={reduced ? { duration: 0 } : transition}>
        <div className={cn('relative flex items-center', className)} {...props}>
          {children}
        </div>
      </MotionConfig>
    </MorphingPopoverContext.Provider>
  );
}

export function MorphingPopoverTrigger({
  children,
  className,
  ...props
}: { children: ReactNode; className?: string } & ComponentProps<
  typeof motion.button
>) {
  const context = useContext(MorphingPopoverContext);
  if (!context)
    throw new Error(
      'MorphingPopoverTrigger must be used within MorphingPopover',
    );
  return (
    <motion.div
      layoutId={`popover-trigger-${context.uniqueId}`}
      style={{ borderRadius: 10 }}
    >
      <motion.button
        {...props}
        id={`popover-trigger-btn-${context.uniqueId}`}
        type="button"
        layoutId={`popover-label-${context.uniqueId}`}
        className={className}
        aria-expanded={context.isOpen}
        aria-controls={`popover-content-${context.uniqueId}`}
        aria-haspopup="dialog"
        onClick={(e) => {
          props.onClick?.(e);
          context.open();
        }}
      >
        {children}
      </motion.button>
    </motion.div>
  );
}

export function MorphingPopoverContent({
  children,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ...props
}: {
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
} & ComponentProps<typeof motion.div>) {
  const context = useContext(MorphingPopoverContext);
  if (!context)
    throw new Error(
      'MorphingPopoverContent must be used within MorphingPopover',
    );
  const ref = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const { close, isOpen, uniqueId } = context;

  useClickOutside(ref, close, isOpen);

  useEffect(() => {
    if (isOpen) {
      wasOpen.current = true;
      const frame = requestAnimationFrame(() => {
        const container = ref.current;
        if (!container) return;
        const first =
          container.querySelector<HTMLElement>('textarea, input') ??
          container.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? container).focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      requestAnimationFrame(() =>
        document.getElementById(`popover-trigger-btn-${uniqueId}`)?.focus(),
      );
    }
  }, [isOpen, uniqueId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === 'Tab' && ref.current) {
        const nodes = Array.from(
          ref.current.querySelectorAll<HTMLElement>(FOCUSABLE),
        ).filter((el) => el.getClientRects().length > 0);
        if (nodes.length === 0) {
          event.preventDefault();
          return;
        }
        const first = nodes[0]!;
        const last = nodes[nodes.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        // D02-013: the dialog shell itself (tabindex -1, initial focus fallback) counts as outside the list.
        const atEdge = (edge: HTMLElement) =>
          !active ||
          active === edge ||
          active === ref.current ||
          !ref.current!.contains(active);
        if (event.shiftKey) {
          if (atEdge(first)) {
            event.preventDefault();
            last.focus();
          }
        } else if (atEdge(last)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          {...props}
          ref={ref}
          tabIndex={-1}
          layoutId={`popover-trigger-${context.uniqueId}`}
          id={`popover-content-${context.uniqueId}`}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className={cn(
            'absolute z-30 overflow-hidden rounded-xl continuous border border-separator bg-grouped-secondary p-3 text-label shadow-popover focus:outline-none',
            className,
          )}
          initial="initial"
          animate="animate"
          exit="exit"
          variants={context.variants}
          style={{ borderRadius: 12 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
