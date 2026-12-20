import Link from 'next/link';
import type { Locale } from '../../../lib/design/preferences';
import type { MoneyPartition } from '../../../lib/platform-owner/command-center';
import { fill, type PoCopy } from '../../../lib/platform-owner/copy';
import { integer, money } from './format';

/** Per-currency money partitions; currencies are never summed (D-PO-MONEY). */
export function PartitionTable({
  rows,
  locale,
  t,
  reportsHref,
}: {
  rows: readonly MoneyPartition[];
  locale: Locale;
  t: PoCopy;
  reportsHref?: string;
}) {
  return (
    // Horizontally scrollable on narrow screens: focusable so keyboard users
    // can scroll it (axe scrollable-region-focusable).
    <div
      className="po-cc-partitions"
      role="region"
      aria-label={t.ccNetCollections}
      tabIndex={0}
    >
      <table className="po-table">
        <caption className="sr-only">{t.ccNetCollectionsHint}</caption>
        <thead>
          <tr>
            <th scope="col">{t.ccCurrency}</th>
            <th scope="col" className="num strong">
              {t.ccNetCollections}
            </th>
            <th scope="col" className="num">
              {t.ccCollected}
            </th>
            <th scope="col" className="num">
              {t.ccReversals}
            </th>
            <th scope="col" className="num">
              {t.ccRefunds}
            </th>
            <th scope="col" className="num">
              {t.ccCommissions}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row) => (
              <tr key={row.currency}>
                <th scope="row">
                  <span className="po-cc-code">{row.currency}</span>
                  {row.pendingFx > 0 ? (
                    <span className="po-cc-pending">
                      {fill(t.ccPendingShort, {
                        n: integer(row.pendingFx, locale),
                      })}
                    </span>
                  ) : null}
                </th>
                <td className="num strong">
                  {money(row.net, row.currency, locale)}
                </td>
                <td className="num">
                  {money(row.collected, row.currency, locale)}
                </td>
                <td className="num">
                  {money(row.reversals, row.currency, locale)}
                </td>
                <td className="num">
                  {money(row.refunds, row.currency, locale)}
                </td>
                <td className="num">
                  {money(row.commissions, row.currency, locale)}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={6} className="empty">
                {t.ccTrendEmpty}{' '}
                {reportsHref ? (
                  <Link className="po-link-btn" href={reportsHref}>
                    {t.reports}
                  </Link>
                ) : null}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
