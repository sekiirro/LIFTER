'use client';

/*
 * P18W logo / banner slot. Drives C60 ImageDropzone with the existing F14b upload state machine
 * (reduceUploadCardState, validateBrandingUploadFile) and server actions: behaviour unchanged.
 * Selecting a file uploads it to the CURRENT draft (never publishes); banner needs the identity-only confirmation;
 * remove asks C34 for confirmation; stale revision offers a reload; a successful result reports the new draft revision.
 */
import { Check } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import type {
  BrandingAssetActionResult,
  BrandingAssetRole,
  RemoveBrandingAsset,
  UploadBrandingAsset,
} from '../../lib/branding/client-contract';
import { validateBrandingUploadFile } from '../../lib/branding/client-image-validation';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  removeBrandingAsset,
  uploadBrandingAsset,
} from '../../app/(dashboard)/branding/upload-actions';
import { cn } from '../../lib/utils';
import { Button } from '../ds/Button';
import { AlertDialog } from '../ui/AlertDialog';
import { Bidi } from '../ui/Bidi';
import { ImageDropzone } from '../ui/ImageDropzone';
import {
  brandingUploadErrorMessage,
  canStartBrandingUpload,
  initialUploadCardState,
  reduceUploadCardState,
} from '../ui/UploadCard';

