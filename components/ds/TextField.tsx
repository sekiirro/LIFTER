import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/utils';

export type TextFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'size'
> & {
  label: string;
  hint?: string;
  error?: string;
  start?: ReactNode;
  end?: ReactNode;
  /** Visually hide the label (still read by assistive tech). */
  hideLabel?: boolean;
  size?: 'md' | 'lg';
};

/** Text field shell: label above, quiet fill, tint focus ring, hint/error linked by aria-describedby. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField(
    {
      label,
      hint,
      error,
      start,
      end,
      hideLabel,
      size = 'lg',
      className,
      id,
      ...props
    },
    ref,
  ) {
    const auto = useId();
    const fieldId = id ?? auto;
    const noteId = `${fieldId}-note`;
    const note = error ?? hint;
    return (
      <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
        <label
          htmlFor={fieldId}
          className={cn(
            'text-subheadline text-label-secondary',
            hideLabel && 'sr-only',
          )}
        >
          {label}
        </label>
        <div
          data-invalid={error ? '' : undefined}
          className={cn(
            'flex items-center gap-2 rounded-lg bg-fill-quaternary px-3 continuous',
            'outline-offset-0 transition-colors focus-within:bg-fill-tertiary focus-within:outline-2 focus-within:outline-[var(--ring)]',
            'data-[invalid]:outline-2 data-[invalid]:outline-[var(--sys-red)]',
            size === 'lg'
              ? 'h-[var(--control-lg)] max-lg:h-11'
              : 'h-[var(--control-md)] max-lg:h-11',
          )}
        >
          {start}
          <input
            ref={ref}
            id={fieldId}
            aria-invalid={error ? true : undefined}
            aria-describedby={note ? noteId : undefined}
            className="h-full min-w-0 flex-1 bg-transparent text-body text-label outline-none max-lg:[font-size:max(16px,var(--type-body-size))] placeholder:text-label-secondary disabled:opacity-40"
            // The wrapper carries the focus ring (focus-within); the unlayered global :focus-visible rule would otherwise draw a second box.
            style={{ outline: 'none' }}
            {...props}
          />
          {end}
        </div>
        {note ? (
          <p
            id={noteId}
            role={error ? 'alert' : undefined}
            className={cn(
              'text-footnote',
              error ? 'text-red-text' : 'text-label-secondary',
            )}
          >
            {note}
          </p>
        ) : null}
      </div>
    );
  },
);
