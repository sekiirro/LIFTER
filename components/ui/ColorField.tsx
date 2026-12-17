'use client';

/*
 * C59 kemiljk color-picker (21st 46041), Commit B. Upstream: components/vendor/kemiljk__color-picker/commit-a/upstream/component.tsx
 * Kept: label + native <input type="color"> hidden under a painted swatch inside one <label>, optional editable hex field
 * as a second view onto the same value, hex normalisation (3/6 digits, optional '#', committed as 7-char hex), draft that
 * is not overwritten while the hex field is focused, Enter commits, description replaced by error, aria-describedby wiring.
 * Deltas: components/vendor/kemiljk__color-picker/DELTA-P18W.md
 */
import {
  forwardRef,
  useEffect,
  useId,
  useState,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/utils';

export type ColorFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'size'
> & {
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  hexLabel: string;
  description?: ReactNode;
  errorMessage?: ReactNode;
  invalid?: boolean;
};

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(raw: string): string | null {
  const match = HEX_PATTERN.exec(raw.trim());
  if (!match?.[1]) return null;
  const digits = match[1];
  const expanded =
    digits.length === 3
      ? digits
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : digits;
  return `#${expanded.toLowerCase()}`;
}

export const ColorField = forwardRef<HTMLInputElement, ColorFieldProps>(
  function ColorField(
    {
      label,
      value,
      onValueChange,
      hexLabel,
      description,
      errorMessage,
      invalid = false,
      disabled = false,
      id,
      className,
      ...rest
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const descriptionId = `${inputId}-description`;
    const errorId = `${inputId}-error`;
    const parsed = normalizeHex(value);
    const current = parsed ?? '#000000';
    const [draft, setDraft] = useState(parsed ?? value);
    const [hexFocused, setHexFocused] = useState(false);

    // Resync the hex field from the committed value, but never while the user is typing in it.
    useEffect(() => {
      if (!hexFocused) setDraft(parsed ?? value);
    }, [parsed, value, hexFocused]);

    const draftInvalid = normalizeHex(draft) === null;
    const showError = (invalid || draftInvalid) && Boolean(errorMessage);
    const describedBy =
      [showError ? errorId : null, description ? descriptionId : null]
        .filter(Boolean)
        .join(' ') || undefined;

    return (
      <div
        className="flex min-w-0 flex-col gap-1.5"
        data-color-field=""
        data-invalid={invalid || draftInvalid ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
      >
        <label
          htmlFor={inputId}
          className="text-subheadline text-label-secondary"
        >
          {label}
        </label>
        <div className="flex items-center gap-2">
          <label
            htmlFor={inputId}
            className={cn(
              'relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-offset-2',
              'focus-within:outline-2 focus-within:outline-[var(--ring)]',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            <span
              aria-hidden="true"
              className="block size-full rounded-lg ring-1 ring-inset ring-separator"
              style={{ backgroundColor: current } as CSSProperties}
            />
            <input
              {...rest}
              ref={ref}
              id={inputId}
              type="color"
              value={current}
              disabled={disabled}
              aria-describedby={describedBy}
              onChange={(event) => onValueChange(event.target.value)}
              className={cn(
                'absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed',
                className,
              )}
            />
          </label>
          <input
            type="text"
            inputMode="text"
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            dir="ltr"
            value={draft}
            disabled={disabled}
            aria-label={hexLabel}
            aria-invalid={draftInvalid || invalid || undefined}
            aria-describedby={describedBy}
            className={cn(
              'h-11 w-32 min-w-0 rounded-lg bg-fill-quaternary px-3 text-body uppercase tabular-nums text-label continuous',
              'outline-offset-0 transition-colors focus:bg-fill-tertiary focus:outline-2 focus:outline-[var(--ring)]',
              'aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-[var(--sys-red)] disabled:opacity-50',
            )}
            onFocus={() => setHexFocused(true)}
            onChange={(event) => {
              const next = event.target.value;
              setDraft(next);
              const normalized = normalizeHex(next);
              onValueChange(normalized ?? next);
            }}
            onBlur={() => {
              setHexFocused(false);
              const normalized = normalizeHex(draft);
              if (normalized) setDraft(normalized);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </div>
        {showError ? (
          <p
            id={errorId}
            role="alert"
            className="m-0 text-footnote text-[var(--sys-red-text)]"
          >
            {errorMessage}
          </p>
        ) : description ? (
          <p
            id={descriptionId}
            className="m-0 text-footnote text-label-secondary"
          >
            {description}
          </p>
        ) : null}
      </div>
    );
  },
);

export default ColorField;
