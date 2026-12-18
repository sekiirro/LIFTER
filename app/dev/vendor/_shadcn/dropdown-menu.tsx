'use client';
import * as React from 'react';
import { Check } from 'lucide-react';
import { DropdownMenu as D } from 'radix-ui';
import { cn } from './utils';

export const DropdownMenu = D.Root;
export const DropdownMenuTrigger = D.Trigger;
export const DropdownMenuGroup = D.Group;
export const DropdownMenuPortal = D.Portal;
export const DropdownMenuSub = D.Sub;
export const DropdownMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof D.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof D.SubTrigger> & { inset?: boolean }
>(({ className, inset, children, ...p }, r) => (
  <D.SubTrigger
    ref={r}
    className={cn(
      'flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[state=open]:bg-accent',
      inset && 'ps-8',
      className,
    )}
    {...p}
  >
    {children}
  </D.SubTrigger>
));
DropdownMenuSubTrigger.displayName = D.SubTrigger.displayName;
export const DropdownMenuSubContent = React.forwardRef<
  React.ElementRef<typeof D.SubContent>,
  React.ComponentPropsWithoutRef<typeof D.SubContent>
>(({ className, ...p }, r) => (
  <D.SubContent
    ref={r}
    className={cn(
      'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg',
      className,
    )}
    {...p}
  />
));
DropdownMenuSubContent.displayName = D.SubContent.displayName;
export const DropdownMenuRadioGroup = D.RadioGroup;

export const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof D.Content>,
  React.ComponentPropsWithoutRef<typeof D.Content>
>(({ className, sideOffset = 4, ...p }, r) => (
  <D.Portal>
    <D.Content
      ref={r}
      sideOffset={sideOffset}
      className={cn(
        'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md',
        className,
      )}
      {...p}
    />
  </D.Portal>
));
DropdownMenuContent.displayName = D.Content.displayName;

export const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof D.Item>,
  React.ComponentPropsWithoutRef<typeof D.Item> & { inset?: boolean }
>(({ className, inset, ...p }, r) => (
  <D.Item
    ref={r}
    className={cn(
      'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[disabled]:opacity-50',
      inset && 'ps-8',
      className,
    )}
    {...p}
  />
));
DropdownMenuItem.displayName = D.Item.displayName;

export const DropdownMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof D.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof D.CheckboxItem>
>(({ className, children, checked, ...p }, r) => (
  <D.CheckboxItem
    ref={r}
    checked={checked}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pe-2 ps-8 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    {...p}
  >
    <span className="absolute start-2 flex size-3.5 items-center justify-center">
      <D.ItemIndicator>
        <Check className="size-4" />
      </D.ItemIndicator>
    </span>
    {children}
  </D.CheckboxItem>
));
DropdownMenuCheckboxItem.displayName = D.CheckboxItem.displayName;

export const DropdownMenuLabel = React.forwardRef<
  React.ElementRef<typeof D.Label>,
  React.ComponentPropsWithoutRef<typeof D.Label>
>(({ className, ...p }, r) => (
  <D.Label
    ref={r}
    className={cn('px-2 py-1.5 text-sm font-semibold', className)}
    {...p}
  />
));
DropdownMenuLabel.displayName = D.Label.displayName;

export const DropdownMenuSeparator = React.forwardRef<
  React.ElementRef<typeof D.Separator>,
  React.ComponentPropsWithoutRef<typeof D.Separator>
>(({ className, ...p }, r) => (
  <D.Separator
    ref={r}
    className={cn('-mx-1 my-1 h-px bg-border', className)}
    {...p}
  />
));
DropdownMenuSeparator.displayName = D.Separator.displayName;

export const DropdownMenuShortcut = ({
  className,
  ...p
}: React.HTMLAttributes<HTMLSpanElement>) => (
  <span
    className={cn('ms-auto text-xs tracking-widest opacity-60', className)}
    {...p}
  />
);
