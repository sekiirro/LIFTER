import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils';
const v = cva('relative w-full rounded-lg border px-4 py-3 text-sm', { variants: { variant: { default: 'bg-background text-foreground', destructive: 'border-destructive/50 text-destructive' } }, defaultVariants: { variant: 'default' } });
export const Alert = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof v>>(({ className, variant, ...p }, r) => <div ref={r} role="alert" className={cn(v({ variant }), className)} {...p} />);
export const AlertTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(({ className, ...p }, r) => <h5 ref={r} className={cn('mb-1 font-medium leading-none', className)} {...p} />);
export const AlertDescription = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...p }, r) => <div ref={r} className={cn('text-sm opacity-90', className)} {...p} />);
