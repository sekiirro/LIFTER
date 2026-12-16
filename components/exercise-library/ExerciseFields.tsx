'use client';

/* Shared form primitives for the exercise create form and the workspace customization panel (P17W). Canonical Apple tokens only. */
import { useId, type ReactNode, type TextareaHTMLAttributes } from 'react';
import type { ExerciseEditorErrorCode } from '../../lib/catalog/exercise-editor';
import type { ExerciseRepsMode } from '../../lib/catalog/exercise-editor';
import { getMessages } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { SegmentedControl } from '../ds/SegmentedControl';
import { TextField } from '../ds/TextField';

type Messages = ReturnType<typeof getMessages>;

const ERROR_KEYS: Record<ExerciseEditorErrorCode, keyof Messages> = {
  required: 'catalog.editorErrorRequired',
  positive_integer: 'catalog.editorErrorPositiveInteger',
  integer_range: 'catalog.editorErrorIntegerRange',
  range_order: 'catalog.editorErrorRangeOrder',
  invalid_choice: 'catalog.editorErrorChoice',
  too_many_alternatives: 'catalog.editorErrorTooManyAlternatives',
  text_too_long: 'catalog.editorErrorTextTooLong',
  description_too_long: 'catalog.editorErrorDescriptionTooLong',
  notes_too_long: 'catalog.editorErrorDescriptionTooLong',
  invalid_video_url: 'catalog.videoVariationInvalidUrl',
  duplicate_alternative: 'catalog.editorErrorDuplicateAlternative',
  self_alternative: 'catalog.editorErrorSelfAlternative',
};

export function errorMessage(
  code: ExerciseEditorErrorCode | undefined,
  m: Messages,
): string | undefined {
  return code ? m[ERROR_KEYS[code]] : undefined;
}

/** Flat fieldset section: headline + hint, no card. */
export function FormSection({
  title,
  hint,
  aside,
  children,
}: {
  title: string;
  hint?: string;
  /** Trailing header slot (e.g. source badge + reset). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
      <legend className="float-start mb-0 w-full p-0">
        <span className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <span className="grid min-w-0 gap-0.5">
            <span className="block text-headline text-label">{title}</span>
            {hint ? (
              <span className="block text-footnote font-normal text-label-secondary">
                {hint}
              </span>
            ) : null}
          </span>
          {aside}
        </span>
      </legend>
      <div className="clear-both grid min-w-0 gap-3 pt-2 [&_button]:scroll-mb-28 [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28">
        {children}
      </div>
    </fieldset>
  );
}

/** Multi-line field styled like ds TextField (label above, quiet fill, tint focus ring, hint/error linked). */
export function TextArea({
  label,
  hint,
  error,
  className,
  id,
  rows = 4,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
}) {
  const auto = useId();
  const fieldId = id ?? auto;
  const noteId = `${fieldId}-note`;
  const note = error ?? hint;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label
        htmlFor={fieldId}
        className="text-subheadline text-label-secondary"
      >
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        data-invalid={error ? '' : undefined}
        className="min-h-24 w-full resize-y rounded-lg bg-fill-quaternary px-3 py-2.5 text-body text-label outline-offset-0 transition-colors placeholder:text-label-secondary focus:bg-fill-tertiary focus:outline-2 focus:outline-[var(--ring)] data-[invalid]:outline-2 data-[invalid]:outline-[var(--sys-red)] disabled:opacity-40"
        {...props}
      />
      {note ? (
        <p
          id={noteId}
          role={error ? 'alert' : undefined}
          className={cn(
            'm-0 text-footnote',
            error ? 'text-red-text' : 'text-label-secondary',
          )}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}

export type RepsFields = {
  repsMode: ExerciseRepsMode;
  repsValue: string;
  repsMin: string;
  repsMax: string;
};

/** Reps: Fixed | Range switch + the matching number inputs (1..100). */
export function RepsInputs({
  m,
  ids,
  value,
  errors,
  onChange,
  disabled,
}: {
  m: Messages;
  ids: { value: string; min: string; max: string };
  value: RepsFields;
  errors: { value?: string; min?: string; max?: string };
  onChange: (patch: Partial<RepsFields>) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3">
      <div
        className={cn(
          'grid gap-1.5',
          disabled && 'pointer-events-none opacity-40',
        )}
      >
        <span className="text-subheadline text-label-secondary">
          {m['catalog.editorReps']}
        </span>
        <SegmentedControl<ExerciseRepsMode>
          aria-label={m['catalog.editorReps']}
          value={value.repsMode}
          onValueChange={(repsMode) => onChange({ repsMode })}
          segments={[
            { value: 'fixed', label: m['catalog.editorRepsFixed'] },
            { value: 'range', label: m['catalog.editorRepsRange'] },
          ]}
        />
      </div>
      {value.repsMode === 'fixed' ? (
        <TextField
          id={ids.value}
          label={m['catalog.editorRepsFixedValue']}
          inputMode="numeric"
          dir="ltr"
          value={value.repsValue}
          disabled={disabled}
          error={errors.value}
          className="max-w-48"
          onChange={(event) =>
            onChange({ repsValue: event.currentTarget.value })
          }
        />
      ) : (
        <div className="grid max-w-md grid-cols-2 gap-3">
          <TextField
            id={ids.min}
            label={m['catalog.editorRepsMin']}
            inputMode="numeric"
            dir="ltr"
            value={value.repsMin}
            disabled={disabled}
            error={errors.min}
            onChange={(event) =>
              onChange({ repsMin: event.currentTarget.value })
            }
          />
          <TextField
            id={ids.max}
            label={m['catalog.editorRepsMax']}
            inputMode="numeric"
            dir="ltr"
            value={value.repsMax}
            disabled={disabled}
            error={errors.max}
            onChange={(event) =>
              onChange({ repsMax: event.currentTarget.value })
            }
          />
        </div>
      )}
    </div>
  );
}
