'use client';
import * as React from 'react';
import { Dialog as D } from 'radix-ui';
import { cn } from './utils';
export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetClose = D.Close;
export const SheetTitle = D.Title;
export const SheetDescription = D.Description;
export const SheetContent = React.forwardRef<React.ElementRef<typeof D.Content>, React.ComponentPropsWithoutRef<typeof D.Content> & { side?: 'left' | 'right' | 'top' | 'bottom' }>(({ className, children, side = 'right', ...p }, r) => (
  <D.Portal><D.Overlay className="fixed inset-0 z-50 bg-black/50" /><D.Content ref={r} className={cn('fixed z-50 bg-background p-4 shadow-lg', side === 'right' && 'inset-y-0 right-0 w-72', side === 'left' && 'inset-y-0 left-0 w-72', side === 'bottom' && 'inset-x-0 bottom-0', side === 'top' && 'inset-x-0 top-0', className)} {...p}>{children}</D.Content></D.Portal>
));
export const SheetHeader = (p: React.HTMLAttributes<HTMLDivElement>) => <div className="flex flex-col gap-1.5" {...p} />;
