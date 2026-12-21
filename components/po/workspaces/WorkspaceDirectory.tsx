'use client';

import { Building2, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import { searchWorkspacesAction } from '../../../app/(app)/workspaces/actions';
import { buttonVariants } from '../../ds/Button';
import { PageHeader } from '../../ds/PageHeader';
import FaviconSearch, {
  type FaviconSearchResult,
} from '../../ui/FaviconSearch';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { ThemeStyle } from '../../priorities/shared';
import { AdaptiveSegments } from '../shell/AdaptiveSegments';
import { useShellCopy } from '../../shell/wo/hooks';
import { useMediaQuery } from '../../shell/wo/useMediaQuery';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type {
  WorkspaceDirectory as Directory,
  WorkspaceDirectoryRow,
  WorkspaceFilter,
  WorkspaceSort,
} from '../../../lib/platform-owner/workspaces';
import type { WorkspaceSearchHit } from '../../../lib/platform-owner/workspaces.server';
import { integer, money } from '../overview/format';
import { CapacityMeter } from './CapacityMeter';
import { CreateWorkspace } from './CreateWorkspace';
import './workspaces.css';
import './workspace-directory.css';

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? '')
      .join('')
      .toLocaleUpperCase() || '\u2014'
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
  const { query, rows } = directory;
  const docked = useMediaQuery('(min-width: 1360px)');
  const [pending, startTransition] = useTransition();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogId, setDialogId] = useState<string | null>(null);
  const [searchValue, setSearchValue] = useState(query.q);
  const [prevQueryQ, setPrevQueryQ] = useState(query.q);
  if (query.q !== prevQueryQ) {
    setPrevQueryQ(query.q);
    setSearchValue(query.q);
  }
  const [searchHits, setSearchHits] = useState<WorkspaceSearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchSeq = useRef(0);
  const pendingSelect = useRef<{ id: string; openDialog: boolean } | null>(
    null,
  );
  const opener = useRef<HTMLButtonElement>(null);
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0];
  const dialogRow = rows.find((row) => row.id === dialogId);
  const detailsId = 'workspace-directory-details';

  function go(next: Partial<typeof query>) {
    const merged = { ...query, ...next };
    const params = new URLSearchParams();
    if (merged.q) params.set('q', merged.q);
    if (merged.sort !== 'name') params.set('sort', merged.sort);
    if (merged.status !== 'active') params.set('status', merged.status);
    if (merged.page > 1) params.set('page', String(merged.page));
    const qs = params.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
  }

  useEffect(() => {
    const trimmed = searchValue.trim();
    if (!trimmed || preview) return;
    const seq = ++searchSeq.current;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      void searchWorkspacesAction(trimmed)
        .then((res) => {
          if (seq !== searchSeq.current) return;
          setSearchHits(res.status === 'ok' ? res.items : []);
        })
        .catch(() => {
          if (seq !== searchSeq.current) return;
          setSearchHits([]);
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearchLoading(false);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchValue, preview]);

  const effectiveHits = useMemo(() => {
    const trimmed = searchValue.trim();
    if (!trimmed) return [];
    if (preview) {
      const lower = trimmed.toLowerCase();
      return rows
        .filter(
          (r) =>
            r.name.toLowerCase().includes(lower) ||
            r.slug.toLowerCase().includes(lower),
        )
        .slice(0, 12)
        .map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
          status: r.status,
        }));
    }
    return searchHits;
  }, [searchValue, preview, rows, searchHits]);

  useEffect(() => {
    const pendingTarget = pendingSelect.current;
    if (!pendingTarget) return;
    const match = rows.find((row) => row.id === pendingTarget.id);
    if (!match) return;
    pendingSelect.current = null;
    setSelectedId(match.id);
    if (pendingTarget.openDialog && !docked) {
      setDialogId(match.id);
    }
    requestAnimationFrame(() => {
      const btn = document.querySelector<HTMLButtonElement>(
        `[data-ws-row-id="${CSS.escape(match.id)}"]`,
      );
      btn?.scrollIntoView({ block: 'nearest' });
      btn?.focus({ preventScroll: true });
    });
  }, [rows, docked]);

  function navigateRows(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const offsets: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: rows.length - 1,
    };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    const next = Math.max(0, Math.min(rows.length - 1, offset));
    const row = rows[next];
    if (!row) return;
    event.preventDefault();
    setSelectedId(row.id);
    event.currentTarget
      .closest('ul')
      ?.querySelectorAll('button')
      [next]?.focus();
  }

  const studio = (id: string) =>
    `${preview ? '/showcase/platform' : ''}/workspaces/${encodeURIComponent(id)}`;
  const scoped = (path: string, id: string) =>
    `${preview ? '/showcase/platform' : ''}${path}?workspace=${encodeURIComponent(id)}`;
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const formatCount = (value: number) => integer(value, locale);
  const statusLabels = useMemo(
    () => ({
      active: t.wdStatusActive,
      archived: t.wdStatusArchived,
      suspended: t.wdStatusSuspended,
    }),
    [t.wdStatusActive, t.wdStatusArchived, t.wdStatusSuspended],
  );
  const searchResults = useMemo<FaviconSearchResult[]>(
    () =>
      effectiveHits.map((hit) => ({
        id: hit.id,
        title: hit.name,
        description: hit.slug,
        descriptionDir: 'ltr',
        monogram: initials(hit.name),
        badge:
          hit.status !== query.status ? statusLabels[hit.status] : undefined,
      })),
    [effectiveHits, query.status, statusLabels],
  );

  function handleSelectSuggestion(result: FaviconSearchResult) {
    const hit = effectiveHits.find((item) => item.id === result.id);
    if (!hit) return;
    setSearchValue(hit.name);
    const onCurrentPage =
      hit.status === query.status && rows.some((row) => row.id === hit.id);
    if (onCurrentPage) {
      setSelectedId(hit.id);
      if (!docked) setDialogId(hit.id);
      requestAnimationFrame(() => {
        const btn = document.querySelector<HTMLButtonElement>(
          `[data-ws-row-id="${CSS.escape(hit.id)}"]`,
        );
        btn?.scrollIntoView({ block: 'nearest' });
      });
      return;
    }
    pendingSelect.current = { id: hit.id, openDialog: !docked };
    go({ q: hit.slug, status: hit.status, page: 1 });
  }
  const summary = [
    directory.summary.workspaces !== null
      ? fill(t.wdTotal, { n: formatCount(directory.summary.workspaces) })
      : null,
    directory.summary.collecting !== null
      ? fill(t.wdCollecting, { n: formatCount(directory.summary.collecting) })
      : null,
    directory.summary.createdThisMonth !== null
      ? fill(t.wdNewThisMonth, {
          n: formatCount(directory.summary.createdThisMonth),
        })
      : null,
  ].filter(Boolean);
  const count = (n: number, one: string, many: string) =>
    n === 1 ? one : fill(many, { n: formatCount(n) });
  const team = (row: WorkspaceDirectoryRow) => [
    count(row.staff.workspace_owner, t.wdOwners1, t.wdOwnersN),
    count(row.staff.trainer, t.wdTrainers1, t.wdTrainersN),
    count(row.staff.sales, t.wdSales1, t.wdSalesN),
  ];

  const details = (row: WorkspaceDirectoryRow) => (
    <div className="po-dir-details">
      <div className="po-dir-identity">
        <span className="po-wd-tile" aria-hidden="true">
          {initials(row.name)}
        </span>
        <div className="min-w-0 text-start">
          <h2 id={docked ? detailsId : undefined}>
            <bdi>{row.name}</bdi>
          </h2>
          <span className="po-dir-meta">
            <bdi dir="ltr">{row.slug}</bdi>
          </span>
        </div>
      </div>
      <Link
        className={buttonVariants({ size: 'md' })}
        href={studio(row.id)}
        prefetch={false}
      >
        {t.wsOpenStudio}
        <ChevronRight size={16} className="po-flip" aria-hidden="true" />
      </Link>
      <div className="po-dir-actions">
        <Link
          className="po-link-btn"
          href={scoped('/clients', row.id)}
          prefetch={false}
        >
          {t.clients}
        </Link>
        <Link
          className="po-link-btn"
          href={scoped('/team', row.id)}
          prefetch={false}
        >
          {t.people}
        </Link>
        <Link
          className="po-link-btn"
          href={scoped('/revenue', row.id)}
          prefetch={false}
        >
          {t.finance}
        </Link>
      </div>
      <dl className="po-dir-facts">
        <div>
          <dt>{t.wdStatusFilter}</dt>
          <dd>{statusLabels[row.status]}</dd>
        </div>
        <div>
          <dt>{t.wdColCreated}</dt>
          <dd>
            <time dateTime={row.createdAt}>
              <bdi>{dateFormat.format(new Date(row.createdAt))}</bdi>
            </time>
          </dd>
        </div>
        <div>
          <dt>{t.wdColClients}</dt>
          <dd className="tabular-nums">
            <bdi>{formatCount(row.clients)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t.wdColTeam}</dt>
          <dd>
            <ul>
              {team(row).map((value) => (
                <li key={value}>{value}</li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>
            {t.wdColCollected}
            <span className="po-dir-meta">{t.wdAllTime}</span>
          </dt>
          <dd>
            {directory.reportingAvailable ? (
              <bdi className="tabular-nums">
                {money(row.collectedEgp, 'EGP', locale)}
              </bdi>
            ) : (
              '\u2014'
            )}
            {row.pendingFx > 0 ? (
              <span className="po-dir-meta">
                {fill(t.ccPendingShort, { n: formatCount(row.pendingFx) })}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="po-dir-capacity">
          <dt>{t.wdColCapacity}</dt>
          <dd>
            <CapacityMeter capacity={row.capacity} />
          </dd>
        </div>
      </dl>
    </div>
  );

  return (
    <main className="po-dir" dir={dir} data-workspaces-page="">
      <ThemeStyle />
      <PageHeader
        icon={<Building2 />}
        title={t.workspaces}
        subtitle={summary.length ? summary.join(' \u00b7 ') : t.wdLead}
      />
      <div className="po-dir-toolbar" aria-busy={pending}>
        <div className="po-dir-search-box" role="search">
          <FaviconSearch
            dir={dir}
            value={searchValue}
            onValueChange={(next) => {
              setSearchValue(next);
              if (!next.trim()) {
                searchSeq.current += 1;
                setSearchHits([]);
                setSearchLoading(false);
              }
            }}
            onSelect={handleSelectSuggestion}
            onSubmit={(nextQ) => go({ q: nextQ, page: 1 })}
            onClear={() => {
              searchSeq.current += 1;
              setSearchHits([]);
              setSearchLoading(false);
              if (query.q) go({ q: '', page: 1 });
            }}
            results={searchResults}
            loading={Boolean(searchValue.trim()) && !preview && searchLoading}
            ariaLabel={t.wdSearch}
            placeholder={t.wdSearch}
            clearLabel={t.wdClear}
            groupLabel={t.workspaces}
            emptyMessage={
              searchValue.trim()
                ? fill(t.wdEmptySearch, { q: searchValue.trim() })
                : m['s93.ws.empty']
            }
            loadingMessage={t.loading}
          />
        </div>
        <AdaptiveSegments<WorkspaceFilter>
          aria-label={t.wdStatusFilter}
          value={query.status}
          onValueChange={(status) => go({ status, page: 1 })}
          segments={(['active', 'suspended', 'archived'] as const).map(
            (value) => ({ value, label: statusLabels[value] }),
          )}
        />
        <AdaptiveSegments<WorkspaceSort>
          aria-label={t.wdSort}
          value={query.sort}
          onValueChange={(sort) => go({ sort, page: 1 })}
          segments={[
            { value: 'name', label: t.wdSortName },
            { value: 'newest', label: t.wdSortNewest },
            { value: 'collections', label: t.wdSortCollections },
          ]}
        />
        <CreateWorkspace locale={locale} preview={preview} />
      </div>
      {!directory.reportingAvailable ? (
        <p className="po-dir-note" role="note">
          {t.wdReportingDown}
        </p>
      ) : null}
      <div
        className="po-dir-layout"
        data-has-results={rows.length > 0}
        aria-busy={pending}
      >
        <section className="po-dir-list" aria-label={t.workspaces}>
          <div className="po-dir-listhead" role="status">
            <span>{statusLabels[query.status]}</span>
            <span>{fill(t.wdTotal, { n: formatCount(directory.total) })}</span>
          </div>
          {rows.length ? (
            <ul className="po-dir-rows">
              {rows.map((row, index) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="po-dir-row"
                    data-ws-row-id={row.id}
                    aria-current={
                      (docked ? selected?.id : selectedId) === row.id
                        ? 'true'
                        : undefined
                    }
                    aria-haspopup={docked ? undefined : 'dialog'}
                    tabIndex={selected?.id === row.id ? 0 : -1}
                    onKeyDown={(event) => navigateRows(event, index)}
                    onClick={(event) => {
                      setSelectedId(row.id);
                      if (!docked) {
                        opener.current = event.currentTarget;
                        setDialogId(row.id);
                      }
                    }}
                  >
                    <span className="po-wd-tile" aria-hidden="true">
                      {initials(row.name)}
                    </span>
                    <span className="po-dir-rowname">
                      <span className="po-dir-rowtitle">
                        <bdi>{row.name}</bdi>
                      </span>
                      <span className="po-dir-meta">
                        <bdi dir="ltr">{row.slug}</bdi>
                      </span>
                    </span>
                    <span className="po-dir-rowcount">
                      <span className="tabular-nums">
                        <bdi>{formatCount(row.clients)}</bdi>
                      </span>
                      <span className="po-dir-meta">{t.wdColClients}</span>
                    </span>
                    <ChevronRight
                      size={16}
                      className="po-flip"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="po-dir-empty">
              <p>
                {query.q
                  ? fill(t.wdEmptySearch, { q: query.q })
                  : m['s93.ws.empty']}
              </p>
              {query.q ? (
                <button
                  className="po-link-btn"
                  type="button"
                  onClick={() => go({ q: '', page: 1 })}
                >
                  {t.wdClear}
                </button>
              ) : null}
              {query.status !== 'active' ? (
                <button
                  className="po-link-btn"
                  type="button"
                  onClick={() => go({ status: 'active', page: 1 })}
                >
                  {t.wdStatusActive}
                </button>
              ) : null}
            </div>
          )}
          {directory.pageCount > 1 ? (
            <nav className="po-wd-pager" aria-label={t.wdPagination}>
              <button
                type="button"
                className="po-wd-page-btn"
                disabled={pending || query.page <= 1}
                onClick={() => go({ page: query.page - 1 })}
                aria-label={t.wdPrev}
              >
                <ChevronLeft size={18} aria-hidden="true" className="po-flip" />
              </button>
              <span className="po-dir-meta tabular-nums">
                {fill(t.wdPage, {
                  page: formatCount(query.page),
                  pages: formatCount(directory.pageCount),
                })}
              </span>
              <button
                type="button"
                className="po-wd-page-btn"
                disabled={pending || query.page >= directory.pageCount}
                onClick={() => go({ page: query.page + 1 })}
                aria-label={t.wdNext}
              >
                <ChevronRight
                  size={18}
                  aria-hidden="true"
                  className="po-flip"
                />
              </button>
            </nav>
          ) : null}
        </section>
        {selected ? (
          <aside className="po-dir-inspector" aria-labelledby={detailsId}>
            {details(selected)}
          </aside>
        ) : null}
      </div>
      {!docked && dialogRow ? (
        <ResponsiveDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialogId(null);
          }}
          title={t.wdColWorkspace}
          closeLabel={m['dialog.cancel']}
          restoreFocusTo={opener}
          className="po-dir-dialog"
        >
          <div dir={dir}>{details(dialogRow)}</div>
        </ResponsiveDialog>
      ) : null}
    </main>
  );
}
