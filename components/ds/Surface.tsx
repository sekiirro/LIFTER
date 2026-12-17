import type { ElementType, HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

/**
 * Surface is for genuine containment only (a grouped form, an inset well, a
 * floating layer). Cards are NOT the default layout device: prefer spacing,
 * hierarchy and hairlines on the page background.
 */
export function Surface({
  as: Tag = 'div',
  variant = 'grouped',
  className,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  variant?: 'grouped' | 'inset' | 'outlined';
  href?: string;
}) {
  return (
    <Tag
      className={cn(
        'min-w-0 rounded-xl continuous',
        variant === 'grouped' && 'bg-grouped-secondary',
        variant === 'inset' && 'bg-fill-quaternary',
        variant === 'outlined' && 'border border-separator',
        className,
      )}
      {...props}
    />
  );
}
