'use client';

/*
 * Theme editor (P6-2, prompt3 §15). Preset gallery (designlang-extracted or LIFTER-original, each
 * with provenance), brand colour field, preview-only corners/background (PO-BG-03), protected
 * semantic tokens, live preview matrix (light/dark × desktop/phone), and REAL draft/publish of the
 * brand colour through the F14 branding actions and token choices through PO-BG-03 RPCs.
 */
import { Check, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  publishBrandingDraftAction,
  saveBrandingDraftAction,
} from '../../../app/(dashboard)/branding/actions';
import {
  publishWorkspaceThemeAction,
  resetWorkspaceThemeAction,
  saveWorkspaceThemeAction,
} from '../../../app/(app)/(gated)/studio/themes/actions';
import { Button } from '../../ds/Button';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { ColorField, normalizeHex } from '../../ui/ColorField';
import { useShellCopy } from '../../shell/wo/hooks';
import { deriveBrand } from '../../../lib/design/color';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import {
  PROTECTED_TOKENS,
  THEME_PRESETS,
  type CornerStyle,
  type ProtectedToken,
  type SurfaceTone,
} from '../../../lib/platform-owner/themes';
import { ThemePreview } from './ThemePreview';

export type ThemeDraft = {
  revision: number;
  brandingRevision: number;
  presetId: string;
  nameAr: string;
  nameEn: string;
  color: string;
  corners: CornerStyle;
  surface: SurfaceTone;
  bannerAltAr: string;
  bannerAltEn: string;
};

const PROTECTED: Record<
  ProtectedToken,
  { label: keyof PoCopy; swatch: string }
> = {
  success: { label: 'thProtSuccess', swatch: 'var(--sys-green)' },
  warning: { label: 'thProtWarning', swatch: 'var(--sys-orange)' },
  danger: { label: 'thProtDanger', swatch: 'var(--sys-red)' },
  labels: { label: 'thProtLabels', swatch: 'var(--label)' },
  focus: { label: 'thProtFocus', swatch: 'var(--tint)' },
};

