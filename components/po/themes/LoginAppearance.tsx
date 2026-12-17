'use client';

/*
 * Login appearance (P6-4, prompt3 §17). Two built-in styles only — brand smoke or coach photo —
 * previewed in the workspace's colour, light/dark × desktop/phone. No user shader or script can be
 * supplied. The login page is the only surface that changes. Saving waits for PO-BG-06 (secure
 * workspace resolution before sign-in, no account enumeration).
 */
import { ImageUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '../../ds/Button';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { useShellCopy } from '../../shell/wo/hooks';
import { deriveBrand } from '../../../lib/design/color';
import { poCopy } from '../../../lib/platform-owner/copy';
import {
  ASSET_LIMITS,
  type LoginStyle,
} from '../../../lib/platform-owner/themes';
import {
  publishWorkspaceLoginAction,
  resetWorkspaceLoginAction,
  saveWorkspaceLoginAction,
} from '../../../app/(app)/(gated)/studio/themes/actions';
import { uploadThemeAssetAction } from '../../../app/(app)/(gated)/studio/themes/assets.actions';
import type { ThemeAssetDraft } from '../../../lib/platform-owner/themes';

export function LoginAppearance({
  workspaceId,
  color,
  workspaceName,
  entryToken,
  initialStyle = 'smoke',
  initialRevision = 0,
  coachAsset,
  preview = false,
}: {
  workspaceId: string;
  color: string;
  workspaceName: string;
  entryToken?: string;
  initialStyle?: LoginStyle;
  initialRevision?: number;
  coachAsset?: ThemeAssetDraft;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const [style, setStyle] = useState<LoginStyle>(initialStyle);
  const [revision, setRevision] = useState(initialRevision);
  const [mode, setMode] = useState<'light' | 'dark'>('dark');
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [photo, setPhoto] = useState<string | null>(null);
  const [focus, setFocus] = useState(50);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'publish' | 'upload' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);
  const brand = deriveBrand(color)[mode];

  return (
    <div className="grid gap-6">
      <p className="m-0 max-w-[68ch] text-subheadline text-label-secondary">
        {t.lgLead}
      </p>
      {message ? (
        <p className="m-0 text-footnote text-label-secondary" role="status">
          {message}
        </p>
      ) : null}
      {entryToken ? (
        <a
          className="text-footnote text-label-secondary"
          dir="ltr"
          href={`/login?entry=${encodeURIComponent(entryToken)}`}
        >{`/login?entry=${encodeURIComponent(entryToken)}`}</a>
      ) : null}
      <div className="po-th-layout">
        <div className="po-th-controls">
          <fieldset className="po-lg-options">
            <legend className="po-cc-eyebrow">{t.lgStyle}</legend>
            {(
              [
                ['smoke', t.lgSmoke, t.lgSmokeBody],
                ['coach', t.lgCoach, t.lgCoachBody],
              ] as const
            ).map(([value, title, body]) => (
              <label
                key={value}
                className="po-lg-option"
                data-checked={style === value || undefined}
              >
                <input
                  type="radio"
                  name="po-login-style"
                  value={value}
                  checked={style === value}
                  onChange={() => {
                    setStyle(value);
                    setMessage(null);
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-body text-label">{title}</span>
                  <span className="block text-footnote text-label-secondary">
                    {body}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          {style === 'coach' ? (
            <div className="grid gap-3">
              <span className="text-subheadline text-label">{t.lgPhoto}</span>
              <input
                ref={input}
                type="file"
                accept={ASSET_LIMITS.types.join(',')}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  if (
                    !(ASSET_LIMITS.types as readonly string[]).includes(
                      file.type,
                    )
                  )
                    return setError(t.asWrongType);
                  if (file.size > ASSET_LIMITS.maxBytes)
                    return setError(t.asTooBig);
                  setError(null);
                  const local = URL.createObjectURL(file);
                  setPhoto(local);
                  if (!preview) {
                    setBusy('upload');
                    void uploadThemeAssetAction({
                      workspaceId,
                      slotId: 'login-coach',
                      file,
                    })
                      .then((result) => {
                        if (!result.ok)
                          setError(
                            result.code === 'too_large'
                              ? t.asTooBig
                              : t.thError,
                          );
                        else router.refresh();
                      })
                      .catch(() => setError(t.thError))
                      .finally(() => setBusy(null));
                  }
                }}
              />
              <Button
                variant="gray"
                size="md"
                className="justify-self-start"
                onClick={() => input.current?.click()}
              >
                <ImageUp size={16} aria-hidden />
                {t.asUpload}
              </Button>
              {photo ? (
                <label className="po-as-range">
                  <span>{t.asPosition}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={focus}
                    onChange={(event) => setFocus(Number(event.target.value))}
                  />
                </label>
              ) : null}
              {error ? (
                <p className="m-0 text-footnote text-red-text" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="m-0 text-footnote text-label-secondary">{t.lgSecure}</p>
        </div>
        <section className="po-th-stage" aria-label={t.thPreview}>
          <div className="po-th-stage-head">
            <h2 className="m-0 text-headline text-label">{t.thPreview}</h2>
            <div className="flex flex-wrap gap-2">
              <SegmentedControl<'light' | 'dark'>
                aria-label={t.thAppearanceMode}
                size="sm"
                value={mode}
                onValueChange={setMode}
                segments={[
                  { value: 'light', label: t.thLight },
                  { value: 'dark', label: t.thDark },
                ]}
              />
              <SegmentedControl<'desktop' | 'phone'>
                aria-label={t.thDevice}
                size="sm"
                value={device}
                onValueChange={setDevice}
                segments={[
                  { value: 'desktop', label: t.thDesktop },
                  { value: 'phone', label: t.thPhone },
                ]}
              />
            </div>
          </div>
          <div className="po-th-canvas" data-device={device}>
            <div
              className="po-lg"
              data-scope-theme={mode}
              data-device={device}
              dir={dir}
              aria-hidden
              style={
                {
                  '--pv-fill': brand.fill,
                  '--pv-on-fill': brand.onFill,
                } as CSSProperties
              }
            >
              <div className="po-lg-art" data-style={style}>
                {style === 'coach' && (photo || coachAsset) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local draft object URL
                  <img
                    src={
                      photo ??
                      `/api/workspace-theme/asset?workspace=${encodeURIComponent(workspaceId)}&slot=login-coach&draft=1&v=${coachAsset?.revision ?? 0}`
                    }
                    alt=""
                    style={{ objectPosition: `50% ${focus}%` }}
                  />
                ) : style === 'coach' ? (
                  <span className="po-lg-placeholder">
                    <ImageUp size={22} />
                  </span>
                ) : (
                  <span className="po-lg-smoke" />
                )}
              </div>
              <div className="po-lg-form">
                <p className="po-lg-ws">
                  <bdi>{workspaceName}</bdi>
                </p>
                <p className="po-lg-title">{t.lgWelcome}</p>
                <span className="po-lg-field">{t.lgEmail}</span>
                <span className="po-lg-field">{t.lgPassword}</span>
                <span className="po-lg-btn">{t.lgSignIn}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="gray"
          disabled={busy !== null}
          onClick={() => {
            if (preview) {
              setStyle('smoke');
              setMessage(t.stPreviewSaved);
              return;
            }
            setBusy('publish');
            void resetWorkspaceLoginAction(workspaceId)
              .then((result) => {
                if (!result.ok) {
                  setMessage(t.thError);
                  return;
                }
                setStyle('smoke');
                setRevision(result.revision);
                setMessage(t.asReset);
                router.refresh();
              })
              .catch(() => setMessage(t.thError))
              .finally(() => setBusy(null));
          }}
        >
          {t.asReset}
        </Button>
        <Button
          variant="gray"
          disabled={busy !== null}
          aria-busy={busy === 'save' || undefined}
          onClick={() => {
            if (preview) {
              setMessage(t.stPreviewSaved);
              return;
            }
            setBusy('save');
            void saveWorkspaceLoginAction({
              workspaceId,
              expectedRevision: revision,
              style,
            })
              .then((result) => {
                if (!result.ok) {
                  setMessage(t.thError);
                  return;
                }
                setRevision(result.revision);
                setMessage(t.thDraftSaved);
                router.refresh();
              })
              .catch(() => setMessage(t.thError))
              .finally(() => setBusy(null));
          }}
        >
          {t.thSaveDraft}
        </Button>
        <Button
          disabled={busy !== null}
          aria-busy={busy === 'publish' || undefined}
          onClick={() => {
            if (preview) {
              setMessage(t.stPreviewSaved);
              return;
            }
            setBusy('publish');
            void publishWorkspaceLoginAction(workspaceId)
              .then((result) => {
                setMessage(result.ok ? t.thPublishedOk : t.thError);
                if (result.ok) router.refresh();
              })
              .catch(() => setMessage(t.thError))
              .finally(() => setBusy(null));
          }}
        >
          {t.thPublish}
        </Button>
      </div>
    </div>
  );
}
