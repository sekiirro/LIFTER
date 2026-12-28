'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  lineOf,
  missing,
  placeOf,
  sideOf,
  type Metric,
  type RosterRow,
} from '../../../../lib/platform-owner/command-center-next';
import { amount, useOverview } from '../command/shared';
import { integer } from '../format';
import { Pace, SeatRing } from './charts';
import { Badge, Chevron, pct, useNext, type SortKey } from './parts';

const SORT_METRIC: Record<Exclude<SortKey, 'largest'>, Metric> = {
  behind: 'joined',
  ending: 'ending',
  seats: 'seats',
};
/** Workspaces that cannot be placed go last, in size order; they are never sorted as zero. */
export function sorted(rows: readonly RosterRow[], key: SortKey) {
  if (key === 'largest') return [...rows];
  const metric = SORT_METRIC[key];
  const up = key === 'behind' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = placeOf(a, metric);
    const y = placeOf(b, metric);
    if (x === null || y === null)
      return Number(x === null) - Number(y === null);
    return (x - y) * up;
  });
}

export function SortPick({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (key: SortKey) => void;
}) {
  const { n } = useNext();
  return (
    <label className="ccn-pick">
      <span className="ccn-vh">{n.sort}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as SortKey)}
      >
        {(['largest', 'behind', 'ending', 'seats'] as const).map((key) => (
          <option key={key} value={key}>
            {n.sorts[key]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One workspace on one line. The whole line opens it. */
export function SpaceRow({ row }: { row: RosterRow }) {
  const { locale } = useOverview();
  const { n, running, open } = useNext();
  const cell = (metric: 'joined' | 'money', value: string | null) => {
    const place = placeOf(row, metric);
    const line = lineOf(row, metric, running);
    const side =
      place === null || line === null ? undefined : sideOf(place, line, metric);
    return (
      <span data-cell={metric}>
        <small>{n.metric[metric]}</small>
        {value === null ? (
          <em>
            <span aria-hidden>–</span>
            <span className="ccn-vh">{n.unknown}</span>
          </em>
        ) : (
          <>
            <bdi className="tabular-nums" dir="ltr">
              {value}
            </bdi>
            {place === null ? null : metric === 'money' ? (
              <span className="ccn-reach tabular-nums" data-side={side}>
                {pct(place, locale)}
              </span>
            ) : (
              <Pace place={place} line={line} side={side} />
            )}
          </>
        )}
      </span>
    );
  };
  const left = row.seats ? row.seats.limit - row.seats.used : null;
  return (
    <li>
      <button
        type="button"
        className="ccn-space"
        onClick={() => open({ on: 'space', id: row.id })}
      >
        <Badge row={row} />
        <span data-cell="name">
          <bdi>{row.name}</bdi>
          <small>
            {row.clients ? n.clientCount(row.clients.total) : n.rowFailed}
          </small>
        </span>
        {cell('joined', row.joined && integer(row.joined.now, locale))}
        {cell('money', row.money && amount(row.money.egpMinor, 'EGP', locale))}
        <span data-cell="seats">
          <small>{n.seats}</small>
          {row.seats ? (
            <>
              <SeatRing {...row.seats} />
              <span className="tabular-nums">{n.seatsLeft(left!)}</span>
            </>
          ) : row.seatsFailed ? (
            <em>
              <span aria-hidden>–</span>
              <span className="ccn-vh">{n.unknown}</span>
            </em>
          ) : (
            <span>{n.noLimit}</span>
          )}
        </span>
        <Chevron />
      </button>
    </li>
  );
}

/** The list, with its headings in a row of their own, so no row's surface ever reaches them. */
export function SpaceList({ rows }: { rows: readonly RosterRow[] }) {
  const { n } = useNext();
  return (
    <div className="ccn-spacelist">
      <p aria-hidden>
        <span />
        <span />
        <span>{n.metric.joined}</span>
        <span>{n.metric.money}</span>
        <span>{n.seats}</span>
        <span />
      </p>
      <ul className="ccn-spaces">
        {rows.map((row) => (
          <SpaceRow key={row.id} row={row} />
        ))}
      </ul>
    </div>
  );
}

const PAGE = 12;
/** Every workspace, however many: search, order, and a page at a time. */
export function SpaceBrowser({ sort }: { sort?: SortKey }) {
  const { n, rows } = useNext();
  const [key, setKey] = useState<SortKey>(sort ?? 'largest');
  const [find, setFind] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const found = useMemo(() => {
    const needle = find.trim().toLocaleLowerCase();
    return sorted(rows ?? [], key).filter((row) =>
      row.name.toLocaleLowerCase().includes(needle),
    );
  }, [rows, key, find]);
  const more = Math.min(PAGE, found.length - limit);
  return (
    <div className="ccn-browse">
      <div>
        <label className="ccn-search">
          <Search size={16} aria-hidden />
          <span className="ccn-vh">{n.search}</span>
          <input
            type="search"
            value={find}
            placeholder={n.search}
            onChange={(event) => {
              setFind(event.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
        <SortPick value={key} onChange={setKey} />
      </div>
      <p role="status" className="ccn-vh">
        {n.shown(Math.min(limit, found.length), found.length)}
      </p>
      {found.length === 0 ? <p className="ccn-quiet">{n.noMatch}</p> : null}
      {found.length ? <SpaceList rows={found.slice(0, limit)} /> : null}
      {more > 0 ? (
        <button
          type="button"
          className="ccn-btn"
          onClick={() => setLimit(limit + PAGE)}
        >
          {n.showMore(more)}
        </button>
      ) : null}
    </div>
  );
}

/** Every workspace placed on one metric, and the sentence that sums it up. */
export function useVerdict(metric: Metric) {
  const { n, rows, before, running } = useNext();
  return useMemo(() => {
    const list = rows ?? [];
    const placed = list.flatMap((row) => {
      const place = placeOf(row, metric);
      const line = lineOf(row, metric, running, list);
      return place === null || line === null
        ? []
        : [{ row, place, side: sideOf(place, line, metric) }];
    });
    const failed = list.filter((row) => missing(row, metric)).length;
    return {
      placed,
      failed,
      bare: list.length - placed.length - failed,
      text: n.verdict[metric]({
        behind: placed.filter((p) => p.side === 'behind').length,
        of: placed.length,
        all: placed.length === list.length,
        month: before,
        running,
      }),
    };
  }, [n, rows, before, running, metric]);
}
export type Placed = ReturnType<typeof useVerdict>['placed'];
