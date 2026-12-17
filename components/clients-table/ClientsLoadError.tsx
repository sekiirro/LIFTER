'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { clientsTableCopy } from '../../lib/client-directory/table-copy';
import './clients-table.css';

/** Page-level fetch failure (ERR-02): distinct from empty / no results, with a Retry that re-runs the server load. */
export function ClientsLoadError({ locale }: { locale: Locale }) {
  const copy = clientsTableCopy(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div
      className="ct-state ct-state-page"
      role="alert"
      data-testid="clients-load-error"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <p className="ct-state-title">{copy.fetchErrorTitle}</p>
      <p className="ct-state-body">{copy.fetchErrorBody}</p>
      <button
        type="button"
        className="ct-more"
        disabled={pending}
        onClick={() => start(() => router.refresh())}
      >
        {pending ? copy.loadingMore : copy.retry}
      </button>
    </div>
  );
}
