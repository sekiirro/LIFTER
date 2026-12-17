'use client';
import * as React from 'react';
import { Dialog as D } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from './utils';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogPortal = D.Portal;
export const DialogClose = D.Close;

export const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof D.Overlay>,
  React.ComponentPropsWithoutRef<typeof D.Overlay>
>(({ className, ...p }, r) => (
  <D.Overlay
    ref={r}
    className={cn('fixed inset-0 z-50 bg-black/50', className)}
    {...p}
  />
));
DialogOverlay.displayName = D.Overlay.displayName;

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof D.Content>,
  React.ComponentPropsWithoutRef<typeof D.Content>
>(({ className, children, ...p }, r) => (
  <DialogPortal>
    <DialogOverlay />
    <D.Content
      ref={r}
      className={cn(
        'fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-background p-6 shadow-lg',
        className,
      )}
      {...p}
    >
      {children}
      <D.Close className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100">
        <X className="size-4" />
        <span className="sr-only">Close</span>
      </D.Close>
    </D.Content>
  </DialogPortal>
));
DialogContent.displayName = D.Content.displayName;

export const DialogHeader = ({
  className,
  ...p
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)}
    {...p}
  />
);

export const DialogFooter = ({
  className,
  ...p
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
      className,
    )}
    {...p}
  />
);

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof D.Title>,
  React.ComponentPropsWithoutRef<typeof D.Title>
>(({ className, ...p }, r) => (
  <D.Title
    ref={r}
    className={cn('text-lg font-semibold leading-none tracking-tight', className)}
    {...p}
  />
));
DialogTitle.displayName = D.Title.displayName;

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof D.Description>,
  React.ComponentPropsWithoutRef<typeof D.Description>
>(({ className, ...p }, r) => (
  <D.Description
    ref={r}
    className={cn('text-sm text-muted-foreground', className)}
    {...p}
  />
));
DialogDescription.displayName = D.Description.displayName;
