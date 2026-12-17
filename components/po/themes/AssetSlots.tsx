'use client';

/*
 * Mascot & scene slots (P6-3, prompt3 §16). One slot per Client Portal asset (mascot + 7 plan
 * scenes) with its fixed size, usage and default. Choose an image → validated on this device (type,
 * 2 MB, minimum size) → position/zoom crop preview in the slot's exact aspect → "Use default" resets.
 * Nothing is uploaded until PO-BG-05 exists: drafts are object URLs on this device only.
 */
import { ImageUp, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../ds/Button';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  ASSET_LIMITS,
  ASSET_SLOTS,
  type AssetSlot,
} from '../../../lib/platform-owner/themes';
import {
  publishThemeAssetsAction,
  resetThemeAssetsAction,
  uploadThemeAssetAction,
} from '../../../app/(app)/(gated)/studio/themes/assets.actions';
import type { ThemeAssetDraft } from '../../../lib/platform-owner/themes';

type Draft = { url: string; zoom: number; x: number; y: number };

function SlotCard({
  workspaceId,
  slot,
  draft,
  saved,
  onDraft,
  onReset,
  preview,
}: {
  workspaceId: string;
  slot: AssetSlot;
  draft: Draft | undefined;
  saved: ThemeAssetDraft | undefined;
  onDraft: (draft: Draft) => void;
  onReset: () => void;
  preview: boolean;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (file: File) => {
    setError(null);
    if (!(ASSET_LIMITS.types as readonly string[]).includes(file.type)) {
      setError(t.asWrongType);
      return;
    }
    if (file.size > ASSET_LIMITS.maxBytes) {
      setError(t.asTooBig);
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (
        probe.naturalWidth < slot.width ||
        probe.naturalHeight < slot.height
      ) {
        URL.revokeObjectURL(url);
        setError(fill(t.asTooSmall, { w: slot.width, h: slot.height }));
        return;
      }
      onDraft({ url, zoom: 1, x: 50, y: 50 });
      if (!preview) {
        setBusy(true);
        void uploadThemeAssetAction({ workspaceId, slotId: slot.id, file })
          .then((result) => {
            if (!result.ok) {
              setError(
                result.code === 'too_large'
                  ? t.asTooBig
                  : result.code === 'bad_dimensions'
                    ? fill(t.asTooSmall, { w: slot.width, h: slot.height })
                    : t.thError,
              );
              return;
            }
            setError(null);
            onReset();
            router.refresh();
          })
          .catch(() => setError(t.thError))
          .finally(() => setBusy(false));
      }
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setError(t.asWrongType);
    };
    probe.src = url;
  };

  const name = slot.name[locale];
  return (
    <li className="po-as-slot">
      <div
        className="po-as-frame"
        style={{ aspectRatio: `${slot.width} / ${slot.height}` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local draft object URL / static default */}
        <img
          src={
            draft?.url ??
            (saved
              ? `/api/workspace-theme/asset?workspace=${encodeURIComponent(workspaceId)}&slot=${encodeURIComponent(slot.id)}&draft=1&v=${saved.revision}`
              : slot.defaultSrc)
          }
          alt=""
          style={
            draft
              ? {
                  objectPosition: `${draft.x}% ${draft.y}%`,
                  transform: `scale(${draft.zoom})`,
                }
              : undefined
          }
        />
        <span
          className="po-as-badge"
          data-draft={draft || saved ? '' : undefined}
        >
          {draft || saved ? t.asDraft : t.asDefault}
        </span>
      </div>
      <div className="grid gap-1">
        <p className="m-0 text-headline text-label">{name}</p>
        <p className="m-0 text-footnote text-label-secondary">
          {fill(t.asShownIn, { where: slot.usage[locale] })}
        </p>
        <p className="m-0 text-caption-1 text-label-secondary" dir="auto">
          {fill(t.asRules, { w: slot.width, h: slot.height })}
        </p>
      </div>
      {draft ? (
        <div className="grid gap-2">
          <label className="po-as-range">
            <span>{t.asZoom}</span>
            <input
              type="range"
              min={1}
              max={2}
              step={0.05}
              value={draft.zoom}
              onChange={(event) =>
                onDraft({ ...draft, zoom: Number(event.target.value) })
              }
            />
          </label>
          <label className="po-as-range">
            <span>{t.asPosition}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={draft.y}
              onChange={(event) =>
                onDraft({ ...draft, y: Number(event.target.value) })
              }
            />
          </label>
        </div>
      ) : null}
      {error ? (
        <p className="m-0 text-footnote text-red-text" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept={ASSET_LIMITS.types.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) pick(file);
            event.target.value = '';
          }}
        />
        <Button
          variant="gray"
          size="md"
          disabled={busy}
          aria-label={fill(t.asEdit, { name })}
          onClick={() => input.current?.click()}
        >
          <ImageUp size={16} aria-hidden />
          {t.asUpload}
        </Button>
        {draft ? (
          <Button variant="plain" size="md" onClick={onReset}>
            <RotateCcw size={16} aria-hidden />
            {t.asReset}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function AssetSlots({
  workspaceId,
  initialAssets,
  preview = false,
}: {
  workspaceId: string;
  initialAssets: Record<string, ThemeAssetDraft>;
  preview?: boolean;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const saved = initialAssets;
  const [busy, setBusy] = useState<'publish' | 'reset' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const urls = useRef(drafts);
  useEffect(() => {
    urls.current = drafts;
  }, [drafts]);
  useEffect(
    () => () => {
      for (const draft of Object.values(urls.current))
        URL.revokeObjectURL(draft.url);
    },
    [],
  );

  const groups: { id: AssetSlot['group']; label: string }[] = [
    { id: 'mascot', label: t.asMascot },
    { id: 'scenes', label: t.asScenes },
  ];
  return (
    <div className="grid gap-6">
      <p className="m-0 max-w-[68ch] text-subheadline text-label-secondary">
        {t.asLead}
      </p>
      {message ? (
        <p className="m-0 text-footnote text-label-secondary" role="status">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={preview || busy !== null}
          aria-busy={busy === 'publish' || undefined}
          onClick={() => {
            if (preview) {
              setMessage(t.stPreviewSaved);
              return;
            }
            setBusy('publish');
            void publishThemeAssetsAction(workspaceId)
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
        <Button
          variant="gray"
          disabled={preview || busy !== null}
          aria-busy={busy === 'reset' || undefined}
          onClick={() => {
            if (preview) {
              setDrafts({});
              setMessage(t.stPreviewSaved);
              return;
            }
            setBusy('reset');
            void resetThemeAssetsAction(workspaceId)
              .then((result) => {
                setMessage(result.ok ? t.asReset : t.thError);
                if (result.ok) {
                  setDrafts({});
                  router.refresh();
                }
              })
              .catch(() => setMessage(t.thError))
              .finally(() => setBusy(null));
          }}
        >
          {t.asReset}
        </Button>
      </div>
      {groups.map((group) => (
        <section key={group.id} className="grid gap-3" aria-label={group.label}>
          <h2 className="po-cc-eyebrow">{group.label}</h2>
          <ul className="po-as-grid" data-group={group.id}>
            {ASSET_SLOTS.filter((slot) => slot.group === group.id).map(
              (slot) => (
                <SlotCard
                  key={slot.id}
                  workspaceId={workspaceId}
                  slot={slot}
                  draft={drafts[slot.id]}
                  saved={saved[slot.id]}
                  preview={preview}
                  onDraft={(draft) =>
                    setDrafts((prev) => {
                      const old = prev[slot.id];
                      if (old && old.url !== draft.url)
                        URL.revokeObjectURL(old.url);
                      return { ...prev, [slot.id]: draft };
                    })
                  }
                  onReset={() =>
                    setDrafts((prev) => {
                      const next = { ...prev };
                      if (next[slot.id])
                        URL.revokeObjectURL(next[slot.id]!.url);
                      delete next[slot.id];
                      return next;
                    })
                  }
                />
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
