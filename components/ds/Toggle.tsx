'use client';

import { Switch } from 'radix-ui';
import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** HIG toggle (switch): 51x31 on touch, 38x22 on pointer. Label is always present for assistive tech. */
export function Toggle({
  label,
  labelAccessory,
  checked,
  onCheckedChange,
  disabled,
  hideLabel,
  description,
  className,
}: {
  label: ReactNode;
  labelAccessory?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  hideLabel?: boolean;
  description?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const labelElement = (
    <label htmlFor={id} className="block text-body text-label">
      {label}
    </label>
  );
  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <div className={cn('min-w-0', hideLabel && 'sr-only')}>
        {labelAccessory ? (
          <div className="flex items-center gap-1">
            {labelElement}
            {labelAccessory}
          </div>
        ) : (
          labelElement
        )}
        {description ? (
          <p
            id={`${id}-description`}
            className="text-footnote text-label-secondary"
          >
            {description}
          </p>
        ) : null}
      </div>
      <Switch.Root
        id={id}
        aria-describedby={description ? `${id}-description` : undefined}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="ds-press relative inline-flex h-[var(--toggle-height)] w-[var(--toggle-width)] shrink-0 items-center rounded-full bg-fill-secondary p-[var(--segment-inset)] transition-colors data-[state=checked]:bg-[var(--sys-green)] disabled:opacity-40"
      >
        <Switch.Thumb className="block size-[var(--toggle-thumb)] translate-x-0 rounded-full bg-[var(--toggle-thumb-color)] shadow-[var(--toggle-thumb-shadow)] transition-transform duration-[var(--duration-base)] ease-[var(--ease-out)] data-[state=checked]:translate-x-[var(--toggle-travel)] rtl:data-[state=checked]:-translate-x-[var(--toggle-travel)]" />
      </Switch.Root>
    </div>
  );
}
