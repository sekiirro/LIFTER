'use client';
import * as React from 'react';
import { Tooltip as T } from 'radix-ui';
import { cn } from './utils';
export const TooltipProvider = T.Provider;
export const Tooltip = T.Root;
type TriggerProps = React.ComponentPropsWithoutRef<typeof T.Trigger> & {
  render?: React.ReactElement<Record<string, unknown>>;
};
export const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof T.Trigger>,
  TriggerProps
>(({ render, children, ...props }, ref) => {
  if (render && React.isValidElement(render)) {
    return (
      <T.Trigger ref={ref} asChild {...props}>
        {React.cloneElement(render, {}, children)}
      </T.Trigger>
    );
  }
  return (
    <T.Trigger ref={ref} {...props}>
      {children}
    </T.Trigger>
  );
});
TooltipTrigger.displayName = 'TooltipTrigger';
export const TooltipContent = React.forwardRef<
  React.ElementRef<typeof T.Content>,
  React.ComponentPropsWithoutRef<typeof T.Content>
>(({ className, sideOffset = 4, ...p }, r) => (
  <T.Portal>
    <T.Content
      ref={r}
      sideOffset={sideOffset}
      className={cn(
        'z-50 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground',
        className,
      )}
      {...p}
    />
  </T.Portal>
));
TooltipContent.displayName = 'TooltipContent';
