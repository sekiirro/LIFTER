'use client';

/**
 * Platform Owner Document Studio — integrated into `/studio/themes?tab=documents`.
 * Renders live template thumbnails AND the main preview through the exact production
 * `DocumentBookRenderer`, ensuring 1:1 parity with exported PDFs.
 */
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Printer,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  publishWorkspaceDocumentConfigAction,
  resetWorkspaceDocumentConfigAction,
  saveWorkspaceDocumentConfigAction,
} from '../../app/(app)/(gated)/studio/themes/actions';
import {
  buildDocumentBrand,
  evaluateDocumentAccentContrast,
} from '../../lib/documents/branding';
import {
  SAMPLE_NUTRITION_BOOK,
  SAMPLE_WORKOUT_BOOK,
} from '../../lib/documents/fixtures';
import {
  TEMPLATE_REGISTRY,
  VIEWER_SWATCHES,
  getTemplate,
  resolveAccentHex,
} from '../../lib/documents/registry';
import type {
  DocumentColorMode,
  DocumentConfig,
  DocumentKind,
  DocumentLocale,
  DocumentLocaleMode,
  DocumentSlotConfig,
  DocumentTemplateId,
} from '../../lib/documents/types';
import { DEFAULT_DOCUMENT_CONFIG } from '../../lib/documents/validation';
import { StatusPill } from '../ds/StatusPill';
import { Button } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { useShellCopy } from '../shell/wo/hooks';
import { ColorField, normalizeHex } from '../ui/ColorField';
import { DocumentBookRenderer } from '../documents/DocumentBookRenderer';
import './document-studio.css';

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_PX = 180 * MM_TO_PX;

export type DocumentStudioInitial = {
  revision: number;
  config: DocumentConfig;
  published: {
    sequence: number;
    config: DocumentConfig;
    publishedAt: string | null;
  } | null;
};

