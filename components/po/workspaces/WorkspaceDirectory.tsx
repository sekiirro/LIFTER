'use client';

/*
 * Platform workspace directory (P5-1). Designed from scratch (W9): one scannable table on desktop
 * (workspace · team · clients · net collected · capacity · created) and a stacked list on phones,
 * server-side search / sort / paging for thousands of workspaces, every row opens the workspace
 * studio. Capacity shows "not available yet" until PO-BG-01 lands — never "unlimited" by default.
 */
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type {
  WorkspaceDirectory as Directory,
  WorkspaceDirectoryRow,
  WorkspaceFilter,
  WorkspaceSort,
} from '../../../lib/platform-owner/workspaces';
import { integer, money } from '../overview/format';
import { CapacityMeter } from './CapacityMeter';
import { CreateWorkspace } from './CreateWorkspace';
import './workspaces.css';

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? '')
      .join('')
      .toLocaleUpperCase() || '—'
  );
}

export function WorkspaceDirectory({
  directory,
  preview = false,
}: {
  directory: Directory;
  preview?: boolean;
}) {
  const { locale, dir, m } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const pathname = usePathname() ?? '/workspaces';
  const { query } = directory;
  const [search, setSearch] = useState(query.q);

  const go = (next: Partial<typeof query>) => {
    const merged = { ...query, ...next };
    const params = new URLSearchParams();
    if (merged.q) params.set('q', merged.q);
    if (merged.sort !== 'name') params.set('sort', merged.sort);
    if (merged.status !== 'active') params.set('status', merged.status);
    if (merged.page > 1) params.set('page', String(merged.page));
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };
  const studio = (id: string) =>
    preview
      ? `/showcase/platform/workspaces/${encodeURIComponent(id)}`
      : `/workspaces/${encodeURIComponent(id)}`;
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const count = (n: number, one: string, many: string) =>
    n === 1 ? one : fill(many, { n: integer(n, locale) });
  const team = (row: WorkspaceDirectoryRow) =>
    row.staff.workspace_owner + row.staff.trainer + row.staff.sales === 0
      ? t.wdNoTeam
      : fill(t.wdTeam, {
          wo: count(row.staff.workspace_owner, t.wdOwners1, t.wdOwnersN),
          tr: count(row.staff.trainer, t.wdTrainers1, t.wdTrainersN),
          sa: count(row.staff.sales, t.wdSales1, t.wdSalesN),
        });

  const summary = [
    directory.summary.workspaces !== null
      ? fill(t.wdTotal, { n: integer(directory.summary.workspaces, locale) })
      : null,
    directory.summary.collecting !== null
      ? fill(t.wdCollecting, {
          n: integer(directory.summary.collecting, locale),
        })
      : null,
    directory.summary.createdThisMonth !== null
      ? fill(t.wdNewThisMonth, {
          n: integer(directory.summary.createdThisMonth, locale),
        })
      : null,
  ].filter(Boolean);

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    go({ q: search.trim(), page: 1 });
  };

  return (
    <main className="po-wd" dir={dir} data-workspaces-page="">
      <header className="po-wd-head">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">{t.workspaces}</h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.wdLead}
          </p>
          {summary.length ? (
            <p className="m-0 text-footnote text-label-secondary tabular-nums">
              {summary.join(' · ')}
            </p>
          ) : null}
        </div>
        <CreateWorkspace locale={locale} preview={preview} />
      </header>

      <div className="po-wd-toolbar">
        <form role="search" onSubmit={onSearch} className="po-wd-search">
          <Search size={16} aria-hidden className="po-wd-search-icon" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t.wdSearch}
            placeholder={t.wdSearch}
            maxLength={120}
            enterKeyHint="search"
          />
        </form>
        <SegmentedControl<WorkspaceSort>
          aria-label={t.wdSort}
          size="sm"
          value={query.sort}
          onValueChange={(sort) => go({ sort, page: 1 })}
          segments={[
            { value: 'name', label: t.wdSortName },
            { value: 'newest', label: t.wdSortNewest },
            { value: 'collections', label: t.wdSortCollections },
          ]}
        />
        <SegmentedControl<WorkspaceFilter>
          aria-label={t.wdStatusFilter}
          size="sm"
          value={query.status}
          onValueChange={(status) => go({ status, page: 1 })}
          segments={[
            { value: 'active', label: t.wdStatusActive },
            { value: 'archived', label: t.wdStatusArchived },
            { value: 'suspended', label: t.wdStatusSuspended },
          ]}
        />
      </div>

      {!directory.reportingAvailable ? (
        <p className="m-0 text-footnote text-label-secondary" role="note">
          {t.wdReportingDown}
        </p>
      ) : null}

      {directory.rows.length === 0 ? (
        <div className="po-wd-empty">
          <p className="m-0 text-body text-label">
            {query.q
              ? fill(t.wdEmptySearch, { q: query.q })
              : m['s93.ws.empty']}
          </p>
          {query.q ? (
            <button
              type="button"
              className="po-link-btn"
              onClick={() => {
                setSearch('');
                go({ q: '', page: 1 });
              }}
            >
              {t.wdClear}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="po-wd-surface">
          <table className="po-wd-table">
            <thead>
              <tr>
                <th scope="col">{t.wdColWorkspace}</th>
                <th scope="col">{t.wdColTeam}</th>
                <th scope="col" className="num">
                  {t.wdColClients}
                </th>
                <th scope="col" className="num">
                  <span className="block">{t.wdColCollected}</span>
                  <span className="po-wd-th-sub">{t.wdAllTime}</span>
                </th>
                <th scope="col">{t.wdColCapacity}</th>
                <th scope="col">{t.wdColCreated}</th>
              </tr>
            </thead>
            <tbody>
              {directory.rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">
                    <Link href={studio(row.id)} className="po-wd-name">
                      <span className="po-wd-tile" aria-hidden>
                        {initials(row.name)}
                      </span>
                      <span className="min-w-0">
                        <span className="po-wd-title">
                          <bdi>{row.name}</bdi>
                          {row.status !== 'active' ? (
                            <span
                              className="po-wd-status"
                              data-status={row.status}
                            >
                              {row.status === 'suspended'
                                ? t.wdStatusSuspended
                                : t.wdStatusArchived}
                            </span>
                          ) : null}
                        </span>
                        <span className="po-wd-slug" dir="ltr">
                          {row.slug}
                        </span>
                      </span>
                    </Link>
                  </th>
                  <td className="po-wd-muted">{team(row)}</td>
                  <td className="num">{integer(row.clients, locale)}</td>
                  <td className="num">
                    <span className="block font-semibold">
                      {money(row.collectedEgp, 'EGP', locale)}
                    </span>
                    {row.pendingFx > 0 ? (
                      <span className="po-wd-pending">
                        {fill(t.ccPendingShort, {
                          n: integer(row.pendingFx, locale),
                        })}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <CapacityMeter capacity={row.capacity} compact />
                  </td>
                  <td className="po-wd-muted">
                    {dateFormat.format(new Date(row.createdAt))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {directory.pageCount > 1 ? (
        <nav className="po-wd-pager" aria-label={t.wdPagination}>
          <button
            type="button"
            className="po-wd-page-btn"
            disabled={query.page <= 1}
            onClick={() => go({ page: query.page - 1 })}
            aria-label={t.wdPrev}
          >
            <ChevronLeft size={18} aria-hidden className="po-flip" />
          </button>
          <span className="text-footnote text-label-secondary tabular-nums">
            {fill(t.wdPage, {
              page: integer(query.page, locale),
              pages: integer(directory.pageCount, locale),
            })}
          </span>
          <button
            type="button"
            className="po-wd-page-btn"
            disabled={query.page >= directory.pageCount}
            onClick={() => go({ page: query.page + 1 })}
            aria-label={t.wdNext}
          >
            <ChevronRight size={18} aria-hidden className="po-flip" />
          </button>
        </nav>
      ) : null}
    </main>
  );
}