export function BrandAssetSlot({
  locale,
  role,
  workspaceId,
  expectedRevision,
  thumbnailUrl,
  disabledReason,
  onResult,
  onPendingChange,
  onReloadDraft,
  uploadAction = uploadBrandingAsset,
  removeAction = removeBrandingAsset,
}: {
  locale: Locale;
  role: BrandingAssetRole;
  workspaceId: string;
  expectedRevision: number;
  thumbnailUrl: string | null;
  disabledReason: string | null;
  onResult: (result: BrandingAssetActionResult) => void;
  onPendingChange: (pending: boolean) => void;
  onReloadDraft: () => void;
  uploadAction?: UploadBrandingAsset;
  removeAction?: RemoveBrandingAsset;
}) {
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [state, dispatch] = useReducer(
    reduceUploadCardState,
    thumbnailUrl,
    initialUploadCardState,
  );
  const [confirmed, setConfirmed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const confirmId = useId();
  const previous = useRef(state.status);

  const label =
    m[role === 'logo' ? 'branding.logoLabel' : 'branding.bannerLabel'];
  const guidance =
    m[
      role === 'logo'
        ? 'branding.logoUploadGuidance'
        : 'branding.bannerUploadGuidance'
    ];
  const busy = state.status === 'uploading';

  useEffect(() => {
    const was = previous.current;
    previous.current = state.status;
    if (
      (state.status === 'error' || state.status === 'interrupted') &&
      was === 'uploading'
    )
      retryRef.current?.focus();
  }, [state.status]);

  async function upload(file: File, ok = confirmed) {
    dispatch({ type: 'start-upload' });
    onPendingChange(true);
    let result: BrandingAssetActionResult;
    try {
      result = await uploadAction({
        workspaceId,
        expectedRevision,
        assetRole: role,
        file,
        identityOnlyConfirmed: ok,
      });
    } catch {
      result = { ok: false, code: 'interrupted' };
    }
    /* What was confirmed is this banner. The next one is asked about again. */
    if (result.ok) setConfirmed(false);
    dispatch({ type: 'result', result });
    onResult(result);
    onPendingChange(false);
  }

  async function remove() {
    dispatch({ type: 'start-remove' });
    onPendingChange(true);
    let result: BrandingAssetActionResult;
    try {
      result = await removeAction({
        workspaceId,
        expectedRevision,
        assetRole: role,
      });
    } catch {
      result = { ok: false, code: 'interrupted' };
    }
    dispatch({ type: 'result', result });
    onResult(result);
    onPendingChange(false);
  }

  function onFile(file: File) {
    if (state.pendingAction) return;
    const rejected = validateBrandingUploadFile(file, role);
    if (rejected) {
      dispatch({ type: 'client-rejected', code: rejected });
      onResult({ ok: false, code: rejected });
      return;
    }
    dispatch({ type: 'select', file });
    if (!canStartBrandingUpload(role, confirmed)) {
      dispatch({ type: 'identity-required' });
      return;
    }
    void upload(file);
  }

  function onConfirm(next: boolean) {
    setConfirmed(next);
    if (next && state.selectedFile && !state.pendingAction)
      void upload(state.selectedFile, true);
  }

  const errorMessage =
    state.errorKind === 'identity'
      ? m['branding.identityOnlyRequired']
      : state.status === 'stale'
        ? m['branding.staleRevision']
        : state.errorCode
          ? brandingUploadErrorMessage(state.errorCode, m)
          : null;
  const canRetry =
    (state.status === 'error' && state.errorKind === 'server') ||
    state.status === 'interrupted';
  const statusText = busy
    ? state.pendingAction === 'remove'
      ? m['branding.removingImage']
      : m['branding.uploadingImage']
    : state.status === 'attached'
      ? m['branding.imageAttached']
      : state.status === 'idle' &&
          state.lastAction === 'remove' &&
          !state.errorCode
        ? m['branding.imageRemoved']
        : disabledReason;

  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      data-upload-card={role}
      data-upload-state={disabledReason ? 'disabled' : state.status}
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="m-0 text-headline text-label">{label}</h3>
        {role === 'banner' ? (
          <p className="m-0 text-footnote text-label-secondary">
            <Bidi dir={dir}>{m['branding.bannerSizeHint']}</Bidi>
          </p>
        ) : null}
      </div>
      <ImageDropzone
        label={label}
        dataRole={role}
        guidance={<Bidi dir={dir}>{guidance}</Bidi>}
        thumbnailUrl={state.thumbnailUrl}
        aspect={role === 'logo' ? '4 / 1' : '3 / 1'}
        imageWidth={role === 'logo' ? 2048 : 4096}
        imageHeight={role === 'logo' ? 2048 : 2048}
        busy={busy}
        busyLabel={statusText ?? ''}
        disabled={Boolean(disabledReason) || state.status === 'stale'}
        errorMessage={errorMessage}
        statusText={busy ? null : statusText}
        inputRef={fileInput}
        onFile={onFile}
        onRemove={() => setRemoving(true)}
        copy={{
          title: m['s93.set.dropTitle'],
          dropActive: m['s93.set.dropActive'],
          select: m['branding.chooseImage'],
          replace: m['branding.replaceImage'],
          remove: m['branding.removeImage'],
          busy: m['branding.uploadingImage'],
          empty: m['s93.set.noImage'],
        }}
        actions={
          <>
            {canRetry ? (
              <Button
                ref={retryRef}
                variant="gray"
                size="lg"
                className="max-lg:min-h-11"
                onClick={() => {
                  if (state.lastAction === 'remove') void remove();
                  else if (state.selectedFile) void upload(state.selectedFile);
                }}
                disabled={state.lastAction === 'upload' && !state.selectedFile}
              >
                {state.lastAction === 'remove'
                  ? m['branding.retryRemove']
                  : m['branding.retryImage']}
              </Button>
            ) : null}
            {state.status === 'stale' ? (
              <Button
                variant="gray"
                size="lg"
                className="max-lg:min-h-11"
                onClick={onReloadDraft}
              >
                {m['branding.reloadDraft']}
              </Button>
            ) : null}
          </>
        }
      />
      {role === 'banner' ? (
        <div className="flex items-start gap-3">
          <span className="relative inline-flex size-11 shrink-0 items-center justify-center lg:mt-0.5 lg:size-5">
            <input
              id={confirmId}
              type="checkbox"
              checked={confirmed}
              onChange={(event) => onConfirm(event.currentTarget.checked)}
              disabled={Boolean(disabledReason) || state.status === 'stale'}
              aria-required="true"
              aria-describedby={`${confirmId}-hint`}
              className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed lg:static lg:size-5 lg:opacity-100 lg:accent-[var(--tint-fill)]"
            />
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none flex size-5 items-center justify-center rounded border transition-colors lg:hidden',
                'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]',
                'peer-disabled:opacity-50',
                confirmed
                  ? 'border-[var(--tint-fill)] bg-[var(--tint-fill)] text-on-tint'
                  : 'border-separator-opaque bg-grouped-secondary',
              )}
            >
              {confirmed ? <Check className="size-3.5 stroke-[2.5]" /> : null}
            </span>
          </span>
          <div className="min-w-0 pt-2 lg:pt-0">
            <label htmlFor={confirmId} className="text-subheadline text-label">
              {m['branding.identityOnlyConfirm']}
            </label>
            <p
              id={`${confirmId}-hint`}
              className="m-0 text-footnote text-label-secondary"
            >
              {m['branding.identityOnlyRequired']}
            </p>
          </div>
        </div>
      ) : null}
      <AlertDialog
        open={removing}
        onOpenChange={setRemoving}
        title={m['s93.set.removeTitle']}
        description={m['s93.set.removeBody']}
        confirmLabel={m['branding.removeImage']}
        cancelLabel={m['dialog.cancel']}
        onConfirm={() => {
          setRemoving(false);
          void remove();
        }}
      />
    </div>
  );
}
