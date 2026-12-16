'use client';

/*
 * C32 jatin-yadav05 multistep-form (21st), Commit B. Upstream: components/vendor/jatin-yadav05__multistep-form/commit-a/upstream/component.tsx
 * Kept: numbered step circles (done = check, current = filled, upcoming = muted), connector lines that fill as steps complete,
 * thin progress bar, step content fading/sliding in, "Continue" with a trailing arrow, "Go back" text action, past steps
 * re-openable, upcoming steps disabled. Deltas: components/vendor/jatin-yadav05__multistep-form/DELTA-P19W.md
 * (shadcn Input/Label/Button -> host-provided step bodies and ds Button; glow/blur/gradient removed; RTL logical arrows;
 * labels beside circles; reduced motion honoured; 44 px targets).
 */
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type FlowStep = { id: string; label: string };

export function MultiStepFlow({
  steps,
  current,
  onStepChange,
  dir = 'ltr',
  navLabel,
  stepOfLabel,
  children,
}: {
  steps: readonly FlowStep[];
  current: number;
  onStepChange: (index: number) => void;
  dir?: 'ltr' | 'rtl';
  navLabel: string;
  /** e.g. "Step 2 of 3" (already localised and interpolated). */
  stepOfLabel: string;
  children: ReactNode;
}) {
  const progress = ((current + 1) / steps.length) * 100;
  const headingRef = useRef<HTMLDivElement>(null);
  const previous = useRef(current);
  useEffect(() => {
    if (previous.current === current) return;
    previous.current = current;
    headingRef.current?.focus({ preventScroll: false });
  }, [current]);
  return (
    <div className="grid gap-6">
      <nav aria-label={navLabel}>
        <ol className="m-0 flex list-none items-center gap-2 p-0">
          {steps.map((step, index) => {
            const done = index < current;
            const active = index === current;
            return (
              <li
                key={step.id}
                className={cn(
                  'flex min-w-0 items-center gap-2',
                  index < steps.length - 1 && 'flex-1',
                )}
              >
                <button
                  type="button"
                  onClick={() => index < current && onStepChange(index)}
                  disabled={index > current}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'group relative flex min-h-11 min-w-11 items-center gap-2 rounded-full pe-2 text-start outline-offset-2 transition-colors duration-300 ease-out focus-visible:outline-2 focus-visible:outline-[var(--ring)] disabled:cursor-default',
                    index < current && 'cursor-pointer',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-full text-subheadline font-semibold tabular-nums transition-colors duration-500 ease-out',
                      done && 'bg-fill-secondary text-label',
                      active && 'bg-tint-fill text-on-color',
                      !done &&
                        !active &&
                        'bg-fill-quaternary text-label-secondary',
                    )}
                  >
                    {done ? (
                      <Check className="size-4" strokeWidth={2.5} aria-hidden />
                    ) : (
                      index + 1
                    )}
                  </span>{' '}
                  <span
                    className={cn(
                      'sr-only text-subheadline sm:not-sr-only',
                      active
                        ? 'font-semibold text-label'
                        : 'text-label-secondary',
                    )}
                  >
                    {step.label}
                  </span>
                </button>
                {index < steps.length - 1 ? (
                  <span
                    aria-hidden
                    className="relative h-[1.5px] min-w-4 flex-1 bg-separator-opaque"
                  >
                    <span
                      className="absolute inset-0 origin-[inline-start] bg-label-secondary transition-transform duration-700 ease-out motion-reduce:transition-none"
                      style={{
                        transform: `scaleX(${index < current ? 1 : 0})`,
                        transformOrigin: dir === 'rtl' ? 'right' : 'left',
                      }}
                    />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </nav>
      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={current + 1}
        aria-label={stepOfLabel}
        className="h-[2px] overflow-hidden rounded-full bg-fill-tertiary"
      >
        <div
          className="h-full bg-label-secondary transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div
        key={steps[current]?.id}
        className="grid gap-6 motion-safe:animate-[ds-pop-in_350ms_cubic-bezier(0.16,1,0.3,1)]"
      >
        <div
          ref={headingRef}
          tabIndex={-1}
          className="flex items-baseline justify-between gap-3 outline-none"
        >
          <h2 className="m-0 text-title-3 font-semibold text-label">
            {steps[current]?.label}
          </h2>
          <span className="text-footnote text-label-secondary tabular-nums">
            {stepOfLabel}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

export function FlowBack({
  label,
  onClick,
  dir = 'ltr',
}: {
  label: string;
  onClick: () => void;
  dir?: 'ltr' | 'rtl';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-subheadline text-blue-text outline-offset-2 transition-colors hover:text-label focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
    >
      <ArrowLeft
        className={cn('size-4', dir === 'rtl' && 'rotate-180')}
        aria-hidden
      />
      {label}
    </button>
  );
}

export function FlowNextIcon({ dir = 'ltr' }: { dir?: 'ltr' | 'rtl' }) {
  return (
    <ArrowRight
      className={cn('size-4', dir === 'rtl' && 'rotate-180')}
      aria-hidden
    />
  );
}