function configsEqual(a: DocumentConfig, b: DocumentConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function ThumbnailFrame({ children }: { children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.162);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / PAGE_WIDTH_PX);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="ds-doc-thumb-frame" ref={frameRef} aria-hidden="true">
      <div
        className="ds-doc-thumb-scaler"
        style={{ transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

export function DocumentStudio({
  workspaceId,
  workspaceName,
  workspaceBrandColor,
  initial,
  preview = false,
}: {
  workspaceId: string;
  workspaceName: string;
  workspaceBrandColor: string;
  initial: DocumentStudioInitial;
  preview?: boolean;
}) {
  const { locale: uiLocale, dir } = useShellCopy();
  const isAr = uiLocale === 'ar';
  const router = useRouter();

  const [revision, setRevision] = useState(initial.revision);
  const [savedConfig, setSavedConfig] = useState<DocumentConfig>(
    initial.config,
  );
  const [draftConfig, setDraftConfig] = useState<DocumentConfig>(
    initial.config,
  );
  const [published, setPublished] = useState(initial.published);

  const [activeKind, setActiveKind] = useState<DocumentKind>('nutrition');
  const [previewLocale, setPreviewLocale] = useState<DocumentLocale>(
    isAr ? 'ar' : 'en',
  );
  const [zoom, setZoom] = useState(0.72);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(6);
  const [confirmReset, setConfirmReset] = useState(false);

  const [busy, setBusy] = useState<'save' | 'publish' | 'reset' | null>(null);
  const [notice, setNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);

  const nutritionData = SAMPLE_NUTRITION_BOOK;
  const workoutData = SAMPLE_WORKOUT_BOOK;

  const activeSlot: DocumentSlotConfig =
    activeKind === 'nutrition' ? draftConfig.nutrition : draftConfig.workout;
  const activeTemplate = getTemplate(activeSlot.templateId);
  const resolvedAccent = resolveAccentHex(
    activeSlot,
    activeTemplate,
    workspaceBrandColor,
  );

  const activeBrand = useMemo(
    () =>
      buildDocumentBrand({
        workspaceName,
        accentHex: resolvedAccent,
        fallbackAccent: activeTemplate.defaultAccent,
        useWorkspaceLogo: draftConfig.useWorkspaceLogo,
      }),
    [
      workspaceName,
      resolvedAccent,
      activeTemplate.defaultAccent,
      draftConfig.useWorkspaceLogo,
    ],
  );

  const contrast = useMemo(
    () => evaluateDocumentAccentContrast(resolvedAccent),
    [resolvedAccent],
  );

  const dirty = !configsEqual(draftConfig, savedConfig);
  const hasUnpublishedChanges =
    !published || !configsEqual(savedConfig, published.config);

  useEffect(() => {
    const pages = bookRef.current?.querySelectorAll('.pg').length ?? 0;
    if (pages > 0) setTotalPages(pages);
    setPage(1);
    if (stageRef.current) stageRef.current.scrollTop = 0;
  }, [activeKind, previewLocale, activeSlot.templateId, draftConfig.showCover]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function updateSlot(kind: DocumentKind, patch: Partial<DocumentSlotConfig>) {
    setDraftConfig((prev) => ({
      ...prev,
      [kind]: { ...prev[kind], ...patch },
    }));
    setNotice(null);
  }

  function setColorMode(mode: DocumentColorMode) {
    if (mode === 'custom') {
      updateSlot(activeKind, {
        colorMode: 'custom',
        accentColor: activeSlot.accentColor ?? resolvedAccent.toUpperCase(),
      });
      return;
    }
    updateSlot(activeKind, { colorMode: mode, accentColor: null });
  }

  function selectTemplate(templateId: DocumentTemplateId) {
    updateSlot(activeKind, { templateId });
  }

  function setCustomHex(raw: string) {
    const hex = normalizeHex(raw);
    if (!hex) return;
    updateSlot(activeKind, {
      colorMode: 'custom',
      accentColor: hex.toUpperCase(),
    });
  }

  function fitWidth() {
    if (!stageRef.current) return;
    const avail = stageRef.current.clientWidth - 48;
    const next = Math.max(
      0.35,
      Math.min(1.4, Math.round((avail / PAGE_WIDTH_PX) * 100) / 100),
    );
    setZoom(next);
  }

  function goToPage(target: number) {
    const clamped = Math.max(1, Math.min(totalPages, target));
    const el = bookRef.current?.querySelectorAll('.pg')[clamped - 1];
    if (el && stageRef.current) {
      const top =
        el.getBoundingClientRect().top -
        stageRef.current.getBoundingClientRect().top +
        stageRef.current.scrollTop -
        16;
      stageRef.current.scrollTo({ top, behavior: 'smooth' });
    }
    setPage(clamped);
  }

  function errorMessage(code: string): string {
    if (code === 'stale') {
      return isAr
        ? 'تم تعديل الإعدادات في جلسة أخرى. حدّث الصفحة وحاول تاني.'
        : 'These settings changed elsewhere. Refresh and try again.';
    }
    if (code === 'invalid') {
      return isAr
        ? 'الإعدادات المدخلة غير صالحة.'
        : 'Invalid document configuration.';
    }
    if (code === 'not_permitted') {
      return isAr
        ? 'غير مصرح لك بتعديل إعدادات المستندات.'
        : 'Platform Owner permission required.';
    }
    return isAr
      ? 'تعذر الحفظ الآن. حاول مرة أخرى.'
      : 'Unable to save right now. Try again.';
  }

  async function saveDraft(): Promise<number | null> {
    if (preview) {
      setSavedConfig(draftConfig);
      setNotice({
        tone: 'ok',
        text: isAr ? 'تم حفظ المسودة (معاينة).' : 'Draft saved (preview).',
      });
      return revision;
    }
    setBusy('save');
    setNotice(null);
    const result = await saveWorkspaceDocumentConfigAction({
      workspaceId,
      expectedRevision: revision,
      config: draftConfig,
    });
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: 'error', text: errorMessage(result.code) });
      return null;
    }
    setRevision(result.revision);
    setSavedConfig(draftConfig);
    setNotice({ tone: 'ok', text: isAr ? 'تم حفظ المسودة.' : 'Draft saved.' });
    router.refresh();
    return result.revision;
  }

  async function publishConfig() {
    if (preview) {
      setSavedConfig(draftConfig);
      setPublished({
        sequence: (published?.sequence ?? 0) + 1,
        config: draftConfig,
        publishedAt: new Date().toISOString(),
      });
      setNotice({
        tone: 'ok',
        text: isAr ? 'تم النشر (معاينة).' : 'Published (preview).',
      });
      return;
    }
    let nextRev: number | null = revision;
    if (dirty || revision === 0) {
      nextRev = await saveDraft();
      if (nextRev === null) return;
    }
    setBusy('publish');
    setNotice(null);
    const result = await publishWorkspaceDocumentConfigAction(
      workspaceId,
      nextRev,
    );
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: 'error', text: errorMessage(result.code) });
      return;
    }
    setPublished({
      sequence: result.revision,
      config: draftConfig,
      publishedAt: new Date().toISOString(),
    });
    setNotice({
      tone: 'ok',
      text: isAr
        ? 'تم النشر. كل التصديرات الجديدة والقديمة ستستخدم هذا التصميم.'
        : 'Published. All future exports now use this design.',
    });
    router.refresh();
  }

  async function resetToDefault() {
    setConfirmReset(false);
    if (preview) {
      setDraftConfig(DEFAULT_DOCUMENT_CONFIG);
      setSavedConfig(DEFAULT_DOCUMENT_CONFIG);
      setPublished(null);
      setNotice({
        tone: 'ok',
        text: isAr ? 'تمت إعادة الضبط إلى Pulse.' : 'Reset to Pulse default.',
      });
      return;
    }
    setBusy('reset');
    setNotice(null);
    const result = await resetWorkspaceDocumentConfigAction(workspaceId);
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: 'error', text: errorMessage(result.code) });
      return;
    }
    setRevision(result.revision);
    setDraftConfig(DEFAULT_DOCUMENT_CONFIG);
    setSavedConfig(DEFAULT_DOCUMENT_CONFIG);
    setPublished(null);
    setNotice({
      tone: 'ok',
      text: isAr
        ? 'تمت إعادة الضبط إلى Pulse (الوضع الافتراضي للنظام).'
        : 'Reset to Pulse system default.',
    });
    router.refresh();
  }

  const contrastWarning =
    activeTemplate.appearance === 'dark'
      ? contrast.lowContrastOnDark
      : contrast.lowContrastOnLight;

  return (
    <div className="ds-doc-layout" dir={dir}>
      {/* Controls Column */}
      <div className="ds-doc-controls">
        {/* Status summary panel */}
        <section
          className="ds-doc-panel"
          aria-label={isAr ? 'حالة الإعدادات' : 'Configuration status'}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-semibold text-label">
              {isAr ? 'استوديو الكتب الرقمية' : 'Digital Books Studio'}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {published ? (
                <StatusPill tone="green">
                  {isAr
                    ? `منشور v${published.sequence}`
                    : `Published v${published.sequence}`}
                </StatusPill>
              ) : (
                <StatusPill tone="gray">
                  {isAr ? 'الافتراضي: Pulse' : 'Default: Pulse'}
                </StatusPill>
              )}
              {(dirty || hasUnpublishedChanges) && (
                <StatusPill tone="orange">
                  {dirty
                    ? isAr
                      ? 'تغييرات غير محفوظة'
                      : 'Unsaved'
                    : isAr
                      ? 'مسودة غير منشورة'
                      : 'Draft'}
                </StatusPill>
              )}
            </div>
          </div>
          <p className="m-0 text-xs text-label-secondary">
            {isAr
              ? 'السياسة المعتمدة (Option A): أي تصدير يستخدم آخر هوية منشورة فقط. المسودات لا تؤثر على التصديرات.'
              : 'Historical policy (Option A): exports always use the latest published branding only. Drafts never affect live exports.'}
          </p>
        </section>

        {/* Document Type Switcher */}
        <section className="ds-doc-panel">
          <p className="m-0 text-xs font-medium text-label-secondary">
            {isAr ? 'نوع الكتاب المُخصّص' : 'Document Type'}
          </p>
          <SegmentedControl
            aria-label={isAr ? 'نوع الكتاب' : 'Document type'}
            value={activeKind}
            onValueChange={(next) => setActiveKind(next as DocumentKind)}
            segments={[
              { value: 'nutrition', label: isAr ? 'التغذية' : 'Nutrition' },
              { value: 'workout', label: isAr ? 'التمرين' : 'Workout' },
            ]}
          />

          {/* Live Thumbnail Template Gallery */}
          <p className="m-0 text-xs font-medium text-label-secondary">
            {isAr ? 'القالب' : 'Template'}
          </p>
          <div
            className="ds-doc-tpl-grid"
            role="group"
            aria-label={isAr ? 'اختيار القالب' : 'Select template'}
          >
            {TEMPLATE_REGISTRY.map((tpl) => {
              const selected = activeSlot.templateId === tpl.id;
              const thumbAccent = resolveAccentHex(
                { ...activeSlot, templateId: tpl.id },
                tpl,
                workspaceBrandColor,
              );
              const thumbBrand = buildDocumentBrand({
                workspaceName,
                accentHex: thumbAccent,
                fallbackAccent: tpl.defaultAccent,
                useWorkspaceLogo: draftConfig.useWorkspaceLogo,
              });
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={selected}
                  className="ds-doc-tpl-card"
                  onClick={() => selectTemplate(tpl.id)}
                >
                  <ThumbnailFrame>
                    <DocumentBookRenderer
                      templateId={tpl.id}
                      data={
                        activeKind === 'nutrition' ? nutritionData : workoutData
                      }
                      brand={thumbBrand}
                      locale={previewLocale}
                      showCover
                      idScope={`thumb-${activeKind}-${tpl.id}`}
                    />
                  </ThumbnailFrame>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-label">
                      {tpl.name[uiLocale]}
                    </span>
                    {selected && (
                      <Check
                        className="size-3.5 text-tint"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="m-0 text-xs text-label-secondary">
            {activeTemplate.description[uiLocale]}
          </p>
        </section>

        {/* Accent & Color Mode */}
        <section className="ds-doc-panel">
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 text-xs font-medium text-label-secondary">
              {isAr ? 'اللون المميز' : 'Accent Color'}
            </p>
            <button
              type="button"
              onClick={() =>
                updateSlot(activeKind, {
                  colorMode: 'template',
                  accentColor: null,
                })
              }
              className="text-xs font-medium text-tint hover:underline"
            >
              {isAr ? 'ألوان القالب الأصلية' : 'Reset to template default'}
            </button>
          </div>
          <SegmentedControl
            aria-label={isAr ? 'مصدر اللون' : 'Color source'}
            value={activeSlot.colorMode}
            onValueChange={(next) => setColorMode(next as DocumentColorMode)}
            segments={[
              { value: 'workspace', label: isAr ? 'المساحة' : 'Workspace' },
              { value: 'template', label: isAr ? 'القالب' : 'Template' },
              { value: 'custom', label: isAr ? 'مخصص' : 'Custom' },
            ]}
          />
          <div
            className="ds-doc-swatches"
            role="group"
            aria-label={isAr ? 'ألوان جاهزة' : 'Preset swatches'}
          >
            {VIEWER_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className="ds-doc-swatch"
                style={{ background: hex }}
                aria-label={hex}
                aria-pressed={
                  resolvedAccent.toLowerCase() === hex.toLowerCase()
                }
                onClick={() => setCustomHex(hex)}
              />
            ))}
          </div>
          <ColorField
            id="doc-studio-accent"
            label={isAr ? 'اللون المميز' : 'Accent color'}
            hexLabel={isAr ? 'كود اللون (HEX)' : 'HEX color'}
            value={resolvedAccent}
            onValueChange={setCustomHex}
          />
          {contrastWarning && (
            <div className="flex items-start gap-2 rounded-lg bg-fill-4 p-2 text-xs text-label">
              <AlertTriangle
                className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <span>
                {isAr
                  ? `التباين مع خلفية قالب ${activeTemplate.name.ar} منخفض نسبياً (${activeTemplate.appearance === 'dark' ? contrast.onDarkPaper : contrast.onLightPaper}:1).`
                  : `Low contrast against ${activeTemplate.name.en} paper (${activeTemplate.appearance === 'dark' ? contrast.onDarkPaper : contrast.onLightPaper}:1).`}
              </span>
            </div>
          )}
        </section>

        {/* Presentation options */}
        <section className="ds-doc-panel">
          <p className="m-0 text-xs font-medium text-label-secondary">
            {isAr ? 'خيارات العرض' : 'Presentation Options'}
          </p>
          <label className="ds-doc-toggle-row text-sm text-label">
            <span>{isAr ? 'إظهار صفحة الغلاف' : 'Show cover page'}</span>
            <input
              type="checkbox"
              checked={draftConfig.showCover}
              onChange={(e) => {
                setDraftConfig((prev) => ({
                  ...prev,
                  showCover: e.target.checked,
                }));
                setNotice(null);
              }}
            />
          </label>
          <label className="ds-doc-toggle-row text-sm text-label">
            <span>{isAr ? 'استخدام شعار المساحة' : 'Use workspace logo'}</span>
            <input
              type="checkbox"
              checked={draftConfig.useWorkspaceLogo}
              onChange={(e) => {
                setDraftConfig((prev) => ({
                  ...prev,
                  useWorkspaceLogo: e.target.checked,
                }));
                setNotice(null);
              }}
            />
          </label>
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-label-secondary">
              {isAr ? 'لغة التصدير الافتراضية' : 'Default export language'}
            </span>
            <SegmentedControl
              aria-label={isAr ? 'لغة التصدير' : 'Export language'}
              value={draftConfig.localeMode}
              onValueChange={(next) => {
                setDraftConfig((prev) => ({
                  ...prev,
                  localeMode: next as DocumentLocaleMode,
                }));
                setNotice(null);
              }}
              segments={[
                { value: 'client', label: isAr ? 'حسب العميل' : 'Client' },
                { value: 'en', label: 'EN' },
                { value: 'ar', label: 'العربية' },
              ]}
            />
          </div>
        </section>

        {/* Save / Publish / Reset Actions */}
        <section className="ds-doc-panel">
          {notice && (
            <p
              role="status"
              className="m-0 text-xs font-medium"
              style={{
                color:
                  notice.tone === 'ok'
                    ? 'var(--sys-green-text)'
                    : 'var(--sys-red-text)',
              }}
            >
              {notice.text}
            </p>
          )}
          <div className="ds-doc-actions">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="gray"
                disabled={busy !== null || !dirty}
                onClick={saveDraft}
              >
                {busy === 'save'
                  ? isAr
                    ? 'جارٍ الحفظ...'
                    : 'Saving...'
                  : isAr
                    ? 'حفظ مسودة'
                    : 'Save draft'}
              </Button>
              <Button
                variant="filled"
                disabled={busy !== null}
                onClick={publishConfig}
              >
                {busy === 'publish'
                  ? isAr
                    ? 'جارٍ النشر...'
                    : 'Publishing...'
                  : isAr
                    ? 'نشر الإعدادات'
                    : 'Publish'}
              </Button>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="filled"
                  destructive
                  size="sm"
                  onClick={resetToDefault}
                >
                  {isAr ? 'تأكيد إعادة الضبط' : 'Confirm reset'}
                </Button>
                <Button
                  variant="plain"
                  size="sm"
                  onClick={() => setConfirmReset(false)}
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
              </div>
            ) : (
              <Button
                variant="plain"
                size="sm"
                disabled={busy !== null}
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {isAr ? 'إعادة ضبط' : 'Reset'}
              </Button>
            )}
          </div>
        </section>
      </div>

      {/* Live Preview Stage */}
      <section
        className="ds-doc-stage"
        aria-label={isAr ? 'معاينة الكتاب المباشرة' : 'Live document preview'}
      >
        <div className="ds-doc-stage-bar">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label={isAr ? 'لغة المعاينة' : 'Preview language'}
              value={previewLocale}
              onValueChange={(next) => setPreviewLocale(next as DocumentLocale)}
              segments={[
                { value: 'en', label: 'EN' },
                { value: 'ar', label: 'العربية' },
              ]}
            />
            <span className="text-xs text-label-secondary">
              {activeTemplate.name[uiLocale]} ·{' '}
              {activeKind === 'nutrition'
                ? isAr
                  ? 'خطة تغذية'
                  : 'Nutrition'
                : isAr
                  ? 'خطة تمرين'
                  : 'Workout'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-fill-4 px-1 py-0.5">
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-label hover:bg-fill-3"
                aria-label={isAr ? 'تصغير' : 'Zoom out'}
                onClick={() =>
                  setZoom((z) =>
                    Math.max(0.35, Math.round((z - 0.1) * 100) / 100),
                  )
                }
              >
                <ZoomOut className="size-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-10 text-center text-xs tabular-nums text-label">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-label hover:bg-fill-3"
                aria-label={isAr ? 'تكبير' : 'Zoom in'}
                onClick={() =>
                  setZoom((z) =>
                    Math.min(1.6, Math.round((z + 0.1) * 100) / 100),
                  )
                }
              >
                <ZoomIn className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-xs font-medium text-label hover:bg-fill-3"
                onClick={fitWidth}
              >
                {isAr ? 'ملاءمة' : 'Fit'}
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-fill-4 px-1 py-0.5">
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-label hover:bg-fill-3 disabled:opacity-40"
                disabled={page <= 1}
                aria-label={isAr ? 'الصفحة السابقة' : 'Previous page'}
                onClick={() => goToPage(page - 1)}
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-12 text-center text-xs tabular-nums text-label">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-label hover:bg-fill-3 disabled:opacity-40"
                disabled={page >= totalPages}
                aria-label={isAr ? 'الصفحة التالية' : 'Next page'}
                onClick={() => goToPage(page + 1)}
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <Button variant="gray" size="sm" onClick={() => window.print()}>
              <Printer className="size-3.5" aria-hidden="true" />
              {isAr ? 'طباعة / PDF' : 'Print / PDF'}
            </Button>
          </div>
        </div>

        <div className="ds-doc-stage-scroll" ref={stageRef}>
          <div className="ds-doc-book-wrap" ref={bookRef} style={{ zoom }}>
            <DocumentBookRenderer
              templateId={activeSlot.templateId}
              data={activeKind === 'nutrition' ? nutritionData : workoutData}
              brand={activeBrand}
              locale={previewLocale}
              showCover={draftConfig.showCover}
              idScope="studio-live"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
