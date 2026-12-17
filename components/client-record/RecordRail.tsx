import type { ReactNode } from 'react';
import { StatusPill, type StatusKey } from '../ds/StatusPill';
import { CopyField } from './CopyField';

export type RailRow = {
  key: string;
  label: string;
  /** plain text value (rendered bidi-isolated), or a node (pill, inline edit). */
  value: ReactNode;
  /** when set, a C24 copy button is rendered. */
  copy?: {
    value: string;
    field: string;
    copyLabel: string;
    copiedLabel: string;
    failedLabel?: string;
    actionLabel: string;
  };
  muted?: boolean;
};
export type RailGroup = { id: string; title: string; rows: RailRow[] };

/**
 * Record properties rail: collapsible groups (General / Package / Trainer / System), label -> value rows
 * (Twenty-style inspiration, S91-PO-5). Native details/summary keeps it keyboard and screen-reader complete.
 */
export function RecordRail({
  groups,
  label,
}: {
  groups: RailGroup[];
  label: string;
}) {
  return (
    <aside
      aria-label={label}
      className="min-w-0 lg:sticky lg:top-4 lg:self-start"
    >
      <div className="grid gap-1">
        {groups.map((group) => (
          <details
            key={group.id}
            open
            className="group min-w-0 pt-1 first:pt-0"
          >
            <summary className="flex min-h-[var(--hit-min)] cursor-pointer list-none items-center justify-between gap-2 text-footnote font-semibold uppercase tracking-wide text-label-secondary marker:hidden [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-ring">
              {group.title}
              <svg
                aria-hidden
                width="12"
                height="12"
                viewBox="0 0 12 12"
                className="transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:rotate-90"
              >
                <path
                  d="M4 2l4 4-4 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </summary>
            <dl className="m-0 grid gap-0 pb-2">
              {group.rows.map((row) => (
                <div
                  key={row.key}
                  className="grid min-h-9 grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-1"
                >
                  <dt className="text-footnote text-label-secondary">
                    {row.label}
                  </dt>
                  <dd className="m-0 flex min-w-0 items-center justify-between gap-2">
                    <span
                      className={`min-w-0 break-words text-subheadline ${row.muted ? 'text-label-secondary' : 'text-label'}`}
                    >
                      {typeof row.value === 'string' ? (
                        <bdi>{row.value}</bdi>
                      ) : (
                        row.value
                      )}
                    </span>
                    {row.copy && (
                      <CopyField
                        value={row.copy.value}
                        field={row.copy.field}
                        copyLabel={row.copy.copyLabel}
                        copiedLabel={row.copy.copiedLabel}
                        failedLabel={row.copy.failedLabel}
                        actionLabel={row.copy.actionLabel}
                      />
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </aside>
  );
}

export function Pill({
  status,
  children,
}: {
  status: StatusKey | null;
  children: ReactNode;
}) {
  return status ? (
    <StatusPill status={status} dot>
      {children}
    </StatusPill>
  ) : (
    <span>{children}</span>
  );
}
