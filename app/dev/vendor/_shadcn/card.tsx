import * as React from 'react';
import { cn } from './utils';
const make = (name: string, base: string) => {
  const C = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => <div ref={ref} className={cn(base, className)} {...props} />);
  C.displayName = name; return C;
};
export const Card = make('Card', 'rounded-xl border bg-card text-card-foreground shadow-sm');
export const CardHeader = make('CardHeader', 'flex flex-col gap-1.5 p-6');
export const CardTitle = make('CardTitle', 'font-semibold leading-none tracking-tight');
export const CardDescription = make('CardDescription', 'text-sm text-muted-foreground');
export const CardContent = make('CardContent', 'p-6 pt-0');
export const CardFooter = make('CardFooter', 'flex items-center p-6 pt-0');
export const CardAction = make('CardAction', 'ms-auto');
export const CardTable = make('CardTable', 'grid grow');
export const CardToolbar = make('CardToolbar', 'flex items-center gap-2.5');
