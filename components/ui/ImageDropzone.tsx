'use client';

/*
 * C60 joyco file-dropzone (21st 19201), Commit B. Upstream: components/vendor/joyco__file-dropzone/commit-a/upstream/component.tsx
 * Kept: dashed rounded drop area with data-dragging highlight, visually hidden file input inside it, icon disc + title +
 * constraint line + outline "Select" button when empty, single-file mode shows the preview inside the same area with a round
 * remove button, error line below with role=alert and an alert icon.
 * Deltas: components/vendor/joyco__file-dropzone/DELTA-P18W.md (hook replaced by handlers, controlled by the upload state machine).
 */
import { AlertCircle, ImageIcon, Upload, X } from 'lucide-react';
import Image from 'next/image';
import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../lib/utils';

export type ImageDropzoneCopy = {
  title: string;
  dropActive: string;
  select: string;
  replace: string;
  remove: string;
  busy: string;
  empty: string;
};

export function ImageDropzone({
  label,
  guidance,
  thumbnailUrl,
  aspect,
  imageWidth,
  imageHeight,
  accept = 'image/png,image/webp',
  busy,
  busyLabel,
  disabled,
  errorMessage,
  statusText,
  copy,
  onFile,
  onRemove,
  inputRef,
  actions,
  dataRole,
}: {
  label: string;
  guidance: ReactNode;
  thumbnailUrl: string | null;
  /** CSS aspect-ratio of the preview area, e.g. "1 / 1" (logo) or "2 / 1" (banner). */
  aspect: string;
  imageWidth: number;
  imageHeight: number;
  accept?: string;
  busy: boolean;
  busyLabel: string;
  disabled: boolean;
  errorMessage: string | null;
  statusText?: string | null;
  copy: ImageDropzoneCopy;
  onFile: (file: File) => void;
  onRemove: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  actions?: ReactNode;
  dataRole?: string;
}) {
  const localRef = useRef<HTMLInputElement>(null);
  const fileInput = inputRef ?? localRef;
  const [dragging, setDragging] = useState(false);
  const inactive = disabled || busy;

  function openDialog() {
    if (!inactive) fileInput.current?.click();
  }
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) onFile(file);
  }
  function over(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!inactive) setDragging(true);
  }
  function leave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file && !inactive) onFile(file);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2" data-dropzone={dataRole}>
      <div
        data-dragging={dragging || undefined}
        data-busy={busy || undefined}
        onDragEnter={over}
        onDragOver={over}
        onDragLeave={leave}
        onDrop={drop}
        aria-busy={busy || undefined}
        style={{ aspectRatio: aspect }}
        className={cn(
          'relative flex w-full min-w-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-separator-opaque p-3 transition-colors continuous',
          'has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-[var(--ring)]',
          'data-[dragging=true]:border-[var(--tint)] data-[dragging=true]:bg-fill-quaternary',
          'min-h-32 max-h-56',
          disabled && 'opacity-60',
        )}
      >
        <input
          ref={fileInput}
          type="file"
          accept={accept}
          className="sr-only"
          style={{ minBlockSize: '0px' }}
          aria-label={label}
          disabled={inactive}
          onChange={pick}
          data-upload-file-input={dataRole}
        />
        {thumbnailUrl ? (
          <>
            <Image
              src={thumbnailUrl}
              alt=""
              unoptimized
              width={imageWidth}
              height={imageHeight}
              className="max-h-full max-w-full rounded-md object-contain"
              data-upload-thumbnail={dataRole}
            />
            {!inactive ? (
              <button
                type="button"
                aria-label={copy.remove}
                onClick={onRemove}
                className="absolute end-3 top-3 flex size-11 cursor-pointer items-center justify-center rounded-full bg-[var(--overlay)] text-on-color outline-offset-2 transition-transform active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : (
          <div className="flex flex-col items-center gap-1 px-2 text-center">
            <span
              aria-hidden="true"
              className="mb-1 flex size-11 items-center justify-center rounded-full bg-fill-tertiary text-label-secondary"
            >
              <ImageIcon className="size-5" />
            </span>
            <p className="m-0 text-subheadline font-medium text-label">
              {dragging ? copy.dropActive : copy.title}
            </p>
            <p className="m-0 max-w-prose text-footnote text-label-secondary">
              {guidance}
            </p>
          </div>
        )}
        {busy ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--overlay)] text-subheadline font-medium text-on-color">
            {busyLabel}
          </div>
        ) : null}
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={openDialog}
          disabled={inactive}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-fill-tertiary px-4 text-subheadline font-medium text-label outline-offset-2 transition-[background-color,transform] hover:bg-fill-secondary active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload className="size-4 text-label-secondary" aria-hidden="true" />
          {thumbnailUrl ? copy.replace : copy.select}
        </button>
        {actions}
      </div>
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-upload-status={dataRole}
        className="m-0 text-footnote text-label-secondary empty:hidden"
      >
        {statusText}
      </p>
      {errorMessage ? (
        <p
          role="alert"
          className="m-0 flex items-start gap-1.5 text-footnote text-[var(--sys-red-text)]"
        >
          <AlertCircle
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </p>
      ) : null}
    </div>
  );
}
