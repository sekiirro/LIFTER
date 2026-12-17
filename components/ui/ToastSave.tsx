'use client';

import { Check, LoaderCircle } from 'lucide-react';
import { Button } from './Button';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  type HTMLMotionProps,
} from 'motion/react';
import { cn } from '../../lib/utils';

interface ToastSaveProps extends HTMLMotionProps<'div'> {
  state: 'initial' | 'loading' | 'success' | 'error';
  errorText?: string;
  onReset?: () => void;
  onSave?: () => void;
  loadingText?: string;
  successText?: string;
  initialText?: string;
  resetText?: string;
  saveText?: string;
}

const InfoIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 18 18"
    className="text-current"
  >
    <g
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      stroke="currentColor"
    >
      <circle cx="9" cy="9" r="7.25"></circle>
      <line x1="9" y1="12.819" x2="9" y2="8.25"></line>
      <path
        d="M9,6.75c-.552,0-1-.449-1-1s.448-1,1-1,1,.449,1,1-.448,1-1,1Z"
        fill="currentColor"
        data-stroke="none"
        stroke="none"
      ></path>
    </g>
  </svg>
);

const springConfig = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 30,
  mass: 1,
};

export function ToastSave({
  state = 'initial',
  onReset,
  onSave,
  loadingText,
  successText,
  initialText,
  resetText,
  saveText,
  errorText,
  className,
  ...props
}: ToastSaveProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : springConfig;
  return (
    <motion.div
      className={cn(
        'inline-flex min-h-11 max-w-full flex-wrap items-center justify-center rounded-2xl border border-input bg-background shadow-sm',
        className,
      )}
      initial={false}
      animate={{ width: 'auto' }}
      transition={transition}
      {...props}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <div role="status" aria-live="polite">
          <AnimatePresence initial={false} mode="wait">
            <motion.div
              key={state}
              className="flex items-center gap-2 text-foreground"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0 }}
            >
              {state === 'loading' && (
                <>
                  <LoaderCircle
                    size={16}
                    aria-hidden
                    className="shrink-0 motion-safe:animate-spin"
                  />
                  <div className="text-footnote leading-snug text-label">
                    {loadingText}
                  </div>
                </>
              )}
              {state === 'success' && (
                <>
                  <div className="flex shrink-0 items-center justify-center rounded-full bg-green-tinted p-1 text-green-text">
                    <Check className="size-3.5" aria-hidden />
                  </div>
                  <div className="text-footnote leading-snug text-label">
                    {successText}
                  </div>
                </>
              )}
              {state === 'error' && (
                <span className="text-footnote font-medium leading-snug text-red-text">
                  {errorText}
                </span>
              )}
              {state === 'initial' && (
                <>
                  <div className="shrink-0 text-label-secondary">
                    <InfoIcon />
                  </div>
                  <div className="text-footnote leading-snug text-label">
                    {initialText}
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <AnimatePresence>
          {(state === 'initial' || state === 'error') &&
            (onSave || onReset) && (
              <motion.div
                className="ms-2 flex flex-wrap items-center gap-2"
                initial={reduce ? false : { opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ ...transition, opacity: { duration: 0 } }}
              >
                {onReset && resetText && (
                  <Button type="button" onClick={onReset} variant="secondary">
                    {resetText}
                  </Button>
                )}
                {onSave && saveText && (
                  <Button type="button" onClick={onSave}>
                    {saveText}
                  </Button>
                )}
              </motion.div>
            )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
