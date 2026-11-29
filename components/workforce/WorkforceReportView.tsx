'use client';

import React, { useState } from 'react';
import type { Messages } from '../../lib/i18n';
import { Bidi } from '../ui/Bidi';
import { Button } from '../ui/Button';
import { Alert } from '../ui/Alert';
import { EmptyState, NoResults, ErrorState, Skeleton } from '../ui/States';
import { shiftMonth } from '../../lib/workforce/report';
import type {
  WorkforceReportData,
  StaffRole,
  StaffTotal,
  LedgerCategory,
  LedgerEntry,
  SalesFunnelResponse,
} from '../../lib/workforce/report-types';
import type {
  PostPointAdjustmentAction,
  ReattributePointAction,
} from '../../lib/workforce/manual-points';
import { PointActionDialog } from './PointActionDialog';
import styles from './WorkforceReport.module.css';
import { RefundFaultReviewPanel } from './RefundFaultReviewPanel';
import {
  WorkforceLedgerDisputeEntry,
  WorkforceLedgerDisputeForm,
} from './WorkforceLedgerDisputeEntry';

type OpenWorkforceCheckinDispute = (input: {
  workspaceId: string;
  assignmentId: string;
  reasonCode: string;
  idempotencyKey: string;
}) => Promise<{ status: string }>;

type PointDialogState =
  | { operation: 'add' | 'deduct'; staff: StaffTotal }
  | { operation: 'correct'; staff: StaffTotal; entry: LedgerEntry }
  | { operation: 'reattribute'; entry: LedgerEntry };

export type WorkforceReportViewProps = {
  report: WorkforceReportData | null;
  status: 'ok' | 'loading' | 'error' | 'denied';
  locale: 'ar' | 'en';
  messages: Messages;
  currentMonth: string; // "YYYY-MM"
  onMonthChange?: (month: string) => void;
  onRetry?: () => void;
  postPointAdjustment?: PostPointAdjustmentAction;
  reattributePointEntry?: ReattributePointAction;
  openWorkforceCheckinDispute?: OpenWorkforceCheckinDispute;
  salesFunnel?: SalesFunnelResponse;
};

