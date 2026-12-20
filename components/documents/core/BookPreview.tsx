'use client';

/**
 * Interactive LIFTER Digital Books preview shell.
 * Used in Phase 3 visual parity verification and later reused inside the
 * Platform Owner Theme Studio (`Documents` tab).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildDocumentBrand } from '../../../lib/documents/branding';
import {
  TEMPLATE_REGISTRY,
  VIEWER_SWATCHES,
  getTemplate,
} from '../../../lib/documents/registry';
import type {
  DocumentKind,
  DocumentLocale,
  DocumentTemplateId,
  NutritionBookData,
  WorkoutBookData,
} from '../../../lib/documents/types';
import { DocumentBookRenderer } from '../DocumentBookRenderer';
import '../styles/viewer.css';

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_PX = 180 * MM_TO_PX;

export function BookPreview({
  nutrition,
  workout,
  workspaceName,
  initialKind = 'nutrition',
  initialLocale = 'en',
  initialAccent = 'var(--doc-color-0071e3)',
  initialTemplate = 'pulse',
}: {
  nutrition: NutritionBookData;
  workout: WorkoutBookData;
  workspaceName: string;
  initialKind?: DocumentKind;
  initialLocale?: DocumentLocale;
  initialAccent?: string;
  initialTemplate?: DocumentTemplateId;
}) {
  const [templateId, setTemplateId] =
    useState<DocumentTemplateId>(initialTemplate);
  const [kind, setKind] = useState<DocumentKind>(initialKind);
  const [locale, setLocale] = useState<DocumentLocale>(initialLocale);
  const [accent, setAccent] = useState<string>(initialAccent);
  const [zoom, setZoom] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(6);
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);

  const brand = useMemo(
    () =>
      buildDocumentBrand({
        workspaceName,
        accentHex: accent,
        fallbackAccent: getTemplate(templateId).defaultAccent,
      }),
    [workspaceName, accent, templateId],
  );

  useEffect(() => {
    const pages = bookRef.current?.querySelectorAll('.pg').length ?? 0;
    if (pages > 0) setTotalPages(pages);
    setPage(1);
    if (stageRef.current) stageRef.current.scrollTop = 0;
  }, [kind, locale, templateId]);

  function fitWidth() {
    if (!stageRef.current) return;
    const avail =
      stageRef.current.clientWidth - (window.innerWidth < 760 ? 16 : 48);
    setZoom(
      Math.max(
        0.35,
        Math.min(1.6, Math.round((avail / PAGE_WIDTH_PX) * 100) / 100),
      ),
    );
  }

  function goToPage(target: number) {
    const clamped = Math.max(1, Math.min(totalPages, target));
    const el = bookRef.current?.querySelectorAll('.pg')[clamped - 1];
    if (el && stageRef.current) {
      const top =
        el.getBoundingClientRect().top -
        stageRef.current.getBoundingClientRect().top +
        stageRef.current.scrollTop -
        20;
      stageRef.current.scrollTo({ top, behavior: 'smooth' });
    }
    setPage(clamped);
  }

  return (
    <div className="vw-root" dir="ltr">
      <header className="vw-bar" role="toolbar" aria-label="Book controls">
        <div className="vw-group vw-brand">
          <span className="vw-word">LIFTER</span>
          <span className="vw-sub">Digital Books</span>
        </div>

        <div className="vw-group">
          <label className="vw-field">
            <span>Concept</span>
            <select
              aria-label="Concept"
              value={templateId}
              onChange={(e) => {
                const next = e.target.value as DocumentTemplateId;
                setTemplateId(next);
                setAccent(getTemplate(next).defaultAccent);
              }}
            >
              {TEMPLATE_REGISTRY.map((t) => (
                <option key={t.id} value={t.id} disabled={!t.implemented}>
                  {t.name.en}
                  {!t.implemented ? ' (next)' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="vw-seg" role="radiogroup" aria-label="Document">
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'nutrition'}
              onClick={() => setKind('nutrition')}
            >
              Nutrition
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'workout'}
              onClick={() => setKind('workout')}
            >
              Workout
            </button>
          </div>

          <div className="vw-seg" role="radiogroup" aria-label="Language">
            <button
              type="button"
              role="radio"
              aria-checked={locale === 'en'}
              onClick={() => setLocale('en')}
            >
              EN
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={locale === 'ar'}
              onClick={() => setLocale('ar')}
            >
              العربية
            </button>
          </div>
        </div>

        <div className="vw-group" aria-label="Workspace accent">
          <span className="vw-lab">Accent</span>
          <div className="vw-sw">
            {VIEWER_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                style={{ background: hex }}
                aria-label={`Accent ${hex}`}
                aria-pressed={accent.toLowerCase() === hex.toLowerCase()}
                onClick={() => setAccent(hex)}
              />
            ))}
          </div>
          <label className="vw-pick" title="Custom accent">
            <input
              type="color"
              aria-label="Custom accent colour"
              value={accent.toLowerCase()}
              onChange={(e) => setAccent(e.target.value.toUpperCase())}
            />
            <span>{accent.toUpperCase()}</span>
          </label>
        </div>

        <div className="vw-group">
          <button
            type="button"
            className="vw-ic"
            aria-label="Zoom out"
            onClick={() =>
              setZoom((z) => Math.max(0.35, Math.round((z - 0.1) * 100) / 100))
            }
          >
            −
          </button>
          <span className="vw-zoom" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="vw-ic"
            aria-label="Zoom in"
            onClick={() =>
              setZoom((z) => Math.min(2.5, Math.round((z + 0.1) * 100) / 100))
            }
          >
            +
          </button>
          <button type="button" className="vw-btn" onClick={fitWidth}>
            Fit width
          </button>
        </div>

        <div className="vw-group">
          <button
            type="button"
            className="vw-ic"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => goToPage(page - 1)}
          >
            ‹
          </button>
          <span className="vw-page">
            <input
              inputMode="numeric"
              aria-label="Page number"
              value={page}
              onChange={(e) => goToPage(parseInt(e.target.value, 10) || 1)}
            />{' '}
            / <b>{totalPages}</b>
          </span>
          <button
            type="button"
            className="vw-ic"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => goToPage(page + 1)}
          >
            ›
          </button>
        </div>

        <div className="vw-group vw-end">
          <button
            type="button"
            className="vw-btn vw-primary"
            onClick={() => window.print()}
          >
            Print / Save as PDF
          </button>
        </div>
      </header>

      <div className="vw-body">
        <main className="vw-stage" ref={stageRef}>
          <div className="vw-book" ref={bookRef} style={{ zoom }}>
            <DocumentBookRenderer
              templateId={templateId}
              data={kind === 'nutrition' ? nutrition : workout}
              brand={brand}
              locale={locale}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
