import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

/**
 * HIG button styles: filled, tinted, gray, plain. Sizes follow the control
 * size tokens (pointer heights; 44 pt on coarse pointers). `destructive` is a
 * role, not a style: it swaps the tint for system red.
 */
export const buttonVariants = cva(
  'ds-press inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        filled:
          'bg-[var(--brand-fill,var(--tint-fill))] text-[var(--brand-on-fill,var(--on-tint))] hover:bg-[var(--brand-fill-hover,var(--tint-fill-hover))] data-[destructive]:bg-[var(--destructive-fill)]',
        tinted:
          'bg-blue-tinted text-[var(--tint-text)] hover:bg-fill-tertiary data-[destructive]:bg-red-tinted data-[destructive]:text-red-text',
        gray: 'bg-fill-tertiary text-label hover:bg-fill-secondary data-[destructive]:text-red-text',
        plain:
          'bg-transparent text-[var(--tint-text)] hover:bg-fill-quaternary data-[destructive]:text-red-text',
      },
      size: {
        sm: 'h-[var(--control-sm)] min-w-[var(--control-sm)] px-2.5 text-footnote',
        md: 'h-[var(--control-md)] min-w-[var(--control-md)] px-3.5 text-subheadline',
        lg: 'h-[var(--control-lg)] min-w-[var(--control-lg)] px-4 text-body',
        xl: 'h-[var(--control-xl)] min-w-[var(--control-xl)] px-5 text-body font-semibold',
      },
      shape: { rounded: 'rounded-lg continuous', capsule: 'rounded-full' },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: {
      variant: 'filled',
      size: 'md',
      shape: 'rounded',
      block: false,
    },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { destructive?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant,
      size,
      shape,
      block,
      destructive,
      className,
      type = 'button',
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        data-destructive={destructive ? '' : undefined}
        className={cn(
          buttonVariants({ variant, size, shape, block }),
          className,
        )}
        {...props}
      />
    );
  },
);
