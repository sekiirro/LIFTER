'use client';
import * as React from 'react';
import { Popover as P } from 'radix-ui';
import { cn } from './utils';
export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export const PopoverContent = React.forwardRef<React.ElementRef<typeof P.Content>, React.ComponentPropsWithoutRef<typeof P.Content>>(({ className, align = 'center', sideOffset = 4, ...p }, r) => (
  <P.Portal><P.Content ref={r} align={align} sideOffset={sideOffset} className={cn('z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none', className)} {...p} /></P.Portal>
));
