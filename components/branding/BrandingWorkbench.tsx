'use client';

/*
 * P18W branding workbench in the workspace owner's Settings.
 * ONE draft revision for fields and uploads, dirty tracking vs the last saved baseline, save (C42 toast-save bar),
 * publish with confirmation (C34 + C41), stale/invalid/unavailable feedback (C16), brand preview (custom), uploads (C60).
 * Server contracts are injected (`actions`) so the settings and branding pages keep their own authorisation unchanged.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { parseHex } from '../../lib/design/color';
import {
  adoptUploadRevision,
  isDirty,
  normalizeColor,
  validateEditorValues,
  type BrandingClash,
  type BrandingEditorActions,
  type BrandingEditorBaseline,
  type BrandingEditorValues,
  type BrandingMutationResult,
  type EditorFieldErrors,
} from '../../lib/branding/wo-editor';
import type {
  BrandingAssetActionResult,
  BrandingAssetRole,
  RemoveBrandingAsset,
  UploadBrandingAsset,
} from '../../lib/branding/client-contract';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { TextField } from '../ds/TextField';
import { AlertDialog } from '../ui/AlertDialog';
import { AlertNotification } from '../ui/AlertNotification';
import { Bidi } from '../ui/Bidi';
import { ColorField } from '../ui/ColorField';
import { LoadingButton, type AsyncActionStatus } from '../ui/LoadingButton';
import { ToastSave } from '../ui/ToastSave';
import { SettingsSection, settingsGroup } from '../settings/SettingsSection';
import { BrandAssetSlot } from './BrandAssetSlot';
import { BrandPreview } from './BrandPreview';
import { useReportUnsaved } from '../po/deck/useReportUnsaved';

type Feedback = { tone: 'error' | 'success'; text: string } | null;

export type BrandingWorkbenchProps = {
  locale: Locale;
  workspaceId: string;
  workspaceName: string;
  initial: BrandingEditorBaseline;
  initialThumbnails: Record<BrandingAssetRole, string | null>;
  published: { revision: number; nameAr: string; nameEn: string } | null;
  /** false => fields are read-only and uploads/save/publish are not rendered (authz stays server-side). */
  canEdit: boolean;
  actions: BrandingEditorActions;
  uploadAction?: UploadBrandingAsset;
  removeAction?: RemoveBrandingAsset;
};