export function WorkforceReportView({
  report,
  status,
  locale,
  messages: m,
  currentMonth,
  onMonthChange,
  onRetry,
  postPointAdjustment,
  reattributePointEntry,
  openWorkforceCheckinDispute,
  salesFunnel,
}: WorkforceReportViewProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [pointDialog, setPointDialog] = useState<PointDialogState | null>(null);
  const [pointFeedback, setPointFeedback] = useState<'success' | null>(null);
  const [openDisputeRowId, setOpenDisputeRowId] = useState<
    string | number | null
  >(null);
  const [recordedDisputes, setRecordedDisputes] = useState<
    Record<string, boolean>
  >({});

  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  const categoryLabel = (category: LedgerCategory): string => {
    switch (category) {
      case 'earned':
        return m['workforce.report.ledger.category.earned'];
      case 'poAdjustment':
        return m['workforce.report.ledger.category.poAdjustment'];
      case 'refundReversal':
        return m['workforce.report.ledger.category.refundReversal'];
      case 'planDelay':
        return m['workforce.report.ledger.category.planDelay'];
      case 'checkinDelay':
        return m['workforce.report.ledger.category.checkinDelay'];
      case 'transformationFeedback':
        return m['workforce.report.ledger.category.transformationFeedback'];
      default:
        return category;
    }
  };

  const operationLabel = (operation: NonNullable<LedgerEntry['operation']>) => {
    switch (operation) {
      case 'add':
        return m['workforce.report.points.add'];
      case 'deduct':
        return m['workforce.report.points.deduct'];
      case 'correct':
        return m['workforce.report.points.correct'];
      case 'reattribute':
        return m['workforce.report.points.reattribute'];
    }
  };

  const disputeReasonKeys: Record<string, keyof Messages> = {
    follow_up_not_recorded:
      'workforce.checkin.dispute.reason.follow_up_not_recorded',
    recorded_time_incorrect:
      'workforce.checkin.dispute.reason.recorded_time_incorrect',
    client_unreachable: 'workforce.checkin.dispute.reason.client_unreachable',
    wrong_trainer_attributed:
      'workforce.checkin.dispute.reason.wrong_trainer_attributed',
    system_or_technical_issue:
      'workforce.checkin.dispute.reason.system_or_technical_issue',
  };

  const reasonLabel = (code: string): string | null => {
    const key = disputeReasonKeys[code];
    return key && m[key] ? m[key] : null;
  };

  const automaticPenaltyReasonLabel = (entry: LedgerEntry): string | null => {
    const codeByCategory: Partial<Record<LedgerEntry['category'], string>> = {
      checkinDelay: 'checkin_delay',
      planDelay: 'plan_delay',
      refundReversal: 'refund_reversal',
    };
    if (codeByCategory[entry.category] !== entry.reason_code) return null;

    const keyByCode: Record<string, keyof Messages> = {
      checkin_delay: 'workforce.report.ledger.reason.checkin_delay',
      plan_delay: 'workforce.report.ledger.reason.plan_delay',
      refund_reversal: 'workforce.report.ledger.reason.refund_reversal',
    };
    const key = entry.reason_code ? keyByCode[entry.reason_code] : undefined;
    return key ? m[key] : null;
  };

  const trainers = report?.trainers ?? [];
  const sales = report?.sales ?? [];
  const ledger = report?.ledger ?? [];
  const staffOptions = report?.totals ?? [...trainers, ...sales];

  function staffForEntry(entry: LedgerEntry): StaffTotal {
    return (
      staffOptions.find(
        (staff) => staff.staff_user_id === entry.staff_user_id,
      ) ?? {
        staff_user_id: entry.staff_user_id,
        role: entry.staff_role,
        display_name: entry.staff_name,
        points: entry.points,
        is_negative: entry.points.startsWith('-'),
      }
    );
  }

  function targetsForEntry(entry: LedgerEntry): StaffTotal[] {
    return staffOptions.filter(
      (staff) => staff.staff_user_id !== entry.staff_user_id,
    );
  }

  const filteredTrainers = roleFilter === 'sales' ? [] : trainers;
  const filteredSales = roleFilter === 'trainer' ? [] : sales;
  const filteredLedger =
    roleFilter === 'all'
      ? ledger
      : ledger.filter((entry) => entry.staff_role === roleFilter);

  if (status === 'denied') {
    return (
      <main className={styles.container} lang={locale} dir={dir}>
        <Alert tone="error" title={m['workforce.report.denied']} />
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className={styles.container} lang={locale} dir={dir}>
        <ErrorState
          title={m['workforce.report.loadError']}
          retryLabel={m['states.retry']}
          onRetry={onRetry ?? (() => window.location.reload())}
        />
      </main>
    );
  }

  if (status === 'loading') {
    return (
      <main
        className={styles.container}
        lang={locale}
        dir={dir}
        aria-busy="true"
        aria-live="polite"
      >
        <div className={styles.header}>
          <h1 className={styles.title}>{m['workforce.report.loading']}</h1>
        </div>
        <Skeleton lines={6} shape="text" />
      </main>
    );
  }

  const isClosed = report?.is_closed ?? false;
  const hasNoData =
    (!report?.totals || report.totals.length === 0) &&
    (!report?.ledger || report.ledger.length === 0);

  const hasFilterMismatch =
    !hasNoData &&
    filteredTrainers.length === 0 &&
    filteredSales.length === 0 &&
    filteredLedger.length === 0;

  return (
    <main className={styles.container} lang={locale} dir={dir}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{m['workforce.report.title']}</h1>
          <span
            className={`${styles.badge} ${
              isClosed ? styles.badgeClosed : styles.badgeCurrent
            }`}
            data-testid="month-status-badge"
          >
            {isClosed
              ? m['workforce.report.closedMonth']
              : m['workforce.report.currentMonth']}
          </span>
        </div>
      </header>

      {/* Month Navigation */}
      <nav className={styles.navBar} aria-label={m['reports.month']}>
        <div className={styles.monthLabel}>
          <span>{m['reports.month']}: </span>
          <Bidi dir="ltr">{currentMonth}</Bidi>
        </div>
        <div className={styles.monthNavActions}>
          <Button
            variant="secondary"
            onClick={() => onMonthChange?.(shiftMonth(currentMonth, -1))}
            aria-label={m['reports.previousMonth']}
            data-testid="prev-month-button"
          >
            {m['reports.previousMonth']}
          </Button>
          <Button
            variant="secondary"
            onClick={() => onMonthChange?.(shiftMonth(currentMonth, 1))}
            aria-label={m['reports.nextMonth']}
            data-testid="next-month-button"
          >
            {m['reports.nextMonth']}
          </Button>
        </div>
      </nav>

      {pointFeedback === 'success' && (
        <Alert
          tone="success"
          title={m['workforce.report.points.saved']}
          data-testid="points-success"
        />
      )}
      {report && (
        <RefundFaultReviewPanel
          workspaceId={report.workspace_id}
          locale={locale}
          messages={m}
          staff={[...trainers, ...sales]}
        />
      )}

      {/* Formula & Hints Card */}
      <section
        className={styles.formulaCard}
        aria-label={m['workforce.report.netPointsFormula']}
      >
        <p className={styles.formulaFormula}>
          {m['workforce.report.netPointsFormula']}
        </p>
        <p className={styles.formulaHint}>
          {m['workforce.report.netPointsHint']}
        </p>
        <p className={styles.standingNote}>
          {m['workforce.report.pointsNotSalary']}
        </p>
      </section>

      {/* Filter controls */}
      <div
        className={styles.filterBar}
        role="group"
        aria-label={m['staff.clientDirectory.filters']}
      >
        <span className={styles.filterLabel}>
          {m['staff.clientDirectory.filters']}:
        </span>
        <Button
          variant={roleFilter === 'all' ? 'primary' : 'secondary'}
          onClick={() => setRoleFilter('all')}
          data-testid="filter-all-button"
        >
          {m['catalog.all']}
        </Button>
        <Button
          variant={roleFilter === 'trainer' ? 'primary' : 'secondary'}
          onClick={() => setRoleFilter('trainer')}
          data-testid="filter-trainer-button"
        >
          {m['staff.clientDirectory.assignment']}
        </Button>
        <Button
          variant={roleFilter === 'sales' ? 'primary' : 'secondary'}
          onClick={() => setRoleFilter('sales')}
          data-testid="filter-sales-button"
        >
          {m['forms.staffRole.sales']}
        </Button>
      </div>

      {/* Content / States */}
      {hasNoData ? (
        <EmptyState title={m['workforce.report.empty']} />
      ) : hasFilterMismatch ? (
        <NoResults title={m['workforce.report.noResults']} />
      ) : (
        <>
          {/* Totals Section */}
          <div className={styles.totalsGrid}>
            {/* Trainer Totals */}
            {roleFilter !== 'sales' && (
              <section
                className={styles.section}
                aria-label={m['workforce.report.section.trainers']}
              >
                <h2 className={styles.sectionTitle}>
                  {m['workforce.report.section.trainers']}
                </h2>
                {filteredTrainers.length === 0 ? (
                  <p className={styles.metaText}>
                    {m['workforce.report.empty']}
                  </p>
                ) : (
                  <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">
                            {m['staff.clientDirectory.assignment']}
                          </th>
                          <th scope="col">
                            {m['workforce.report.column.netPoints']}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTrainers.map((staff) => (
                          <tr key={staff.staff_user_id}>
                            <td id={`staff-total-${staff.staff_user_id}`}>
                              {staff.display_name ? (
                                <Bidi dir="auto">{staff.display_name}</Bidi>
                              ) : null}
                              <div className={styles.pointActions}>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`staff-total-${staff.staff_user_id}`}
                                  data-testid={`points-add-${staff.staff_user_id}`}
                                  disabled={
                                    !postPointAdjustment || pointDialog !== null
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'add',
                                      staff,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.add']}
                                </Button>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`staff-total-${staff.staff_user_id}`}
                                  data-testid={`points-deduct-${staff.staff_user_id}`}
                                  disabled={
                                    !postPointAdjustment || pointDialog !== null
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'deduct',
                                      staff,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.deduct']}
                                </Button>
                              </div>
                            </td>
                            <td className={styles.numericCell}>
                              <span
                                className={
                                  staff.is_negative
                                    ? styles.negativePoints
                                    : undefined
                                }
                              >
                                <Bidi dir="ltr">{staff.points}</Bidi>
                              </span>
                              {staff.is_negative && (
                                <>
                                  <span
                                    className={styles.negativeBadge}
                                    data-testid="negative-badge"
                                  >
                                    {m['workforce.report.negativeTotal']}
                                  </span>
                                  <span className={styles.negativeHint}>
                                    {m['workforce.report.negativeHint']}
                                  </span>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* Sales Totals */}
            {roleFilter !== 'trainer' && (
              <section
                className={styles.section}
                aria-label={m['workforce.report.section.sales']}
              >
                <h2 className={styles.sectionTitle}>
                  {m['workforce.report.section.sales']}
                </h2>
                {filteredSales.length === 0 ? (
                  <p className={styles.metaText}>
                    {m['workforce.report.empty']}
                  </p>
                ) : (
                  <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">{m['forms.staffRole.sales']}</th>
                          <th scope="col">
                            {m['workforce.report.column.netPoints']}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSales.map((staff) => (
                          <tr key={staff.staff_user_id}>
                            <td id={`staff-total-${staff.staff_user_id}`}>
                              {staff.display_name ? (
                                <Bidi dir="auto">{staff.display_name}</Bidi>
                              ) : null}
                              <div className={styles.pointActions}>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`staff-total-${staff.staff_user_id}`}
                                  data-testid={`points-add-${staff.staff_user_id}`}
                                  disabled={
                                    !postPointAdjustment || pointDialog !== null
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'add',
                                      staff,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.add']}
                                </Button>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`staff-total-${staff.staff_user_id}`}
                                  data-testid={`points-deduct-${staff.staff_user_id}`}
                                  disabled={
                                    !postPointAdjustment || pointDialog !== null
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'deduct',
                                      staff,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.deduct']}
                                </Button>
                              </div>
                            </td>
                            <td className={styles.numericCell}>
                              <span
                                className={
                                  staff.is_negative
                                    ? styles.negativePoints
                                    : undefined
                                }
                              >
                                <Bidi dir="ltr">{staff.points}</Bidi>
                              </span>
                              {staff.is_negative && (
                                <>
                                  <span
                                    className={styles.negativeBadge}
                                    data-testid="negative-badge"
                                  >
                                    {m['workforce.report.negativeTotal']}
                                  </span>
                                  <span className={styles.negativeHint}>
                                    {m['workforce.report.negativeHint']}
                                  </span>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {salesFunnel && (
                  <div className={styles.funnelSection}>
                    {salesFunnel.status === 'loading' ? (
                      <div aria-busy="true" aria-live="polite">
                        <Skeleton lines={2} />
                      </div>
                    ) : salesFunnel.status === 'denied' ? (
                      <Alert
                        tone="error"
                        title={m['workforce.salesFunnel.denied']}
                      />
                    ) : salesFunnel.status === 'error' ? (
                      <ErrorState
                        title={m['workforce.salesFunnel.loadError']}
                        retryLabel={m['states.retry']}
                        onRetry={onRetry ?? (() => window.location.reload())}
                      />
                    ) : salesFunnel.rows.length === 0 ? (
                      <EmptyState title={m['workforce.salesFunnel.empty']} />
                    ) : (
                      <div
                        className={styles.tableWrapper}
                        role="region"
                        tabIndex={0}
                        aria-label={m['workforce.salesFunnel.aria.table']}
                      >
                        <table
                          className={`${styles.table} ${styles.funnelTable}`}
                          aria-label={m['workforce.salesFunnel.aria.table']}
                        >
                          <thead>
                            <tr>
                              <th scope="col">{m['forms.staffRole.sales']}</th>
                              <th scope="col">
                                {m['workforce.salesFunnel.column.linksIssued']}
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.registrations'
                                  ]
                                }
                              </th>
                              <th scope="col">
                                {m['workforce.salesFunnel.column.approvals']}
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.confirmedFirstPayments'
                                  ]
                                }
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.acquisitionPoints'
                                  ]
                                }
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.refundReversals'
                                  ]
                                }
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.pointDeductions'
                                  ]
                                }
                              </th>
                              <th scope="col">
                                {
                                  m[
                                    'workforce.salesFunnel.column.poAdjustments'
                                  ]
                                }
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {salesFunnel.rows.map((row) => {
                              const staff =
                                sales.find(
                                  (candidate) =>
                                    candidate.staff_user_id ===
                                    row.sales_user_id,
                                ) ??
                                staffOptions.find(
                                  (candidate) =>
                                    candidate.staff_user_id ===
                                    row.sales_user_id,
                                );
                              const displayName =
                                staff?.display_name ?? row.display_name;
                              const metric = (
                                count: number,
                                points?: string,
                              ) => (
                                <span className={styles.funnelValues}>
                                  <Bidi dir="ltr">{String(count)}</Bidi>
                                  {points !== undefined && (
                                    <span
                                      className={
                                        points.startsWith('-')
                                          ? styles.negativePoints
                                          : undefined
                                      }
                                    >
                                      <Bidi dir="ltr">{points}</Bidi>
                                    </span>
                                  )}
                                </span>
                              );

                              return (
                                <tr key={row.sales_user_id}>
                                  <td className={styles.funnelName}>
                                    {displayName ? (
                                      <Bidi dir="auto">{displayName}</Bidi>
                                    ) : null}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(row.link_count)}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(row.registration_count)}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(row.approval_count)}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(row.first_payment_count)}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(
                                      row.acquisition_point_count,
                                      row.acquisition_points,
                                    )}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(
                                      row.refund_reversal_count,
                                      row.refund_reversal_points,
                                    )}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(
                                      row.point_deduction_count,
                                      row.point_deduction_points,
                                    )}
                                  </td>
                                  <td className={styles.numericCell}>
                                    {metric(
                                      row.po_adjustment_count,
                                      row.po_adjustment_points,
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Ledger Section */}
          <section
            className={styles.section}
            aria-label={m['workforce.report.ledger.title']}
          >
            <h2 className={styles.sectionTitle}>
              {m['workforce.report.ledger.title']}
            </h2>
            {filteredLedger.length === 0 ? (
              <p className={styles.metaText}>{m['workforce.report.empty']}</p>
            ) : (
              <div
                className={styles.tableWrapper}
                role="region"
                tabIndex={0}
                aria-label={m['workforce.report.ledger.title']}
              >
                <table className={`${styles.table} ${styles.ledgerTable}`}>
                  <thead>
                    <tr>
                      <th scope="col">
                        {m['workforce.report.ledger.column.points']}
                      </th>
                      <th scope="col">{m['workforce.report.ledger.title']}</th>
                      <th scope="col">
                        {m['staff.clientDirectory.assignment']} /{' '}
                        {m['forms.staffRole.sales']}
                      </th>
                      <th scope="col">
                        {m['workforce.report.ledger.column.reason']}
                      </th>
                      <th scope="col">
                        {m['workforce.report.ledger.column.actor']}
                      </th>
                      <th scope="col">
                        {m['workforce.report.ledger.column.effectiveMonth']}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLedger.map((entry, ledgerIndex) => {
                      const isNegative = entry.points.startsWith('-');
                      const isDisputeEntry =
                        entry.category === 'checkinDelay' &&
                        entry.points === '-0.50' &&
                        entry.reason_code === 'checkin_delay';
                      const rowIdentifier = isDisputeEntry
                        ? ledgerIndex
                        : entry.id;
                      const showOriginalMonth =
                        entry.original_month &&
                        entry.original_month !== entry.effective_month;
                      const isRecorded = entry.dispute_assignment_id
                        ? Boolean(recordedDisputes[entry.dispute_assignment_id])
                        : false;
                      const isDisputed =
                        entry.is_disputed === true || isRecorded;
                      const displayReason = entry.reason
                        ? entry.reason
                        : isDisputeEntry
                          ? null
                          : (automaticPenaltyReasonLabel(entry) ??
                            (entry.reason_code
                              ? reasonLabel(entry.reason_code)
                              : null));
                      const isDisputeFormOpen =
                        isDisputeEntry &&
                        openDisputeRowId === rowIdentifier &&
                        !isDisputed;

                      return (
                        <React.Fragment key={entry.id}>
                          <tr>
                            <td className={styles.numericCell}>
                              <span
                                className={
                                  isNegative ? styles.negativePoints : undefined
                                }
                              >
                                <Bidi dir="ltr">{entry.points}</Bidi>
                              </span>
                              <div className={styles.pointActions}>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`ledger-staff-${rowIdentifier}`}
                                  data-testid={`points-correct-${rowIdentifier}`}
                                  disabled={
                                    !postPointAdjustment || pointDialog !== null
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'correct',
                                      staff: staffForEntry(entry),
                                      entry,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.correct']}
                                </Button>
                                <Button
                                  variant="secondary"
                                  className={styles.rowAction}
                                  aria-describedby={`ledger-staff-${rowIdentifier}`}
                                  data-testid={`points-reattribute-${rowIdentifier}`}
                                  disabled={
                                    !reattributePointEntry ||
                                    pointDialog !== null ||
                                    targetsForEntry(entry).length === 0
                                  }
                                  onClick={() => {
                                    setPointFeedback(null);
                                    setPointDialog({
                                      operation: 'reattribute',
                                      entry,
                                    });
                                  }}
                                >
                                  {m['workforce.report.points.reattribute']}
                                </Button>
                                {isDisputeEntry && (
                                  <WorkforceLedgerDisputeEntry
                                    workspaceId={report?.workspace_id ?? ''}
                                    assignmentId={entry.dispute_assignment_id}
                                    isDisputed={isDisputed}
                                    isRecorded={isRecorded}
                                    locale={locale}
                                    messages={m}
                                    openDispute={openWorkforceCheckinDispute}
                                    isOpen={isDisputeFormOpen}
                                    onToggle={() =>
                                      setOpenDisputeRowId((current) =>
                                        current === rowIdentifier
                                          ? null
                                          : rowIdentifier,
                                      )
                                    }
                                  />
                                )}
                              </div>
                            </td>
                            <td>{categoryLabel(entry.category)}</td>
                            <td
                              id={`ledger-staff-${rowIdentifier}`}
                              className={styles.ledgerStaffCell}
                            >
                              {entry.staff_name ? (
                                <Bidi dir="auto">{entry.staff_name}</Bidi>
                              ) : null}
                            </td>
                            <td className={styles.metaText}>
                              {displayReason ? (
                                <Bidi dir="auto">{displayReason}</Bidi>
                              ) : null}
                              {entry.operation && (
                                <div>
                                  <Bidi dir="auto">
                                    {operationLabel(entry.operation)}
                                  </Bidi>
                                </div>
                              )}
                              {!isDisputeEntry &&
                                entry.original_entry_id &&
                                entry.original_entry_kind && (
                                  <div>
                                    <Bidi dir="auto">
                                      {categoryLabel(
                                        entry.original_entry_kind === 'earned'
                                          ? 'earned'
                                          : 'poAdjustment',
                                      )}
                                    </Bidi>{' '}
                                    <Bidi dir="ltr">
                                      {entry.original_entry_id}
                                    </Bidi>
                                  </div>
                                )}
                            </td>
                            <td
                              className={`${styles.metaText} ${styles.ledgerActorCell}`}
                            >
                              {entry.actor ? (
                                <Bidi dir="ltr">{entry.actor}</Bidi>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className={styles.ledgerMonthCell}>
                              <Bidi dir="ltr">{entry.effective_month}</Bidi>
                              {showOriginalMonth && (
                                <span className={styles.originalMonthBadge}>
                                  <Bidi dir="auto">
                                    {m[
                                      'workforce.report.ledger.originalMonth'
                                    ].replace(
                                      '{month}',
                                      entry.original_month ?? '',
                                    )}
                                  </Bidi>
                                </span>
                              )}
                            </td>
                          </tr>
                          {isDisputeFormOpen && entry.dispute_assignment_id && (
                            <tr
                              key={`${entry.id}-dispute-row`}
                              className={styles.disputeRow}
                              data-testid={`dispute-row-${rowIdentifier}`}
                            >
                              <td colSpan={6} className={styles.disputeCell}>
                                <div className={styles.disputeContainer}>
                                  <WorkforceLedgerDisputeForm
                                    workspaceId={report?.workspace_id ?? ''}
                                    assignmentId={entry.dispute_assignment_id}
                                    locale={locale}
                                    messages={m}
                                    openDispute={openWorkforceCheckinDispute}
                                    onClose={() => setOpenDisputeRowId(null)}
                                    onSuccess={(status) => {
                                      setOpenDisputeRowId(null);
                                      if (entry.dispute_assignment_id) {
                                        setRecordedDisputes((prev) => ({
                                          ...prev,
                                          [entry.dispute_assignment_id!]:
                                            status === 'ok',
                                        }));
                                      }
                                    }}
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {pointDialog && report && (
        <PointActionDialog
          operation={pointDialog.operation}
          staff={'staff' in pointDialog ? pointDialog.staff : null}
          entry={'entry' in pointDialog ? pointDialog.entry : null}
          targets={
            pointDialog.operation === 'reattribute'
              ? targetsForEntry(pointDialog.entry)
              : []
          }
          workspaceId={report.workspace_id}
          currentMonth={currentMonth}
          messages={m}
          postAction={postPointAdjustment}
          reattributeAction={reattributePointEntry}
          onClose={() => setPointDialog(null)}
          onSuccess={() => {
            setPointDialog(null);
            setPointFeedback('success');
          }}
        />
      )}
    </main>
  );
}
