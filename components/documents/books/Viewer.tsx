'use client';

/** The book on its reader's screen: pages as wide as the phone allows, one way back and one way to keep it. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookArtwork } from '../../../lib/documents/types';
import type { ExportedBookProps } from '../ExportedBook';
import { WholeBook } from './Book';
import { PAGE_W } from './flow';
import './viewer.css';

/** An own design is its pictures. Until every one of them is here, there is no book to save. */
function useArtwork(artwork: BookArtwork | null | undefined) {
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>(
    artwork ? 'loading' : 'ready',
  );
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!artwork) return;
    let on = true;
    Promise.all(
      artwork.pages.map(({ src }) => {
        const img = new Image();
        img.src = again ? `${src}?again=${again}` : src;
        return img.decode();
      }),
    ).then(
      () => on && setState('ready'),
      () => on && setState('failed'),
    );
    return () => {
      on = false;
    };
  }, [artwork, again]);
  const retry = useCallback(() => {
    setState('loading');
    setAgain((n) => n + 1);
  }, []);
  return [state, again, retry] as const;
}

export default function Viewer({
  title,
  revisionLabel,
  backHref,
  ...book
}: ExportedBookProps) {
  const { locale } = book;
  const ar = locale === 'ar';
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [made, setReady] = useState(false);
  const [art, tries, retry] = useArtwork(book.artwork);
  const ready = made && art === 'ready';
  /* Pulse is a dark book. Printed as it is, every sheet would be a sheet of black. */
  const dark = book.templateId === 'pulse';
  const [onPaper, setOnPaper] = useState(false);
  useEffect(() => {
    if (!onPaper || !ready) return;
    const back = () => setOnPaper(false);
    window.addEventListener('afterprint', back, { once: true });
    /* Two frames, so the inks are on the page before the page is taken. */
    let id = requestAnimationFrame(
      () => (id = requestAnimationFrame(() => window.print())),
    );
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('afterprint', back);
    };
  }, [onPaper, ready]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setZoom(Math.min(1.35, el.clientWidth / PAGE_W));
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <div className="bv" lang={locale} dir={ar ? 'rtl' : 'ltr'}>
      <header className="bv-bar">
        <button
          type="button"
          onClick={() => {
            if (backHref) window.location.href = backHref;
            else if (window.history.length > 1) window.history.back();
            else window.close();
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M12.5 4 6.5 10l6 6" />
          </svg>
          {ar ? 'رجوع' : 'Back'}
        </button>
        <p>
          <bdi>{title}</bdi>
          {revisionLabel ? (
            <small>
              <bdi>{revisionLabel}</bdi>
            </small>
          ) : null}
        </p>
        <div>
          {dark ? (
            <button
              type="button"
              disabled={!ready}
              onClick={() => setOnPaper(true)}
            >
              {ar ? 'اطبع' : 'Print'}
            </button>
          ) : null}
          <button
            type="button"
            data-main=""
            disabled={!ready}
            onClick={() => window.print()}
          >
            {ar ? 'احفظ PDF' : 'Save as PDF'}
          </button>
        </div>
      </header>
      {art === 'failed' ? (
        <div className="bv-failed" role="alert">
          <p>
            {ar
              ? 'تصميم الكتاب ما اتحمّلش كله، فلسه مش جاهز للحفظ.'
              : 'The book’s design didn’t load completely, so it can’t be saved yet.'}
          </p>
          <button type="button" onClick={retry}>
            {ar ? 'محاولة تانية' : 'Try again'}
          </button>
        </div>
      ) : null}
      <main
        ref={stage}
        className="bv-stage"
        data-unready={art === 'ready' ? undefined : ''}
      >
        <div style={{ zoom }}>
          <WholeBook
            key={tries}
            style={book.templateId}
            artwork={book.artwork}
            data={book.data}
            brand={book.brand}
            locale={locale}
            showCover={book.showCover ?? true}
            onPaper={onPaper}
            scope={book.idScope}
            onReady={setReady}
          />
        </div>
      </main>
    </div>
  );
}