export function BrandingWorkbench({
  locale,
  workspaceId,
  workspaceName,
  initial,
  initialThumbnails,
  published,
  canEdit,
  actions,
  uploadAction,
  removeAction,
}: BrandingWorkbenchProps) {
  const m = getMessages(locale);
  const router = useRouter();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [baseline, setBaseline] = useState<BrandingEditorBaseline>(initial);
  const [values, setValues] = useState<BrandingEditorValues>({
    nameAr: initial.nameAr,
    nameEn: initial.nameEn,
    color: normalizeColor(initial.color),
    bannerAltAr: initial.bannerAltAr,
    bannerAltEn: initial.bannerAltEn,
  });
  const [thumbs, setThumbs] = useState(initialThumbnails);
  const [errors, setErrors] = useState<EditorFieldErrors>({});
  const [saveState, setSaveState] = useState<
    'initial' | 'loading' | 'success' | 'error'
  >('initial');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [publishStatus, setPublishStatus] = useState<AsyncActionStatus>('idle');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [publishedInfo, setPublishedInfo] = useState(published);
  /** Somebody else published the same parts first. Nothing of ours is out until one of the two is chosen. */
  const [clash, setClash] = useState<BrandingClash['parts']>([]);
  const [picks, setPicks] = useState<Record<string, 'live' | 'mine'>>({});
  const [settling, setSettling] = useState(false);
  /* How often the published version was taken: the picture places then start again from it. */
  const [took, setTook] = useState(0);
  const asked = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (clash.length) asked.current?.focus();
  }, [clash]);
  const [pendingRole, setPendingRole] = useState<BrandingAssetRole | null>(
    null,
  );
  const [staleRole, setStaleRole] = useState<BrandingAssetRole | null>(null);
  const [, startTransition] = useTransition();

  const dirty = isDirty(values, baseline);
  useReportUnsaved(dirty);
  const colorInvalid = parseHex(values.color.trim()) === null;
  const showBar = canEdit && (dirty || saveState !== 'initial');
  const hasBanner = thumbs.banner !== null;
  const previewName =
    (locale === 'ar'
      ? values.nameAr.trim() || values.nameEn.trim()
      : values.nameEn.trim() || values.nameAr.trim()) || workspaceName;

  function edit(patch: Partial<BrandingEditorValues>) {
    setValues((current) => ({ ...current, ...patch }));
    setSaveState('initial');
    setErrors({});
    setFeedback(null);
    if (publishStatus !== 'pending') setPublishStatus('idle');
  }

  function failureText(
    code: Exclude<
      Extract<BrandingMutationResult, { ok: false }>['code'],
      'clash'
    >,
  ) {
    return code === 'stale'
      ? m['branding.staleRevision']
      : code === 'invalid'
        ? m['s93.set.nameRequired']
        : code === 'invalid_branding'
          ? m['branding.invalidFields']
          : m['s93.set.unavailable'];
  }

  function reset() {
    setValues({
      nameAr: baseline.nameAr,
      nameEn: baseline.nameEn,
      color: normalizeColor(baseline.color),
      bannerAltAr: baseline.bannerAltAr,
      bannerAltEn: baseline.bannerAltEn,
    });
    setErrors({});
    setFeedback(null);
    setSaveState('initial');
  }

  function save() {
    const found = validateEditorValues(values, hasBanner);
    setErrors(found);
    if (found.name || found.bannerAlt || found.color) {
      setFeedback({
        tone: 'error',
        text: found.name
          ? m['s93.set.nameRequired']
          : found.color
            ? m['s93.set.colorInvalid']
            : m['s93.set.altRequired'],
      });
      setSaveState('error');
      return;
    }
    setFeedback(null);
    setSaveState('loading');
    startTransition(async () => {
      let result: BrandingMutationResult;
      try {
        result = await actions.save({
          ...values,
          workspaceId,
          expectedRevision: baseline.revision,
        });
      } catch {
        result = { ok: false, code: 'unavailable' };
      }
      if (result.ok) {
        setBaseline({ ...values, revision: result.revision });
        setSaveState('success');
        router.refresh();
      } else {
        setFeedback({
          tone: 'error',
          text: failureText(result.code === 'clash' ? 'stale' : result.code),
        });
        setSaveState('error');
      }
    });
  }

  async function publish(
    over: string[] = [],
    revision: number = baseline.revision,
  ) {
    setConfirmPublish(false);
    setSaveState('initial');
    setClash([]);
    setFeedback(null);
    setPublishStatus('pending');
    let result: BrandingMutationResult;
    try {
      result = await actions.publish({
        workspaceId,
        expectedRevision: revision,
        ...(over.length ? { over } : null),
      });
    } catch {
      result = { ok: false, code: 'unavailable' };
    }
    if (!result.ok && result.code === 'clash') {
      setPublishStatus('idle');
      setPicks({});
      setClash(result.parts);
    } else if (result.ok) {
      setPublishStatus('success');
      setPublishedInfo({
        revision: result.revision,
        nameAr: baseline.nameAr,
        nameEn: baseline.nameEn,
      });
      setFeedback({ tone: 'success', text: m['settings.publishedSuccess'] });
      router.refresh();
    } else {
      setPublishStatus('error');
      setFeedback({ tone: 'error', text: failureText(result.code) });
    }
  }

  /** Both answers at once: what was live is taken into the draft, and everything else goes out. */
  async function settle() {
    if (settling || clash.some((c) => !picks[c.part])) return;
    const live = clash.map((c) => c.part).filter((p) => picks[p] === 'live');
    const mine = clash.map((c) => c.part).filter((p) => picks[p] === 'mine');
    if (!live.length || !actions.take) return publish(mine);
    setSettling(true);
    const got = await actions
      .take({
        workspaceId,
        expectedRevision: baseline.revision,
        parts: live,
      })
      .catch(() => ({ ok: false as const, code: 'unavailable' as const }));
    setSettling(false);
    if (!got.ok) {
      setClash([]);
      setFeedback({ tone: 'error', text: failureText(got.code) });
      return;
    }
    setBaseline(got.values);
    setValues({ ...got.values, color: normalizeColor(got.values.color) });
    setThumbs(got.thumbnails);
    setTook((n) => n + 1);
    if (got.left) return publish(mine, got.values.revision);
    setClash([]);
    setFeedback({ tone: 'success', text: m['branding.clash.took'] });
    router.refresh();
  }
  const mineOf = (part: string) =>
    part === 'colour'
      ? normalizeColor(values.color)
      : part === 'nameAr'
        ? values.nameAr
        : part === 'nameEn'
          ? values.nameEn
          : part === 'altAr'
            ? values.bannerAltAr
            : part === 'altEn'
              ? values.bannerAltEn
              : null;

  const partName = (part: string) =>
    part === 'colour'
      ? m['branding.clash.colour']
      : part === 'img:logo'
        ? m['branding.clash.logo']
        : part === 'img:banner'
          ? m['branding.clash.banner']
          : part === 'altAr'
            ? m['branding.bannerAltArabic']
            : part === 'altEn'
              ? m['branding.bannerAltEnglish']
              : part === 'nameAr'
                ? m['branding.nameArabic']
                : m['branding.nameEnglish'];

  function onUploadResult(
    role: BrandingAssetRole,
    result: BrandingAssetActionResult,
  ) {
    setBaseline((current) => ({
      ...current,
      revision: adoptUploadRevision(current.revision, result),
    }));
    if (result.ok) {
      setThumbs((current) => ({ ...current, [role]: result.thumbnailUrl }));
      setFeedback(null);
    } else if (result.code === 'stale_revision') {
      setStaleRole(role);
    }
  }

  function disabledReason(role: BrandingAssetRole) {
    if (staleRole && staleRole !== role) return m['branding.staleRevision'];
    if (pendingRole && pendingRole !== role)
      return m['branding.uploadInProgress'];
    return null;
  }

  const publishedName = publishedInfo
    ? locale === 'ar'
      ? publishedInfo.nameAr || publishedInfo.nameEn
      : publishedInfo.nameEn || publishedInfo.nameAr
    : null;

  const identity = (
    <SettingsSection
      id="identity"
      title={m['settings.item.identity']}
      hint={m['s93.set.identityHint']}
    >
      <div className={settingsGroup}>
        <p
          id="brand-name-hint"
          className="m-0 text-footnote text-label-secondary"
        >
          {m['s93.set.nameHint']}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={m['branding.nameArabic']}
            aria-describedby={errors.name ? undefined : 'brand-name-hint'}
            error={errors.name ? m['s93.set.nameRequired'] : undefined}
            value={values.nameAr}
            dir="rtl"
            lang="ar"
            readOnly={!canEdit}
            autoComplete="off"
            onChange={(event) => edit({ nameAr: event.target.value })}
          />
          <TextField
            label={m['branding.nameEnglish']}
            aria-describedby={errors.name ? undefined : 'brand-name-hint'}
            error={errors.name ? m['s93.set.nameRequired'] : undefined}
            value={values.nameEn}
            dir="ltr"
            lang="en"
            readOnly={!canEdit}
            autoComplete="off"
            onChange={(event) => edit({ nameEn: event.target.value })}
          />
        </div>
        <ColorField
          label={m['branding.colorField']}
          hexLabel={m['s93.set.hexLabel']}
          description={m['s93.set.colorHint']}
          errorMessage={m['s93.set.colorInvalid']}
          value={values.color}
          invalid={Boolean(errors.color) || colorInvalid}
          disabled={!canEdit}
          onValueChange={(next) =>
            edit({ color: parseHex(next.trim()) ? next.toUpperCase() : next })
          }
        />
      </div>
    </SettingsSection>
  );

  const assets = canEdit ? (
    <SettingsSection
      id="assets"
      title={m['settings.item.assets']}
      hint={m['s93.set.assetsHint']}
    >
      <div className={settingsGroup}>
        <BrandAssetSlot
          key={`logo-${workspaceId}-${took}`}
          locale={locale}
          role="logo"
          workspaceId={workspaceId}
          expectedRevision={baseline.revision}
          thumbnailUrl={took ? thumbs.logo : initialThumbnails.logo}
          disabledReason={disabledReason('logo')}
          onResult={(result) => onUploadResult('logo', result)}
          onPendingChange={(pending) => setPendingRole(pending ? 'logo' : null)}
          onReloadDraft={() => window.location.reload()}
          uploadAction={uploadAction}
          removeAction={removeAction}
        />
        <hr className="m-0 border-0 border-t border-separator" />
        <BrandAssetSlot
          key={`banner-${workspaceId}-${took}`}
          locale={locale}
          role="banner"
          workspaceId={workspaceId}
          expectedRevision={baseline.revision}
          thumbnailUrl={took ? thumbs.banner : initialThumbnails.banner}
          disabledReason={disabledReason('banner')}
          onResult={(result) => onUploadResult('banner', result)}
          onPendingChange={(pending) =>
            setPendingRole(pending ? 'banner' : null)
          }
          onReloadDraft={() => window.location.reload()}
          uploadAction={uploadAction}
          removeAction={removeAction}
        />
        <hr className="m-0 border-0 border-t border-separator" />
        <fieldset
          className="m-0 grid min-w-0 gap-3 border-0 p-0"
          aria-describedby="banner-alt-hint"
        >
          <legend className="float-start mb-1 w-full p-0 text-headline text-label">
            {m['branding.bannerAltLegend']}
          </legend>
          <p
            id="banner-alt-hint"
            className="clear-both m-0 text-footnote text-label-secondary"
          >
            {m['branding.bannerAltHint']}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={m['branding.bannerAltArabic']}
              error={errors.bannerAlt ? m['s93.set.altRequired'] : undefined}
              value={values.bannerAltAr}
              dir="rtl"
              lang="ar"
              autoComplete="off"
              onChange={(event) => edit({ bannerAltAr: event.target.value })}
            />
            <TextField
              label={m['branding.bannerAltEnglish']}
              error={errors.bannerAlt ? m['s93.set.altRequired'] : undefined}
              value={values.bannerAltEn}
              dir="ltr"
              lang="en"
              autoComplete="off"
              onChange={(event) => edit({ bannerAltEn: event.target.value })}
            />
          </div>
        </fieldset>
      </div>
    </SettingsSection>
  ) : null;

  const preview = (
    <SettingsSection
      id="preview"
      title={m['s93.set.item.preview']}
      hint={m['s93.set.previewHint']}
    >
      <div className={settingsGroup}>
        <BrandPreview
          color={values.color}
          name={previewName}
          logoUrl={thumbs.logo}
          bannerUrl={thumbs.banner}
          messages={m}
        />
        {canEdit ? (
          <div className="grid gap-3 border-t border-separator pt-4">
            <dl className="m-0 grid gap-1 text-subheadline">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <dt className="text-label-secondary">
                  {m['s93.set.currentPublished']}
                </dt>
                <dd className="m-0 font-medium" data-current-published="">
                  {publishedName ? (
                    <Bidi>{publishedName}</Bidi>
                  ) : (
                    m['s93.set.notPublished']
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 tabular-nums">
                <dt className="text-label-secondary">
                  {m['settings.revisionLabel']}
                </dt>
                <dd className="m-0 font-medium">
                  <bdi>{baseline.revision}</bdi>
                </dd>
              </div>
              {publishedInfo ? (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 tabular-nums">
                  <dt className="text-label-secondary">
                    {m['settings.publishedRevisionLabel']}
                  </dt>
                  <dd className="m-0 font-medium">
                    <bdi>{publishedInfo.revision}</bdi>
                  </dd>
                </div>
              ) : null}
            </dl>
            {clash.length ? (
              <div
                ref={asked}
                tabIndex={-1}
                role="alertdialog"
                aria-labelledby="brand-clash-title"
                aria-describedby="brand-clash-why"
                data-branding-clash=""
                className="grid gap-3 rounded-xl bg-[var(--fill-4)] p-4 outline-none"
              >
                <div className="grid gap-1">
                  <p
                    id="brand-clash-title"
                    className="m-0 text-headline text-label"
                  >
                    {m['branding.clash.title'].replace(
                      '{who}',
                      `\u2068${clash[0]!.name}\u2069`,
                    )}
                  </p>
                  <p
                    id="brand-clash-why"
                    className="m-0 text-subheadline text-label-secondary"
                  >
                    {m['branding.clash.why']}
                  </p>
                </div>
                {clash.map((c) => (
                  <fieldset key={c.part} className="m-0 min-w-0 border-0 p-0">
                    <legend className="mb-1.5 p-0 text-subheadline font-semibold text-label">
                      {partName(c.part)}
                    </legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['live', 'mine'] as const).map((pick) => {
                        const v = pick === 'live' ? c.live : mineOf(c.part);
                        return (
                          <label
                            key={pick}
                            className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-lg bg-[var(--bg-grouped-secondary)] px-3 py-2 text-subheadline text-label ring-1 ring-[var(--separator)] has-checked:ring-2 has-checked:ring-[var(--tint-fill)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--ring)]"
                          >
                            <input
                              type="radio"
                              className="size-4 shrink-0 accent-[var(--tint-fill)] outline-none"
                              name={`clash-${c.part}`}
                              checked={picks[c.part] === pick}
                              onChange={() =>
                                setPicks((now) => ({ ...now, [c.part]: pick }))
                              }
                            />
                            {c.part === 'colour' && v ? (
                              <span
                                aria-hidden
                                className="size-4 shrink-0 rounded-full"
                                style={{ background: v }}
                              />
                            ) : null}
                            <span className="grid min-w-0">
                              <span>{m[`branding.clash.${pick}`]}</span>
                              {v ? (
                                <bdi className="truncate text-footnote text-label-secondary">
                                  {v}
                                </bdi>
                              ) : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={settling || clash.some((c) => !picks[c.part])}
                  onClick={() => void settle()}
                  className="min-h-11 w-fit cursor-pointer rounded-lg bg-[var(--tint-fill)] px-4 text-subheadline font-semibold text-[var(--on-tint)] disabled:cursor-default disabled:bg-[var(--fill-3)] disabled:text-label-secondary"
                >
                  {m['branding.clash.go']}
                </button>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <LoadingButton
                onAction={() => setConfirmPublish(true)}
                externalStatus={publishStatus}
                disabled={
                  dirty ||
                  colorInvalid ||
                  clash.length > 0 ||
                  publishStatus === 'pending' ||
                  pendingRole !== null
                }
                pendingLabel={m['s93.set.publishing']}
                successLabel={m['s93.set.published']}
                errorLabel={m['s93.set.publishRetry']}
                resetAfter={2400}
              >
                {m['s93.set.publish']}
              </LoadingButton>
              {dirty ? (
                <p className="m-0 text-footnote text-label-secondary">
                  {m['s93.set.publishNeedsSave']}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );

  return (
    <div className="grid min-w-0 gap-6" dir={dir} data-branding-workbench="">
      {!canEdit ? (
        <AlertNotification
          tone="info"
          title={m['s93.set.readonlyTitle']}
          dismissible={false}
        >
          {m['s93.set.readonlyBody']}
        </AlertNotification>
      ) : null}
      {feedback ? (
        <div className="grid gap-2">
          <AlertNotification
            key={`${feedback.tone}-${feedback.text}`}
            tone={feedback.tone}
            title={feedback.text}
            dismissLabel={m['auth.close']}
          />
          {feedback.text === m['branding.staleRevision'] ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-11 w-fit cursor-pointer rounded-lg px-3 text-subheadline font-medium text-[var(--tint-text)] underline underline-offset-4"
            >
              {m['s93.set.reload']}
            </button>
          ) : null}
        </div>
      ) : null}
      {identity}
      {assets}
      {preview}
      <AlertDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title={m['s93.set.publishConfirmTitle']}
        description={m['s93.set.publishConfirmBody']}
        confirmLabel={m['s93.set.publishConfirm']}
        cancelLabel={m['dialog.cancel']}
        destructive={false}
        onConfirm={() => void publish()}
      />
      {showBar ? (
        <div
          data-toast-save-bar=""
          className="pointer-events-none fixed inset-x-4 bottom-24 z-30 flex justify-center md:start-[calc(var(--sidebar-width,0px)+1rem)] md:bottom-4"
        >
          <ToastSave
            className="pointer-events-auto"
            state={saveState}
            onSave={save}
            onReset={reset}
            initialText={m['settings.toastInitial']}
            loadingText={m['settings.toastLoading']}
            successText={m['settings.toastSuccess']}
            errorText={feedback?.text ?? m['settings.toastError']}
            resetText={m['settings.toastReset']}
            saveText={m['settings.toastSave']}
          />
        </div>
      ) : null}
    </div>
  );
}
