'use client';

/**
 * Clean, non-Studio print/export wrapper for Staff and Client PDF print routes.
 * Renders the exact Document Engine book inside a subtle viewing stage with
 * zero administrative customization controls. Toolbar hides automatically on print.
 */
import { ArrowLeft, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { DocumentLocale } from '../../../lib/documents/types';
import '../styles/viewer.css';

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_PX = 180 * MM_TO_PX;

function clientFit() {
  const available = window.innerWidth - (window.innerWidth <= 760 ? 20 : 68);
  return Math.max(
    0.35,
    Math.min(1.4, Math.floor((available / PAGE_WIDTH_PX) * 100) / 100),
  );
}

export function DocumentExportShell({
  locale,
  title,
  revisionLabel,
  backHref,
  clientPreview = false,
  children,
}: {
  locale: DocumentLocale;
  title: string;
  revisionLabel?: string | null;
  clientPreview?: boolean;
  backHref?: string | null;
  children: ReactNode;
}) {
  const [zoom, setZoom] = useState(1);
  const isAr = locale === 'ar';

  useEffect(() => {
    if (!clientPreview) return;
    const fit = () => setZoom(Math.min(1, clientFit()));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [clientPreview]);

  function fitWidth() {
    if (clientPreview) {
      setZoom(clientFit());
      return;
    }
    const avail = window.innerWidth - (window.innerWidth < 760 ? 16 : 64);
    setZoom(
      Math.max(
        0.35,
        Math.min(1.4, Math.round((avail / PAGE_WIDTH_PX) * 100) / 100),
      ),
    );
  }

  function handleBack() {
    if (backHref) {
      window.location.href = backHref;
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.close();
    }
  }

  return (
    <div
      className="vw-root"
      data-client-preview={clientPreview || undefined}
      dir="ltr"
    >
      <header
        className="vw-bar"
        dir={clientPreview && isAr ? 'rtl' : undefined}
        role="toolbar"
        aria-label={isAr ? 'أدوات الطباعة' : 'Export controls'}
      >
        <div className="vw-group">
          <button type="button" className="vw-btn" onClick={handleBack}>
            <ArrowLeft className="mr-1.5 inline size-3.5" aria-hidden="true" />
            {isAr ? 'رجوع' : 'Back'}
          </button>
          <span className="vw-word" style={{ marginInlineStart: 6 }}>
            LIFTER
          </span>
          <span className="vw-sub" dir={isAr ? 'rtl' : 'ltr'}>
            {title}
            {revisionLabel ? ` · ${revisionLabel}` : ''}
          </span>
        </div>

        <div className="vw-group">
          <button
            type="button"
            className="vw-ic"
            aria-label={isAr ? 'تصغير' : 'Zoom out'}
            onClick={() =>
              setZoom((z) => Math.max(0.35, Math.round((z - 0.1) * 100) / 100))
            }
          >
            <ZoomOut className="size-3.5" aria-hidden="true" />
          </button>
          <span className="vw-zoom" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="vw-ic"
            aria-label={isAr ? 'تكبير' : 'Zoom in'}
            onClick={() =>
              setZoom((z) => Math.min(2, Math.round((z + 0.1) * 100) / 100))
            }
          >
            <ZoomIn className="size-3.5" aria-hidden="true" />
          </button>
          <button type="button" className="vw-btn" onClick={fitWidth}>
            {isAr ? 'ملاءمة' : 'Fit'}
          </button>
        </div>

        <div className="vw-group vw-end">
          <span className="vw-sub hidden md:inline" dir={isAr ? 'rtl' : 'ltr'}>
            {isAr
              ? 'فعّل رسومات الخلفية · الهوامش: بدون · حفظ كـ PDF'
              : 'Background graphics ON · Margins: None · Save as PDF'}
          </span>
          <button
            type="button"
            className="vw-btn vw-primary"
            onClick={() => window.print()}
          >
            <Printer className="mr-1.5 inline size-3.5" aria-hidden="true" />
            {isAr ? 'طباعة / حفظ PDF' : 'Print / Save as PDF'}
          </button>
        </div>
      </header>

      <div className="vw-body">
        <main className="vw-stage">
          <div className="vw-book" style={{ zoom }}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
