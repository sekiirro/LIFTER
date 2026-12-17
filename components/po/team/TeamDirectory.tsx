'use client';

/*
 * Platform people directory (P7-2). Designed from scratch (W9): one row per person with every
 * workspace they belong to on that row (a trainer in three workspaces is one person, never three
 * rows), role filter, workspace filter (from a workspace's People section or a row chip), server
 * paging for ~20k staff. Name search waits for PO-BG-18 and says so instead of pretending.
 */
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { Button } from '../../ds/Button';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  teamHref,
  type TeamDirectory as Directory,
  type TeamPerson,
  type TeamRole,
  type TeamRoleFilter,
} from '../../../lib/platform-owner/team';
import { integer } from '../overview/format';
import { CreateStaff } from './CreateStaff';
import '../workspaces/workspaces.css';
import './team.css';

export function initials(name: string) {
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

export function useRoleLabel() {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  return (role: TeamRole) =>
    role === 'workspace_owner'
      ? t.stRoleWo
      : role === 'trainer'
        ? t.stRoleTrainer
        : t.stRoleSales;
}

const VISIBLE_CHIPS = 2;

export function TeamDirectory({
  directory,
  previewWorkspaces,
}: {
  directory: Directory;
  previewWorkspaces?: { id: string; name: string }[];
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const pathname = usePathname() ?? '/team';
  const roleLabel = useRoleLabel();
  const { query } = directory;
  const [search, setSearch] = useState(query.q);
  const base = previewWorkspaces ? '/showcase/platform/team' : '/team';
  const href = (next: Parameters<typeof teamHref>[2]) =>
    teamHref(pathname, query, next);
  const person = (id: string) => `${base}/${encodeURIComponent(id)}`;
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const n = (value: number | null) =>
    value === null ? '—' : integer(value, locale);
  const filtered = query.role !== 'all' || Boolean(query.workspace);

  return (
    <main className="po-wd" dir={dir} data-team-page="">
      <header className="po-wd-head">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">{t.people}</h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.tmLead}
          </p>
          <p className="m-0 text-footnote text-label-secondary tabular-nums">
            {fill(t.tmSummary, {
              wo: n(directory.summary.workspace_owner),
              tr: n(directory.summary.trainer),
              sa: n(directory.summary.sales),
            })}
          </p>
        </div>
        <CreateStaff locale={locale} previewWorkspaces={previewWorkspaces} />
      </header>

      <form
        className="po-wd-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          router.push(href({ q: search.trim(), page: 1 }));
        }}
      >
        <div
          className="po-wd-search"
          data-disabled={!directory.searchAvailable || undefined}
        >
          <Search size={16} aria-hidden className="po-wd-search-icon" />
          <input
            type="search"
            aria-label={t.tmSearch}
            placeholder={t.tmSearch}
            disabled={!directory.searchAvailable}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="gray"
          size="sm"
          disabled={!directory.searchAvailable}
        >
          {t.tmSearchSubmit}
        </Button>
        <SegmentedControl<TeamRoleFilter>
          aria-label={t.tmRoleFilter}
          size="sm"
          value={query.role}
          onValueChange={(role) => router.push(href({ role, page: 1 }))}
          segments={[
            { value: 'all', label: t.tmAll },
            { value: 'workspace_owner', label: t.tmOwners },
            { value: 'trainer', label: t.tmTrainers },
            { value: 'sales', label: t.tmSalesTab },
          ]}
        />
      </form>
      {!directory.searchAvailable ? (
        <p className="m-0 -mt-2 text-footnote text-label-secondary">
          {t.tmSearchWaiting}
        </p>
      ) : null}

      {query.workspace ? (
        <div className="po-tm-filter">
          <span className="text-subheadline text-label">
            {fill(t.tmInWorkspace, { name: directory.workspaceName ?? '—' })}
          </span>
          <Link
            href={href({ workspace: null, page: 1 })}
            className="po-tm-filter-clear"
            aria-label={t.tmClearWorkspace}
          >
            <X size={14} aria-hidden />
          </Link>
        </div>
      ) : null}

      {directory.rows.length === 0 ? (
        <div className="po-wd-empty">
          <p className="m-0 text-body text-label">
            {filtered ? t.tmEmpty : t.tmEmptyAll}
          </p>
          {filtered ? (
            <Link href={pathname} className="po-link-btn">
              {t.tmClear}
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="po-wd-surface">
          <table className="po-wd-table po-tm-table">
            <thead>
              <tr>
                <th scope="col">{t.tmColPerson}</th>
                <th scope="col">{t.tmColWorkspaces}</th>
                <th scope="col" className="num">
                  {t.tmColClients}
                </th>
                <th scope="col">{t.tmColJoined}</th>
              </tr>
            </thead>
            <tbody>
              {directory.rows.map((row) => (
                <PersonRow
                  key={row.userId}
                  row={row}
                  href={person(row.userId)}
                  workspaceHref={(id) => href({ workspace: id, page: 1 })}
                  roleLabel={roleLabel(row.role)}
                  joined={dateFormat.format(new Date(row.createdAt))}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {directory.pageCount > 1 ? (
        <nav className="po-wd-pager" aria-label={t.wdPagination}>
          <Link
            className="po-wd-page-btn"
            aria-disabled={query.page <= 1 || undefined}
            tabIndex={query.page <= 1 ? -1 : undefined}
            href={href({ page: Math.max(1, query.page - 1) })}
            aria-label={t.wdPrev}
          >
            <ChevronLeft size={18} aria-hidden className="po-flip" />
          </Link>
          <span className="text-footnote text-label-secondary tabular-nums">
            {fill(t.wdPage, {
              page: integer(query.page, locale),
              pages: integer(directory.pageCount, locale),
            })}
          </span>
          <Link
            className="po-wd-page-btn"
            aria-disabled={query.page >= directory.pageCount || undefined}
            tabIndex={query.page >= directory.pageCount ? -1 : undefined}
            href={href({ page: Math.min(directory.pageCount, query.page + 1) })}
            aria-label={t.wdNext}
          >
            <ChevronRight size={18} aria-hidden className="po-flip" />
          </Link>
        </nav>
      ) : null}
    </main>
  );
}

function PersonRow({
  row,
  href,
  workspaceHref,
  roleLabel,
  joined,
}: {
  row: TeamPerson;
  href: string;
  workspaceHref: (id: string) => string;
  roleLabel: string;
  joined: string;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const active = row.memberships.filter((m) => m.active);
  const former = row.memberships.length - active.length;
  return (
    <tr>
      <th scope="row">
        <Link href={href} className="po-wd-name">
          <span
            className="po-wd-tile po-tm-avatar"
            data-role={row.role}
            aria-hidden
          >
            {initials(row.name)}
          </span>
          <span className="min-w-0">
            <span className="po-wd-title">
              <bdi>{row.name}</bdi>
            </span>
            {row.email ? (
              <span className="block truncate text-footnote text-label-secondary">
                <bdi>{row.email}</bdi>
              </span>
            ) : null}
            <span className="po-tm-role" data-role={row.role}>
              {roleLabel}
            </span>
          </span>
        </Link>
      </th>
      <td>
        {active.length === 0 ? (
          <span className="po-wd-muted">{t.tmNoWorkspace}</span>
        ) : (
          <ul className="po-tm-chips">
            {active.slice(0, VISIBLE_CHIPS).map((m) => (
              <li key={m.workspaceId}>
                <Link
                  href={workspaceHref(m.workspaceId)}
                  className="po-tm-chip"
                >
                  <bdi>{m.workspaceName}</bdi>
                </Link>
              </li>
            ))}
            {active.length > VISIBLE_CHIPS ? (
              <li className="po-tm-more">
                {fill(t.tmMore, {
                  n: integer(active.length - VISIBLE_CHIPS, locale),
                })}
              </li>
            ) : null}
          </ul>
        )}
        {former > 0 ? (
          <span className="po-tm-former">
            {fill(t.tmFormer, { n: integer(former, locale) })}
          </span>
        ) : null}
      </td>
      <td className="num">
        {row.activeClients === null ? (
          <span className="po-wd-muted" aria-hidden>
            —
          </span>
        ) : (
          integer(row.activeClients, locale)
        )}
      </td>
      <td className="po-wd-muted">{joined}</td>
    </tr>
  );
}
