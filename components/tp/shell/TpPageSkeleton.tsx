'use client';

import { useShellCopy } from '../../shell/wo/hooks';
import '../tp-pages.css';

/** Route-level loading state for trainer pages: title + list placeholders, no spinner. */
export function TpPageSkeleton({ rows = 6 }: { rows?: number }) {
  const { locale } = useShellCopy();
  return (
    <div
      className="tp-skel-page"
      aria-busy="true"
      aria-label={locale === 'ar' ? 'جاري التحميل' : 'Loading'}
    >
      <div className="tp-skel tp-skel-title" />
      <div className="tp-skel tp-skel-line" />
      <div className="tp-skel-rows">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="tp-skel tp-skel-row" />
        ))}
      </div>
    </div>
  );
}
