'use client';
import * as React from 'react';
import { Checkbox as C } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from './utils';
export const Checkbox = React.forwardRef<React.ElementRef<typeof C.Root>, React.ComponentPropsWithoutRef<typeof C.Root>>(({ className, ...p }, r) => (
  <C.Root ref={r} className={cn('peer size-4 shrink-0 rounded-sm border border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground', className)} {...p}>
    <C.Indicator className="flex items-center justify-center"><Check className="size-3.5" /></C.Indicator>
  </C.Root>
));
