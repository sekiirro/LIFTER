'use client';

import type { DocumentLocale } from '../../lib/documents/types';
import './books/viewer.css';

/** The published design could not be read. Another design in its place would be the wrong book. */
export function BookUnavailable({ locale }: { locale: DocumentLocale }) {
  const ar = locale === 'ar';
  return (
    <div className="bv" lang={locale} dir={ar ? 'rtl' : 'ltr'}>
      <div className="bv-failed" data-alone="" role="alert">
        <p>
          {ar ? 'تصميم الكتاب ما اتحمّلش.' : 'The book’s design didn’t load.'}
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          {ar ? 'محاولة تانية' : 'Try again'}
        </button>
      </div>
    </div>
  );
}