export function ThemeEditor({
  workspaceId,
  draft,
  live,
  preview,
}: {
  workspaceId: string;
  draft: ThemeDraft;
  live: {
    revision: number;
    color: string;
    corners: CornerStyle;
    surface: SurfaceTone;
  } | null;
  preview: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const [revision, setRevision] = useState(draft.revision);
  const [brandingRevision, setBrandingRevision] = useState(
    draft.brandingRevision,
  );
  const [presetId, setPresetId] = useState(draft.presetId);
  const [savedColor, setSavedColor] = useState(draft.color.toUpperCase());
  const [color, setColor] = useState(draft.color.toUpperCase());
  const [savedCorners, setSavedCorners] = useState(draft.corners);
  const [savedSurface, setSavedSurface] = useState(draft.surface);
  const [corners, setCorners] = useState<CornerStyle>(draft.corners);
  const [surface, setSurface] = useState<SurfaceTone>(draft.surface);
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [busy, setBusy] = useState<'save' | 'publish' | null>(null);
  const [message, setMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const valid = normalizeHex(color) !== null;
  const dirty = valid && normalizeHex(color) !== normalizeHex(savedColor);
  const themeDirty =
    dirty || corners !== savedCorners || surface !== savedSurface;
  const adjusted = valid && deriveBrand(normalizeHex(color)!).adjusted;
  const liveDiffers =
    !live ||
    normalizeHex(live.color) !== normalizeHex(savedColor) ||
    live.corners !== corners ||
    live.surface !== surface;

  const errorText = (code: string) =>
    code === 'stale'
      ? t.thStale
      : code.startsWith('invalid')
        ? t.thInvalid
        : t.thError;

  async function save(): Promise<number | null> {
    const hex = normalizeHex(color);
    if (!hex) {
      setMessage({ tone: 'error', text: t.thInvalid });
      return null;
    }
    if (preview) {
      setSavedColor(hex);
      setMessage({ tone: 'ok', text: t.stPreviewSaved });
      return revision;
    }
    const result = await saveBrandingDraftAction({
      workspaceId,
      expectedRevision: brandingRevision,
      nameAr: draft.nameAr,
      nameEn: draft.nameEn,
      color: hex,
      bannerAltAr: draft.bannerAltAr,
      bannerAltEn: draft.bannerAltEn,
    });
    if (!result.ok) {
      setMessage({ tone: 'error', text: errorText(result.code) });
      return null;
    }
    const matchingPreset = THEME_PRESETS.find(
      (preset) => normalizeHex(preset.color) === hex,
    );
    const themeResult = await saveWorkspaceThemeAction({
      workspaceId,
      expectedRevision: revision,
      presetId: matchingPreset?.id ?? 'custom',
      color: hex,
      cornerStyle:
        corners === 'compact'
          ? 'tight'
          : corners === 'rounded'
            ? 'soft'
            : 'standard',
      backgroundTone: surface,
    });
    if (!themeResult.ok) {
      setMessage({ tone: 'error', text: errorText(themeResult.code) });
      return null;
    }
    setRevision(themeResult.revision);
    setBrandingRevision(result.revision);
    setPresetId(matchingPreset?.id ?? 'custom');
    setSavedColor(hex);
    setSavedCorners(corners);
    setSavedSurface(surface);
    return themeResult.revision;
  }

  async function onSave() {
    setBusy('save');
    setMessage(null);
    try {
      const rev = await save();
      if (rev !== null && !preview) {
        setMessage({ tone: 'ok', text: t.thDraftSaved });
        router.refresh();
      }
    } catch {
      setMessage({ tone: 'error', text: t.thError });
    } finally {
      setBusy(null);
    }
  }

  async function onPublish() {
    setBusy('publish');
    setMessage(null);
    try {
      const rev = themeDirty ? await save() : revision;
      if (rev === null) return;
      if (preview) {
        setMessage({ tone: 'ok', text: t.stPreviewSaved });
        return;
      }
      const result = await publishBrandingDraftAction({
        workspaceId,
        expectedRevision: themeDirty ? brandingRevision + 1 : brandingRevision,
      });
      if (!result.ok) {
        setMessage({ tone: 'error', text: errorText(result.code) });
        return;
      }
      const themeResult = await publishWorkspaceThemeAction(
        workspaceId,
        revision,
      );
      if (!themeResult.ok) {
        setMessage({ tone: 'error', text: errorText(themeResult.code) });
        return;
      }
      setMessage({ tone: 'ok', text: t.thPublishedOk });
      router.refresh();
    } catch {
      setMessage({ tone: 'error', text: t.thError });
    } finally {
      setBusy(null);
    }
  }

  const activePreset = THEME_PRESETS.find(
    (preset) =>
      preset.id === presetId &&
      normalizeHex(preset.color) === normalizeHex(color),
  );
  const mascot = '/client-portal/mascot-320.webp';

  async function onReset() {
    setBusy('publish');
    setMessage(null);
    try {
      if (preview) {
        setColor('#0071E3');
        setSavedColor('#0071E3');
        setPresetId('lifter');
        setCorners('standard');
        setSavedCorners('standard');
        setSurface('neutral');
        setSavedSurface('neutral');
        setMessage({ tone: 'ok', text: t.stPreviewSaved });
        return;
      }
      const result = await resetWorkspaceThemeAction(workspaceId);
      if (!result.ok) {
        setMessage({ tone: 'error', text: errorText(result.code) });
        return;
      }
      setRevision(result.revision);
      setColor('#0071E3');
      setSavedColor('#0071E3');
      setPresetId('lifter');
      setCorners('standard');
      setSavedCorners('standard');
      setSurface('neutral');
      setSavedSurface('neutral');
      setMessage({ tone: 'ok', text: t.asReset });
      router.refresh();
    } catch {
      setMessage({ tone: 'error', text: t.thError });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="po-th-layout">
      <div className="po-th-controls">
        <section
          aria-labelledby="po-th-presets"
          className="po-th-panel grid gap-3"
        >
          <h2 id="po-th-presets" className="po-cc-eyebrow">
            {t.thPresets}
          </h2>
          <ul className="po-th-presets">
            {THEME_PRESETS.map((preset) => {
              const selected = activePreset?.id === preset.id;
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    className="po-th-preset"
                    aria-pressed={selected}
                    onClick={() => {
                      setColor(preset.color);
                      setPresetId(preset.id);
                      setMessage(null);
                    }}
                  >
                    <span
                      className="po-th-chip"
                      style={{ background: preset.color }}
                    >
                      {selected ? <Check size={14} aria-hidden /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-subheadline text-label">
                        {preset.name[locale]}
                      </span>
                      <span className="block truncate text-caption-1 text-label-secondary">
                        {preset.source === 'extracted'
                          ? fill(t.thExtracted, { site: preset.origin ?? '' })
                          : preset.source === 'original'
                            ? t.thOriginal
                            : t.thDefault}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          aria-labelledby="po-th-custom"
          className="po-th-panel grid gap-4"
        >
          <h2 id="po-th-custom" className="po-cc-eyebrow">
            {t.thCustomize}
          </h2>
          <ColorField
            label={t.thBrand}
            hexLabel={t.thHex}
            value={color}
            onValueChange={(value) => {
              setColor(value.toUpperCase());
              setPresetId(
                THEME_PRESETS.find(
                  (preset) =>
                    normalizeHex(preset.color) === normalizeHex(value),
                )?.id ?? 'custom',
              );
              setMessage(null);
            }}
            invalid={!valid}
            errorMessage={!valid ? t.thInvalid : undefined}
            description={adjusted ? t.thAdjusted : undefined}
          />
          <div className="grid gap-2">
            <span className="text-subheadline text-label">{t.thCorners}</span>
            <SegmentedControl<CornerStyle>
              aria-label={t.thCorners}
              size="sm"
              value={corners}
              onValueChange={setCorners}
              segments={[
                { value: 'compact', label: t.thCompact },
                { value: 'standard', label: t.thStandard },
                { value: 'rounded', label: t.thRounded },
              ]}
            />
          </div>
          <div className="grid gap-2">
            <span className="text-subheadline text-label">{t.thSurface}</span>
            <SegmentedControl<SurfaceTone>
              aria-label={t.thSurface}
              size="sm"
              value={surface}
              onValueChange={setSurface}
              segments={[
                { value: 'neutral', label: t.thNeutral },
                { value: 'warm', label: t.thWarm },
                { value: 'cool', label: t.thCool },
              ]}
            />
          </div>
          <p className="m-0 text-footnote text-label-secondary">
            {t.thPreviewOnly}
          </p>
        </section>

        <section
          aria-labelledby="po-th-protected"
          className="po-th-panel grid gap-2"
        >
          <h2
            id="po-th-protected"
            className="po-cc-eyebrow flex items-center gap-1.5"
          >
            <Lock size={12} aria-hidden />
            {t.thProtected}
          </h2>
          <p className="m-0 text-footnote text-label-secondary">
            {t.thProtectedBody}
          </p>
          <ul className="po-th-protected">
            {PROTECTED_TOKENS.map((token) => (
              <li key={token}>
                <span
                  className="po-th-dot"
                  style={{ background: PROTECTED[token].swatch }}
                  aria-hidden
                />
                {t[PROTECTED[token].label]}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="po-th-stage" aria-labelledby="po-th-preview">
        <div className="po-th-stage-head">
          <h2 id="po-th-preview" className="m-0 text-headline text-label">
            {t.thPreview}
          </h2>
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
          <ThemePreview
            color={normalizeHex(color) ?? savedColor}
            mode={mode}
            device={device}
            corners={corners}
            surface={surface}
            t={t}
            dir={dir}
            mascotSrc={mascot}
          />
        </div>
        <div className="po-th-publish">
          <div className="min-w-0">
            <p className="m-0 text-footnote text-label">
              {live ? fill(t.thLive, { n: live.revision }) : t.thNotPublished}
            </p>
            {liveDiffers || dirty ? (
              <p className="m-0 text-footnote text-label-secondary">
                {t.thUnpublished}
              </p>
            ) : null}
            {message ? (
              <p
                className="m-0 text-footnote"
                role={message.tone === 'error' ? 'alert' : 'status'}
                data-tone={message.tone}
              >
                {message.text}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="gray"
              disabled={busy !== null}
              onClick={() => void onReset()}
            >
              {t.asReset}
            </Button>
            <Button
              variant="gray"
              disabled={!themeDirty || busy !== null}
              aria-busy={busy === 'save' || undefined}
              onClick={() => void onSave()}
            >
              {t.thSaveDraft}
            </Button>
            <Button
              disabled={
                !valid || busy !== null || (!themeDirty && !liveDiffers)
              }
              aria-busy={busy === 'publish' || undefined}
              onClick={() => void onPublish()}
            >
              {t.thPublish}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
