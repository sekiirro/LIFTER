'use client';

/*
 * C54 sean0205 c-stepper-15 (ReUI stepper), Commit B. Upstream:
 * components/vendor/sean0205__c-stepper-15/commit-a/upstream/components/ui/stepper.tsx + component.tsx
 * Kept: Stepper / StepperNav / StepperItem / StepperIndicator / StepperSeparator / StepperTitle / StepperDescription slots,
 * vertical orientation, data-state (completed | active | inactive | loading) driving indicator + connector colour,
 * check / spinner indicator icons, indicator size and separator geometry.
 * Deltas: components/vendor/sean0205__c-stepper-15/DELTA-P09W.md (role tablist -> list, trigger asChild, no panel/roving tabs,
 * Apple tokens, RTL logical connector, completed driven by data).
 */
import * as React from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { cn } from '../../../lib/utils';

type StepState = 'active' | 'completed' | 'inactive' | 'loading';

type StepperContextValue = { activeStep: number };
type StepItemContextValue = { step: number; state: StepState };

const StepperContext = React.createContext<StepperContextValue | undefined>(
  undefined,
);
const StepItemContext = React.createContext<StepItemContextValue | undefined>(
  undefined,
);

function useStepper() {
  const ctx = React.useContext(StepperContext);
  if (!ctx) throw new Error('useStepper must be used within a Stepper');
  return ctx;
}
function useStepItem() {
  const ctx = React.useContext(StepItemContext);
  if (!ctx) throw new Error('useStepItem must be used within a StepperItem');
  return ctx;
}

export function Stepper({
  value = 1,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { value?: number }) {
  return (
    <StepperContext.Provider value={{ activeStep: value }}>
      <div
        role="list"
        data-slot="stepper"
        data-orientation="vertical"
        className={cn('w-full', className)}
        {...props}
      >
        {children}
      </div>
    </StepperContext.Provider>
  );
}

export function StepperNav({
  children,
  className,
}: React.ComponentProps<'div'>) {
  const { activeStep } = useStepper();
  return (
    <div
      data-slot="stepper-nav"
      data-state={activeStep}
      data-orientation="vertical"
      className={cn('group/stepper-nav flex flex-col', className)}
    >
      {children}
    </div>
  );
}

export function StepperItem({
  step,
  completed = false,
  loading = false,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  step: number;
  completed?: boolean;
  loading?: boolean;
}) {
  const { activeStep } = useStepper();
  const state: StepState = loading
    ? 'loading'
    : completed
      ? 'completed'
      : activeStep === step
        ? 'active'
        : 'inactive';
  return (
    <StepItemContext.Provider value={{ step, state }}>
      <div
        role="listitem"
        aria-current={state === 'active' ? 'step' : undefined}
        data-slot="stepper-item"
        data-state={state}
        className={cn('group/step relative flex flex-col', className)}
        {...props}
      >
        {children}
      </div>
    </StepItemContext.Provider>
  );
}

/** Upstream `StepperTrigger asChild`: a non-interactive row (no tab role). */
export function StepperTrigger({
  className,
  children,
}: React.ComponentProps<'div'>) {
  const { state } = useStepItem();
  return (
    <div
      data-slot="stepper-trigger"
      data-state={state}
      className={cn('flex items-start gap-3', className)}
    >
      {children}
    </div>
  );
}

export function StepperIndicator({
  children,
  className,
}: React.ComponentProps<'div'>) {
  const { state } = useStepItem();
  return (
    <div
      data-slot="stepper-indicator"
      data-state={state}
      className={cn(
        'relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-fill-tertiary text-caption-1 font-semibold tabular-nums text-label-secondary',
        'data-[state=active]:bg-tint data-[state=active]:text-on-tint',
        'data-[state=completed]:bg-green data-[state=completed]:text-on-color',
        className,
      )}
    >
      <div className="absolute inset-0 flex items-center justify-center">
        {state === 'completed' ? (
          <Check className="size-3.5" strokeWidth={3} aria-hidden />
        ) : state === 'loading' ? (
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function StepperSeparator({ className }: React.ComponentProps<'div'>) {
  const { state } = useStepItem();
  return (
    <div
      aria-hidden
      data-slot="stepper-separator"
      data-state={state}
      className={cn(
        'absolute inset-y-0 start-3 top-7 w-0.5 rounded-full bg-fill-tertiary ltr:-translate-x-1/2 rtl:translate-x-1/2',
        'group-data-[state=completed]/step:bg-green',
        className,
      )}
    />
  );
}

export function StepperTitle({
  children,
  className,
}: React.ComponentProps<'div'>) {
  const { state } = useStepItem();
  return (
    <div
      data-slot="stepper-title"
      data-state={state}
      className={cn('text-subheadline font-semibold text-label', className)}
    >
      {children}
    </div>
  );
}

export function StepperDescription({
  children,
  className,
}: React.ComponentProps<'div'>) {
  const { state } = useStepItem();
  return (
    <div
      data-slot="stepper-description"
      data-state={state}
      className={cn('text-footnote text-label-secondary', className)}
    >
      {children}
    </div>
  );
}
