'use client';
import * as React from 'react';
import { Avatar as A } from 'radix-ui';
import { cn } from './utils';
export const Avatar = React.forwardRef<React.ElementRef<typeof A.Root>, React.ComponentPropsWithoutRef<typeof A.Root>>(({ className, ...p }, r) => <A.Root ref={r} className={cn('relative flex size-10 shrink-0 overflow-hidden rounded-full', className)} {...p} />);
export const AvatarImage = React.forwardRef<React.ElementRef<typeof A.Image>, React.ComponentPropsWithoutRef<typeof A.Image>>(({ className, ...p }, r) => <A.Image ref={r} className={cn('aspect-square size-full', className)} {...p} />);
export const AvatarFallback = React.forwardRef<React.ElementRef<typeof A.Fallback>, React.ComponentPropsWithoutRef<typeof A.Fallback>>(({ className, ...p }, r) => <A.Fallback ref={r} className={cn('flex size-full items-center justify-center rounded-full bg-muted', className)} {...p} />);
