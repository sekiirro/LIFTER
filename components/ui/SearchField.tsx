import type { ComponentProps } from 'react';
import { Search } from 'lucide-react';
import { cn } from '../../lib/utils';

export function SearchField({
  label,
  className,
  ...props
}: ComponentProps<'input'> & { label: string }) {
  return (
    <label
      className={cn(
        'ui-glass flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring',
        className,
      )}
    >
      <Search
        size={18}
        className="shrink-0 text-muted-foreground"
        aria-hidden
      />
      <input
        {...props}
        type="search"
        aria-label={label}
        className="min-w-0 flex-1 border-0 bg-transparent py-2 text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
    </label>
  );
}
