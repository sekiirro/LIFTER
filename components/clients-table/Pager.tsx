'use client';
/** Page 3 of 80: one step back, one step on, or any page at once. */
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';

export function Pager({
  page,
  pages,
  busy,
  onPage,
  locale,
}: {
  page: number;
  pages: number;
  busy: boolean;
  onPage: (page: number) => void;
  locale: Locale;
}) {
  const ar = locale === 'ar',
    t = (en: string, arabic: string) => (ar ? arabic : en),
    n = (v: number) =>
      new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en').format(v);
  const step = (d: 1 | -1) => {
    const off = d < 0 ? page <= 0 : page >= pages - 1;
    return (
      <button
        type="button"
        className="ct-step"
        /* It keeps the focus at both ends and while a page is on its way: a disabled button would drop it. */
        aria-disabled={off || busy || undefined}
        aria-label={
          d < 0
            ? t('Previous page', 'الصفحة السابقة')
            : t('Next page', 'الصفحة التالية')
        }
        onClick={() => {
          if (!off && !busy) onPage(page + d);
        }}
      >
        {d < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
      </button>
    );
  };
  return (
    <nav
      className="ct-pager"
      aria-label={t('Pages', 'الصفحات')}
      data-testid="clients-pager"
    >
      {step(-1)}
      <label>
        <span>{t('Page', 'صفحة')}</span>
        <span className="ct-page">
          <select
            aria-label={t(`Page, of ${n(pages)}`, `الصفحة، من ${n(pages)}`)}
            value={page}
            onChange={(e) => onPage(Number(e.target.value))}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                {n(i + 1)}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden />
        </span>
        <span>{t(`of ${n(pages)}`, `من ${n(pages)}`)}</span>
      </label>
      {step(1)}
    </nav>
  );
}
