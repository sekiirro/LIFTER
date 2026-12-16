/*
 * C55 felipemenezes098 item-19 (21st 29394), Commit B. Upstream: components/vendor/felipemenezes098__item-19/commit-a/upstream/
 * (component.tsx + components/ui/item.tsx). Kept: Item / ItemGroup / ItemMedia(icon) / ItemContent / ItemTitle /
 * ItemDescription / ItemFooter / ItemActions / ItemHeader structure, data-slot hooks, cva variants, icon-media + title +
 * description + trailing meta row. Deltas: components/vendor/felipemenezes098__item-19/DELTA-P10W.md.
 */
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

function ItemGroup({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="item-group"
      className={cn(
        'group/item-group m-0 flex list-none flex-col p-0',
        className,
      )}
      {...props}
    />
  );
}

const itemVariants = cva(
  'group/item flex flex-wrap items-center border border-transparent text-subheadline outline-none transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-ring',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'border-separator-opaque',
        muted: 'bg-fill-quaternary',
      },
      size: {
        default: 'gap-3 px-3 py-3.5',
        sm: 'gap-2.5 px-3 py-2.5',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Item({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'li'> &
  VariantProps<typeof itemVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'li';
  return (
    <Comp
      data-slot="item"
      data-variant={variant}
      data-size={size}
      className={cn(itemVariants({ variant, size, className }))}
      {...props}
    />
  );
}

const itemMediaVariants = cva(
  'flex shrink-0 items-center justify-center gap-2 [&_svg]:pointer-events-none group-has-[[data-slot=item-description]]/item:self-start',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        icon: "size-9 rounded-lg continuous bg-fill-tertiary text-label-secondary [&_svg:not([class*='size-'])]:size-[18px]",
        image:
          'size-10 overflow-hidden rounded-lg [&_img]:size-full [&_img]:object-cover',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

function ItemMedia({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant, className }))}
      {...props}
    />
  );
}

function ItemContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-content"
      className={cn(
        'flex min-w-0 flex-1 basis-[12rem] flex-col gap-1 [&+[data-slot=item-content]]:flex-none',
        className,
      )}
      {...props}
    />
  );
}

function ItemTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-title"
      className={cn(
        'flex w-fit max-w-full flex-wrap items-center gap-x-2 text-body font-medium leading-snug text-label',
        className,
      )}
      {...props}
    />
  );
}

function ItemDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="item-description"
      className={cn(
        'm-0 text-footnote font-normal leading-normal text-label-secondary',
        className,
      )}
      {...props}
    />
  );
}

function ItemActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-actions"
      className={cn('flex items-center gap-2', className)}
      {...props}
    />
  );
}

function ItemHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-header"
      className={cn(
        'flex basis-full items-center justify-between gap-2',
        className,
      )}
      {...props}
    />
  );
}

function ItemFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-footer"
      className={cn(
        'flex basis-auto items-center justify-between gap-2',
        className,
      )}
      {...props}
    />
  );
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
};
