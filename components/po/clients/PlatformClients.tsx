'use client';

/*
 * Platform clients directory (P8-1, PO-BG-09). With no workspace in scope the Platform Owner sees
 * every client on the platform: server-side name search, a "without a trainer" filter and keyset
 * paging ("Show more"). Rows open the client inside their own workspace; the workspace chip scopes
 * the shared workspace directory. Read-only; managing clients happens in the workspace view.
 */
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { Button } from '../../ds/Button';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import { searchPlatformClientsAction } from '../../../lib/platform-owner/platform-reads.actions';
import type { PlatformClientDirectory } from '../../../lib/platform-owner/platform-reads.server';
import { initials } from '../team/TeamDirectory';
import '../workspaces/workspaces.css';
import '../team/team.css';
import './platform-clients.css';

type Filter = 'all' | 'unassigned';
type Row = PlatformClientDirectory['items'][number];
type Cursor = PlatformClientDirectory['next_cursor'];

const PAGE = 25;
const DEBOUNCE_MS = 250;

function statusLabel(status: string, t: PoCopy): string {
  switch (status) {
    case 'active':
      return t.ccActive;
    case 'expiring':
      return t.pcExpiring;
    case 'frozen':
      return t.ccFrozen;
    case 'expired':
      return t.ccExpired;
    case 'awaiting_activation':
      return t.ccAwaiting;
    case 'pending_approval':
      return t.pcPending;
    default:
      return status;
  }
}

export function PlatformClients({
  initial,
}: {
  initial: PlatformClientDirectory | null;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState<Row[]>(initial?.items ?? []);
  const [next, setNext] = useState<Cursor>(initial?.next_cursor ?? null);
  const [failed, setFailed] = useState(initial === null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const first = useRef(true);

  const load = async (cursor: Cursor, append: boolean) => {
    const id = ++request.current;
    setLoading(true);
    const term = text.trim();
    const result = await searchPlatformClientsAction({
      search: term.length ? term : undefined,
      unassigned: filter === 'unassigned',
      limit: PAGE,
      cursor,
    });
    if (id !== request.current) return;
    setLoading(false);
    if (result.status !== 'ok') {
      setFailed(true);
      return;
    }
    setFailed(false);
    setRows((prev) =>
      append ? [...prev, ...result.data.items] : result.data.items,
    );
    setNext(result.data.next_cursor);
  };

  useEffect(() => {
    // The server already rendered the unfiltered first page.
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = window.setTimeout(() => void load(null, false), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the query changes.
  }, [text, filter]);

  const clientHref = (row: Row) =>
    `/clients/${encodeURIComponent(row.client_id)}?workspace=${encodeURIComponent(row.workspace_id)}`;
  const workspaceHref = (row: Row) =>
    `/clients?workspace=${encodeURIComponent(row.workspace_id)}`;

  return (
    <main className="po-wd" dir={dir} data-platform-clients="">
      <header className="po-wd-head">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">{t.clients}</h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.pcLead}
          </p>
        </div>
      </header>

      <div className="po-wd-toolbar">
        <div className="po-wd-search">
          <Search size={16} aria-hidden className="po-wd-search-icon" />
          <input
            type="search"
            value={text}
            maxLength={100}
            onChange={(event) => setText(event.target.value)}
            aria-label={t.pcSearch}
            placeholder={t.pcSearch}
          />
        </div>
        <SegmentedControl<Filter>
          aria-label={t.pcFilter}
          size="sm"
          value={filter}
          onValueChange={setFilter}
          segments={[
            { value: 'all', label: t.tmAll },
            { value: 'unassigned', label: t.pcUnassigned },
          ]}
        />
      </div>

      {failed ? (
        <div className="po-wd-empty" role="alert">
          <p className="m-0 text-body text-label">{t.pcError}</p>
          <button
            type="button"
            className="po-link-btn"
            onClick={() => void load(null, false)}
          >
            {t.pcRetry}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="po-wd-empty" aria-live="polite">
          <p className="m-0 text-body text-label">
            {loading ? t.pcLoading : t.pcEmpty}
          </p>
        </div>
      ) : (
        <div className="po-wd-surface" aria-busy={loading || undefined}>
          <table className="po-wd-table po-pc-table">
            <thead>
              <tr>
                <th scope="col">{t.pcColClient}</th>
                <th scope="col">{t.pcColWorkspace}</th>
                <th scope="col" className="po-pc-opt">
                  {t.pcColTrainer}
                </th>
                <th scope="col">{t.pcColStatus}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.workspace_id}:${row.client_id}`}>
                  <th scope="row">
                    <Link href={clientHref(row)} className="po-wd-name">
                      <span className="po-wd-tile" aria-hidden>
                        {initials(row.name ?? '—')}
                      </span>
                      <span className="po-wd-title">
                        <bdi>{row.name ?? t.pcNoName}</bdi>
                      </span>
                    </Link>
                  </th>
                  <td>
                    <Link href={workspaceHref(row)} className="po-tm-chip">
                      <bdi>{row.workspace_name}</bdi>
                    </Link>
                  </td>
                  <td className="po-pc-opt">
                    {row.trainer_name ? (
                      <bdi>{row.trainer_name}</bdi>
                    ) : (
                      <span className="po-wd-muted">{t.pcNoTrainer}</span>
                    )}
                  </td>
                  <td>
                    <span className="po-pc-status" data-status={row.status}>
                      {statusLabel(row.status, t)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {next && !failed ? (
        <div className="flex justify-center">
          <Button
            variant="gray"
            size="sm"
            disabled={loading}
            onClick={() => void load(next, true)}
          >
            {loading ? t.pcLoading : t.pcMore}
          </Button>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <p className="m-0 text-center text-footnote text-label-secondary tabular-nums">
          {fill(t.pcShown, {
            n: rows.length.toLocaleString(
              locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
            ),
          })}
        </p>
      ) : null}
    </main>
  );
}
