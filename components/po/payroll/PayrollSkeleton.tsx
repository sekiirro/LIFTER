'use client';

import { Skeleton } from '../../ds/Skeleton';
import { useShellCopy } from '../../shell/wo/hooks';
import './payroll.css';

const DEFAULT_ROW_COUNT = 10;

const SKELETON_GRID =
  'minmax(168px, 1.4fr) minmax(124px, 1fr) minmax(76px, 0.6fr) minmax(98px, 0.8fr) minmax(86px, 0.68fr) minmax(88px, 0.68fr) minmax(102px, 0.82fr) minmax(112px, 0.88fr)';

export function PayrollTableSkeleton({
  rows = DEFAULT_ROW_COUNT,
  colWidthsCss = SKELETON_GRID,
  colCount = 8,
  colKeys,
}: {
  rows?: number;
  colWidthsCss?: string;
  colCount?: number;
  colKeys?: readonly string[];
}) {
  const cols = colKeys ?? Array.from({ length: colCount }, (_, i) => `c${i}`);
  return (
    <div className="po-pr-surface" aria-busy="true">
      <div className="po-pr-scroll">
        <div
          className="po-pr-table"
          style={
            {
              '--po-pr-cols': colWidthsCss,
              '--po-pr-min': `${Math.max(620, cols.length * 108)}px`,
            } as React.CSSProperties
          }
        >
          <div className="po-pr-row po-pr-head" aria-hidden="true">
            {cols.map((key, idx) => (
              <div
                key={key}
                className={`po-pr-cell ${
                  key === 'baseSalary' ||
                  key === 'bonuses' ||
                  key === 'deductions' ||
                  key === 'netSalary' ||
                  (!colKeys && idx >= 3 && idx <= 6)
                    ? 'po-pr-col-num'
                    : ''
                }`}
              >
                <Skeleton className="h-3 w-16 rounded" />
              </div>
            ))}
          </div>

          <div className="po-pr-body" aria-hidden="true">
            {Array.from({ length: rows }, (_, rIdx) => (
              <div key={rIdx} className="po-pr-row po-pr-skel-row">
                {cols.map((key, cIdx) => {
                  const isFirst =
                    key === 'employee' || (!colKeys && cIdx === 0);
                  const isWs = key === 'workspace' || (!colKeys && cIdx === 1);
                  const isRole = key === 'role' || (!colKeys && cIdx === 2);
                  const isStatus =
                    key === 'status' || (!colKeys && cIdx === cols.length - 1);
                  const isNum =
                    key === 'baseSalary' ||
                    key === 'bonuses' ||
                    key === 'deductions' ||
                    key === 'netSalary' ||
                    (!colKeys && cIdx >= 3 && cIdx <= 6);

                  if (isFirst) {
                    return (
                      <div key={key} className="po-pr-cell">
                        <div className="po-pr-emp">
                          <Skeleton className="size-8 shrink-0 rounded-full" />
                          <div className="grid min-w-0 gap-1.5">
                            <Skeleton
                              className="h-3.5 rounded"
                              style={{ width: rIdx % 2 === 0 ? 116 : 92 }}
                            />
                            <Skeleton className="h-2.5 w-14 rounded md:hidden" />
                          </div>
                        </div>
                      </div>
                    );
                  }
                  if (isWs) {
                    return (
                      <div key={key} className="po-pr-cell">
                        <Skeleton
                          className="h-6 rounded-full"
                          style={{ width: rIdx % 3 === 0 ? 118 : 94 }}
                        />
                      </div>
                    );
                  }
                  if (isRole) {
                    return (
                      <div key={key} className="po-pr-cell">
                        <Skeleton className="h-6 w-16 rounded-full" />
                      </div>
                    );
                  }
                  if (isStatus) {
                    return (
                      <div key={key} className="po-pr-cell po-pr-status-cell">
                        <Skeleton className="h-6 w-24 rounded-full" />
                      </div>
                    );
                  }
                  if (isNum) {
                    return (
                      <div key={key} className="po-pr-cell po-pr-col-num">
                        <Skeleton
                          className="h-3.5 rounded"
                          style={{
                            width: cIdx === 4 || cIdx === 5 ? 32 : 76,
                          }}
                        />
                      </div>
                    );
                  }
                  return (
                    <div key={key} className="po-pr-cell">
                      <Skeleton className="h-3.5 w-16 rounded" />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PayrollSkeleton() {
  const { dir, s } = useShellCopy();

  return (
    <main
      className="po-pr-page"
      dir={dir}
      role="status"
      aria-live="polite"
      aria-label={s.loadingPage}
      data-testid="payroll-skeleton"
    >
      {/* PageHeader geometry match */}
      <div
        className="flex flex-wrap items-center justify-between gap-4"
        aria-hidden="true"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton className="size-9 shrink-0 rounded-[10px]" />
          <div className="grid gap-1.5">
            <Skeleton className="h-7 w-28 rounded-md" />
            <Skeleton className="h-4 w-36 rounded" />
          </div>
        </div>
        <div className="po-pr-head-actions">
          <Skeleton className="h-[38px] w-[204px] rounded-[var(--radius-lg)]" />
        </div>
      </div>

      {/* 4 KPI Cards geometry match */}
      <section className="po-pr-kpis" aria-hidden="true">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="po-pr-kpi">
            <div className="po-pr-kpi-top">
              <Skeleton className="h-3.5 w-24 rounded" />
              <Skeleton className="size-7 rounded-lg" />
            </div>
            <div className="po-pr-kpi-values">
              <Skeleton className="h-6 w-32 rounded-md" />
            </div>
            <Skeleton className="h-3 w-16 rounded" />
          </div>
        ))}
      </section>

      {/* Toolbar + Table geometry match */}
      <section className="ct-shell" aria-hidden="true">
        <div className="ct-toolbar">
          <div className="po-pr-toolbar-row">
            <div className="po-pr-search-wrap">
              <Skeleton className="h-[38px] w-full rounded-[10px]" />
            </div>
            <div className="po-pr-toolbar-actions">
              <Skeleton className="h-9 w-[86px] rounded-[var(--radius-lg)]" />
              <Skeleton className="h-9 w-[96px] rounded-[var(--radius-lg)]" />
            </div>
          </div>
        </div>

        <PayrollTableSkeleton />

        <div className="ct-footer">
          <Skeleton className="h-3.5 w-40 rounded" />
          <div className="flex items-center gap-2">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="size-8 rounded-full" />
          </div>
        </div>
      </section>
    </main>
  );
}
