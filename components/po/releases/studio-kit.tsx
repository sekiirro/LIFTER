'use client';

/* Small form pieces shared by the Changelog Studio and Tour Builder (P10). */
import { ImagePlus } from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import type { Bilingual } from '../../../lib/platform-owner/releases';
import { cn } from '../../../lib/utils';
import { TextField } from '../../ds/TextField';

export function TextArea({
  label,
  hint,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-subheadline text-label-secondary">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        className="rs-area"
        aria-describedby={hint ? `${id}-h` : undefined}
        {...props}
      />
      {hint ? (
        <p id={`${id}-h`} className="m-0 text-footnote text-label-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** English + Arabic pair; the Arabic field types right-to-left. */
export function BilingualField({
  value,
  onChange,
  labels,
  multiline = false,
  hint,
}: {
  value: Bilingual;
  onChange: (next: Bilingual) => void;
  labels: [string, string];
  multiline?: boolean;
  hint?: string;
}) {
  const Field = multiline ? TextArea : null;
  return (
    <div className="rs-pair">
      {Field ? (
        <>
          <Field
            label={labels[0]}
            dir="ltr"
            lang="en"
            value={value.en}
            onChange={(e) => onChange({ ...value, en: e.target.value })}
          />
          <Field
            label={labels[1]}
            dir="rtl"
            lang="ar"
            value={value.ar}
            hint={hint}
            onChange={(e) => onChange({ ...value, ar: e.target.value })}
          />
        </>
      ) : (
        <>
          <TextField
            size="md"
            label={labels[0]}
            dir="ltr"
            lang="en"
            value={value.en}
            onChange={(e) => onChange({ ...value, en: e.target.value })}
          />
          <TextField
            size="md"
            label={labels[1]}
            dir="rtl"
            lang="ar"
            value={value.ar}
            hint={hint}
            onChange={(e) => onChange({ ...value, ar: e.target.value })}
          />
        </>
      )}
    </div>
  );
}

export function IconButton({
  label,
  onClick,
  disabled,
  children,
  tone,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
  tone?: 'danger';
}) {
  return (
    <button
      type="button"
      className="rs-icon"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      data-tone={tone}
    >
      {children}
    </button>
  );
}

const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/**
 * Pick an image from this device. Until media storage exists (PO-BG-14) the file is kept as a
 * data URL inside the draft; the backend replaces it with a validated stored asset.
 */
export function MediaInput({
  label,
  value,
  onChange,
  chooseLabel,
  replaceLabel,
  removeLabel,
  tooBig,
}: {
  label: string;
  value: string;
  onChange: (src: string) => void;
  chooseLabel: string;
  replaceLabel: string;
  removeLabel: string;
  tooBig: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!TYPES.includes(file.type) || file.size > MAX_BYTES)
      return setError(true);
    setError(false);
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' && onChange(reader.result);
    reader.readAsDataURL(file);
  };
  return (
    <div className="grid gap-1.5">
      <span className="text-subheadline text-label-secondary">{label}</span>
      <div className="rs-media" data-empty={value ? undefined : ''}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- local draft media
          <img src={value} alt="" />
        ) : (
          <ImagePlus size={20} aria-hidden />
        )}
        <div className="rs-media-actions">
          <button
            type="button"
            className="rs-chip"
            onClick={() => input.current?.click()}
          >
            {value ? replaceLabel : chooseLabel}
          </button>
          {value ? (
            <button
              type="button"
              className="rs-chip"
              onClick={() => onChange('')}
            >
              {removeLabel}
            </button>
          ) : null}
        </div>
        <input
          ref={input}
          type="file"
          accept={TYPES.join(',')}
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {error ? (
        <p className="m-0 text-footnote text-red-text" role="alert">
          {tooBig}
        </p>
      ) : null}
    </div>
  );
}

/** Multi-select chips (portals). */
export function ChipToggles<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset className="rs-fieldset">
      <legend className="text-subheadline text-label-secondary">{label}</legend>
      <div className="rs-chips">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              className="rs-chip"
              aria-pressed={on}
              onClick={() =>
                onChange(
                  on ? value.filter((v) => v !== o.value) : [...value, o.value],
                )
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
