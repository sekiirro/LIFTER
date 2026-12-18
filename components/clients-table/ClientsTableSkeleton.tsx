import type { CSSProperties } from 'react';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { clientsTableCopy } from '../../lib/client-directory/table-copy';
import { s91ShellAr } from '../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../lib/i18n/messages/s91-shell.en';
import { CLIENT_COLUMNS } from '../../lib/client-directory/table-columns';
import {
  GRID_GAP,
  defaultLayout,
  gridTemplate,
  resolveColumns,
  tableMinWidth,
} from '../../lib/client-directory/table-layout';
import './clients-table.css';

/*
 * C09 (sean0205 table-loading-skeleton): upstream 2s pulse animation applied to the REAL
 * table structure: same toolbar footprint, same grid track template, same 12px gap, same header
 * labels, same row height, and each placeholder matches the final cell footprint to prevent jump.
 */
export async function ClientsTableSkeleton({ rows = 10 }: { rows?: number }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const copy = clientsTableCopy(locale);
  const shell = locale === 'ar' ? s91ShellAr : s91ShellEn;
  const resolved = resolveColumns(defaultLayout());
  const template = gridTemplate(resolved);
  const minWidth = tableMinWidth(resolved);
  return (
    <div
      role="status"
      aria-label={shell.loadingPage}
      data-testid="clients-table-skeleton"
    >
      <div className="ct-toolbar" aria-hidden="true">
        <div className="ct-toolbar-row">
          <div className="ct-toolbar-search">
            <span className="ct-skel block h-10 w-full rounded-[var(--radius-lg)]" />
          </div>
          <div className="ct-toolbar-actions">
            <span className="ct-skel block h-[38px] w-24 rounded-[var(--radius-lg)]" />
            <span className="ct-skel block h-[38px] w-28 rounded-[var(--radius-lg)]" />
          </div>
        </div>
      </div>
      <div className="ct-scroll">
        <div
          className="ct-table"
          data-loc={locale}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          aria-hidden="true"
          style={
            {
              '--ct-cols': template,
              '--ct-min': `${minWidth}px`,
              '--ct-gap': `${GRID_GAP}px`,
            } as CSSProperties
          }
        >
          <div className="ct-row ct-head">
            {CLIENT_COLUMNS.map((column) => (
              <div
                key={column.id}
                className={`ct-cell ct-hcell${column.id === 'client' ? ' ct-cell-client' : ''}`}
              >
                <span className="ct-hlabel">{copy.columns[column.id]}</span>
              </div>
            ))}
          </div>
          <div className="ct-body">
            {Array.from({ length: rows }).map((_, index) => (
              <div className="ct-rowwrap" key={index}>
                <div className="ct-row">
                  <div className="ct-cell ct-cell-client">
                    <span className="ct-select">
                      <span className="ct-skel block size-5 rounded-[6px]" />
                    </span>
                    <div className="ct-client w-full">
                      <span className="ct-skel block h-3 w-24 rounded-[var(--radius-xs)]" />
                      <span className="ct-skel mt-1 block h-4 w-36 max-w-full rounded-[var(--radius-xs)]" />
                    </div>
                  </div>
                  <div className="ct-cell">
                    <span className="ct-skel block h-6 w-20 rounded-[var(--radius-md)]" />
                  </div>
                  <div className="ct-cell">
                    <span className="ct-skel block h-6 w-24 rounded-[var(--radius-md)]" />
                  </div>
                  <div className="ct-cell">
                    <span className="ct-skel block h-4 w-24 rounded-[var(--radius-xs)]" />
                  </div>
                  <div className="ct-cell gap-3">
                    <span className="ct-skel block h-5 w-[60px] rounded-[var(--radius-xs)]" />
                    <span className="ct-skel block h-3 w-16 rounded-[var(--radius-xs)]" />
                  </div>
                  <div className="ct-cell">
                    <span className="ct-skel block h-6 w-16 rounded-[var(--radius-md)]" />
                  </div>
                  <div className="ct-cell">
                    <span className="ct-skel block h-3 w-20 rounded-[var(--radius-xs)]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
