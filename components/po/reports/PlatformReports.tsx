'use client';

/*
 * Platform reports (P9-3), all workspaces, one month. Designed from scratch (W9) over the
 * F29 aggregate (po_reporting_aggregate). Table-first: each row drills into that workspace's
 * own report board (the same board workspace owners use), so totals reconcile on both sides.
 * Exact money only; bars are display shares of the server totals.
 */
import { AlertTriangle, ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  shareOf,
  toCsv,
  type PlatformReport,
} from '../../../lib/platform-owner/reports';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { MonthPicker } from '../../reports-wo/MonthPicker';
import board from '../../reports-wo/board.module.css';
import { useShellCopy } from '../../shell/wo/hooks';
import { integer, money, monthLabel, percent } from '../overview/format';
import '../workspaces/workspaces.css';
import './reports.css';

type View = 'workspaces' | 'packages';

export function PlatformReports({
  report,
  failed = false,
  month,
  current,
  preview = false,
}: {
  report: PlatformReport | null;
  failed?: boolean;
  month: string;
  current: string;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [view, setView] = useState<View>('workspaces');
  const total = report?.totals.revenueConvertedEgpMinor ?? '0';
  const egp = (minor: string) => money(minor, 'EGP', locale);
  const base = preview ? '/showcase/platform/reports' : '/reports';
  const longMonth = monthLabel(month, locale, 'long');
  const typeLabel = (v: string) =>
    v === 'Year-round'
      ? t.pkYearRound
      : v === 'Promotional'
        ? t.pkPromotional
        : v;
  const marketLabel = (v: string) =>
    v === 'Egypt' ? t.csEgypt : v === 'International' ? t.csInternational : v;

  const exportCsv = () => {
    if (!report) return;
    const rows: (string | number)[][] =
      view === 'workspaces'
        ? [
            [
              'workspace_id',
              'workspace',
              'net_collected_egp_minor',
              'clients',
              'subscriptions',
              'pending_fx',
            ],
            ...report.workspaces.map((w) => [
              w.id,
              w.name,
              w.revenueMinor,
              w.clients,
              w.subscriptions,
              w.pendingFx,
            ]),
            ...(report.unlistedMinor !== '0'
              ? [['', 'unlisted (PO-BG-20)', report.unlistedMinor, '', '', '']]
              : []),
          ]
        : [
            [
              'market',
              'type',
              'net_collected_egp_minor',
              'subscriptions',
              'pending_fx',
            ],
            ...report.categories.map((c) => [
              c.market,
              c.type,
              c.revenueMinor,
              c.subscriptions,
              c.pendingFx,
            ]),
          ];
    const blob = new Blob(['﻿' + toCsv(rows)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifter-report-${month}-${view}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main
      className="po-wd po-rp"
      dir={dir}
      data-reports-page=""
      aria-busy={pending || undefined}
    >
      <header className="po-wd-head">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">{t.reports}</h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.rpLead}
          </p>
        </div>
        {/* The approved 21st month picker is styled inside the board scope (.page). */}
        <div
          className={board.page}
          style={{
            padding: 0,
            inlineSize: 'auto',
            margin: 0,
            containerType: 'normal',
          }}
        >
          <MonthPicker
            value={month}
            current={current}
            locale={locale}
            labels={{
              previous: t.rpPrevMonth,
              next: t.rpNextMonth,
              previousYear: t.rpPrevYear,
              nextYear: t.rpNextYear,
              choose: t.rpChooseMonth,
              thisMonth: t.rpThisMonth,
            }}
            onChange={(next) =>
              start(() => router.push(`${base}?month=${next}`))
            }
          />
        </div>
      </header>

      {failed || !report ? (
        <div className="po-wd-empty">
          <p className="m-0 text-body text-label">{t.rpLoadFailed}</p>
          <button
            type="button"
            className="po-link-btn"
            onClick={() => router.refresh()}
          >
            {t.ccRetry}
          </button>
        </div>
      ) : (
        <>
          <section className="po-rp-kpis" aria-label={longMonth}>
            <div className="po-rp-kpi po-rp-kpi-hero">
              <span className="text-footnote font-semibold text-label-secondary">
                {t.rpCollected} · {longMonth}
                {month === current ? ` · ${t.rpToDate}` : ''}
              </span>
              <span className="po-rp-hero-num tabular-nums">{egp(total)}</span>
            </div>
            <div className="po-rp-kpi">
              <span className="text-footnote font-semibold text-label-secondary">
                {t.rpClients}
              </span>
              <span className="text-title-1 font-semibold text-label tabular-nums">
                {integer(report.totals.clientCount, locale)}
              </span>
            </div>
            <div className="po-rp-kpi">
              <span className="text-footnote font-semibold text-label-secondary">
                {t.rpSubscriptions}
              </span>
              <span className="text-title-1 font-semibold text-label tabular-nums">
                {integer(report.totals.subscriptionCount, locale)}
              </span>
            </div>
            <div
              className="po-rp-kpi"
              data-warn={(report.totals.pendingFxCount ?? 0) > 0 || undefined}
            >
              <span className="text-footnote font-semibold text-label-secondary">
                {t.rpPendingFx}
              </span>
              <span className="text-title-1 font-semibold text-label tabular-nums">
                {integer(report.totals.pendingFxCount ?? 0, locale)}
              </span>
              <span className="text-footnote text-label-secondary">
                {(report.totals.pendingFxCount ?? 0) > 0
                  ? fill(t.rpPendingFxBody, {
                      n: integer(report.totals.pendingFxCount ?? 0, locale),
                    })
                  : t.rpNoPendingFx}
              </span>
            </div>
          </section>

          <section className="po-rp-card">
            <div className="po-rp-toolbar">
              <SegmentedControl<View>
                aria-label={t.reports}
                size="sm"
                value={view}
                onValueChange={setView}
                segments={[
                  { value: 'workspaces', label: t.rpByWorkspace },
                  { value: 'packages', label: t.rpByPackage },
                ]}
              />
              <button
                type="button"
                className="po-rp-export"
                onClick={exportCsv}
                disabled={
                  view === 'workspaces'
                    ? report.workspaces.length === 0
                    : report.categories.length === 0
                }
              >
                <Download size={16} aria-hidden /> {t.rpExport}
              </button>
            </div>

            {view === 'workspaces' ? (
              report.workspaces.length === 0 && report.unlistedMinor === '0' ? (
                <Empty
                  title={fill(t.rpEmpty, { month: longMonth })}
                  body={t.rpEmptyBody}
                />
              ) : (
                <div className="po-rp-scroll">
                  <table className="po-rp-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.rpWorkspace}</th>
                        <th scope="col" className="po-rp-num">
                          {t.rpCollected}
                        </th>
                        <th scope="col" className="po-rp-share-col">
                          {t.rpShare}
                        </th>
                        <th scope="col" className="po-rp-num">
                          {t.rpClients}
                        </th>
                        <th scope="col" className="po-rp-num">
                          {t.rpSubscriptions}
                        </th>
                        <th scope="col" className="po-rp-num">
                          {t.rpPendingFx}
                        </th>
                        <th scope="col" aria-hidden />
                      </tr>
                    </thead>
                    <tbody>
                      {report.workspaces.map((w) => {
                        const share = shareOf(w.revenueMinor, total);
                        // Drill-down: that workspace's own report board (preview has no board, so it stays here).
                        const href = preview
                          ? `${base}?month=${month}`
                          : `/reports?workspace=${w.id}&month=${month}`;
                        return (
                          <tr key={w.id}>
                            <th scope="row">
                              <Link
                                href={href}
                                className="po-rp-name"
                                aria-label={fill(t.rpOpen, { name: w.name })}
                              >
                                <bdi>{w.name}</bdi>
                              </Link>
                            </th>
                            <td className="po-rp-num">{egp(w.revenueMinor)}</td>
                            <td className="po-rp-share-col">
                              <span className="po-rp-share">
                                <span className="po-rp-track" aria-hidden>
                                  <span
                                    className="po-rp-fill"
                                    style={{
                                      inlineSize: `${Math.max(share * 100, share > 0 ? 1.5 : 0)}%`,
                                    }}
                                  />
                                </span>
                                <span className="tabular-nums">
                                  {percent(share, locale, 1)}
                                </span>
                              </span>
                            </td>
                            <td className="po-rp-num">
                              {integer(w.clients, locale)}
                            </td>
                            <td className="po-rp-num">
                              {integer(w.subscriptions, locale)}
                            </td>
                            <td className="po-rp-num">
                              {w.pendingFx > 0 ? (
                                <span className="po-rp-pending">
                                  <AlertTriangle size={12} aria-hidden />{' '}
                                  {integer(w.pendingFx, locale)}
                                </span>
                              ) : (
                                <span className="text-label-secondary">—</span>
                              )}
                            </td>
                            <td className="po-rp-go">
                              <ChevronRight
                                size={16}
                                aria-hidden
                                className="po-flip"
                              />
                            </td>
                          </tr>
                        );
                      })}
                      {report.unlistedMinor !== '0' ? (
                        <tr>
                          <th scope="row">
                            <span className="grid">
                              <span>{t.rpUnlisted}</span>
                              <span className="text-footnote font-normal text-label-secondary">
                                {t.rpUnlistedNote}
                              </span>
                            </span>
                          </th>
                          <td className="po-rp-num">
                            {egp(report.unlistedMinor)}
                          </td>
                          <td className="po-rp-share-col">
                            <span className="tabular-nums text-label-secondary">
                              {percent(
                                shareOf(report.unlistedMinor, total),
                                locale,
                                1,
                              )}
                            </span>
                          </td>
                          <td colSpan={4} />
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              )
            ) : report.categories.length === 0 ? (
              <Empty
                title={fill(t.rpEmpty, { month: longMonth })}
                body={t.rpEmptyBody}
              />
            ) : (
              <div className="po-rp-scroll">
                <table className="po-rp-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.rpPackage}</th>
                      <th scope="col" className="po-rp-num">
                        {t.rpCollected}
                      </th>
                      <th scope="col" className="po-rp-share-col">
                        {t.rpShare}
                      </th>
                      <th scope="col" className="po-rp-num">
                        {t.rpSubscriptions}
                      </th>
                      <th scope="col" className="po-rp-num">
                        {t.rpPendingFx}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.categories.map((c) => {
                      const share = shareOf(c.revenueMinor, total);
                      return (
                        <tr key={`${c.market}:${c.type}`}>
                          <th scope="row">
                            {c.market === '—' ? (
                              <span className="grid">
                                <span>{t.rpOtherPackages}</span>
                                <span className="text-footnote font-normal text-label-secondary">
                                  {t.rpUnlistedNote}
                                </span>
                              </span>
                            ) : (
                              `${marketLabel(c.market)} · ${typeLabel(c.type)}`
                            )}
                          </th>
                          <td className="po-rp-num">{egp(c.revenueMinor)}</td>
                          <td className="po-rp-share-col">
                            <span className="po-rp-share">
                              <span className="po-rp-track" aria-hidden>
                                <span
                                  className="po-rp-fill"
                                  style={{
                                    inlineSize: `${Math.max(share * 100, share > 0 ? 1.5 : 0)}%`,
                                  }}
                                />
                              </span>
                              <span className="tabular-nums">
                                {percent(share, locale, 1)}
                              </span>
                            </span>
                          </td>
                          <td className="po-rp-num">
                            {integer(c.subscriptions, locale)}
                          </td>
                          <td className="po-rp-num">
                            {c.pendingFx > 0 ? (
                              integer(c.pendingFx, locale)
                            ) : (
                              <span className="text-label-secondary">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {view === 'workspaces' && report.quietCount > 0 ? (
              <p className="m-0 text-footnote text-label-secondary">
                {fill(t.rpQuiet, { n: integer(report.quietCount, locale) })}
              </p>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="po-wd-empty">
      <p className="m-0 text-body font-semibold text-label">{title}</p>
      <p className="m-0 text-subheadline text-label-secondary">{body}</p>
    </div>
  );
}
