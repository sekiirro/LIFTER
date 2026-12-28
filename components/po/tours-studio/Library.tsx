'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/** Every tour, by its face: the places it lights on the page it explains. */
import {
  Copy,
  Ellipsis,
  Link2,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  PORTALS,
  type Portal,
  type Tour,
} from '../../../lib/platform-owner/releases';
import { tourHealth, todo, type Known } from '../../../lib/tours/health';
import { PORTAL_NAMES } from '../../../lib/tours/places';
import type { Look } from './known';
import { Face } from './Picture';
import type { Go, Spot } from './place';
import type { ToursStore, Use } from './store';
import { TileMark } from './TileMark';
import {
  Btn,
  Icon,
  Item,
  Menu,
  OUT,
  Tray,
  useMedia,
  useSize,
  useWords,
} from './ui';

export type Row = {
  tour: Tour;
  use: Use;
  version: string;
  lost: number[];
  waits: boolean;
  open: boolean;
  failed: boolean;
};

export function useRows(store: ToursStore, known: Known): Row[] {
  return useMemo(
    () =>
      store.list.map((tour) => {
        const { use, release } = store.heldBy(tour.id);
        return {
          tour,
          use,
          version: release?.version || release?.title.en || '',
          lost: tourHealth(tour, known).lost,
          waits: store.waits(tour.id),
          open: todo(tour).length > 0,
          failed: store.state(tour.id) === 'failed',
        };
      }),
    [store, known],
  );
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0300-\u036f\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

export function Library({
  rows,
  look,
  spot,
  go,
  onOpen,
  onPlay,
  onDuplicate,
  onDelete,
  onUses,
  onNew,
}: {
  rows: Row[];
  look: Look;
  spot: Spot;
  go: Go;
  onOpen: (tour: Tour, step?: string | null) => void;
  onPlay: (tour: Tour) => void;
  onDuplicate: (tour: Tour) => void;
  onDelete: (tour: Tour) => void;
  onUses: (tour: Tour) => void;
  onNew: () => void;
}) {
  const { c, locale } = useWords();
  const [grid, size] = useSize<HTMLUListElement>();
  const field = useRef<HTMLInputElement>(null);
  /* What is typed lives here and reaches the address a moment later, so no letter waits for the page. */
  const [q, setQ] = useState(spot.q);
  useEffect(() => {
    if (q === spot.q) return;
    const t = window.setTimeout(() => go({ q }, true), 260);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the address follows the box, never the other way
  }, [q]);
  const counts = useMemo(() => {
    const by = new Map<Portal, number>();
    for (const r of rows)
      by.set(r.tour.portal, (by.get(r.tour.portal) ?? 0) + 1);
    return by;
  }, [rows]);
  const used = rows.filter(
    (r) => r.use === 'live' || r.use === 'scheduled',
  ).length;
  const lost = rows.filter((r) => r.lost.length > 0).length;
  const shown = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (spot.who !== 'all' && r.tour.portal !== spot.who) return false;
      if (spot.only === 'use' && r.use !== 'live' && r.use !== 'scheduled')
        return false;
      if (spot.only === 'lost' && r.lost.length === 0) return false;
      if (!words.length) return true;
      const text = plain(
        [
          r.tour.name,
          r.version,
          ...r.tour.steps.flatMap((s) => [s.title.en, s.title.ar]),
        ].join(' '),
      );
      return words.every((w) => text.includes(w));
    });
  }, [rows, q, spot.who, spot.only]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.shiftKey ||
        !pageKeyAllowed(e) ||
        document.querySelector('[data-tg-layer]')
      )
        return;
      if (e.code === 'KeyN') {
        e.preventDefault();
        onNew();
        return;
      }
      if ((e.key !== '/' && e.code !== 'Slash') || !field.current) return;
      e.preventDefault();
      // The shell's own search answers to the same key everywhere else.
      e.stopPropagation();
      field.current.focus();
    };
    window.addEventListener('keydown', key, true);
    const clear = tellPageKeys(c.title, [
      [c.search, ['/']],
      [c.newTour, ['N']],
    ]);
    return () => {
      clear();
      window.removeEventListener('keydown', key, true);
    };
  }, [c, onNew]);

  // The same sums as .tg-grid and .tg-face, for the scale of the pictures inside.
  const gap = 20;
  const columns = Math.max(1, Math.floor((size.width + gap) / (310 + gap)));
  const wide = size.width
    ? Math.floor((size.width - gap * (columns - 1)) / columns)
    : 0;
  const tall = Math.round(Math.min(250, Math.max(196, wide * 0.62)));
  const who = PORTALS.filter((p) => counts.has(p));
  const filtering = spot.who !== 'all' || spot.only !== null || q !== '';

  return (
    <>
      <header className="tg-head">
        <TileMark />
        <div className="tg-head-words">
          <h1>{c.title}</h1>
          <p className="tg-facts">
            <span>{c.tours(rows.length)}</span>
            {used ? (
              <button
                type="button"
                aria-pressed={spot.only === 'use'}
                onClick={() =>
                  go({ only: spot.only === 'use' ? null : 'use' }, true)
                }
              >
                {c.inUse(used)}
                {spot.only === 'use' ? (
                  <X size={13} strokeWidth={2.6} aria-hidden />
                ) : null}
              </button>
            ) : null}
            {lost ? (
              <button
                type="button"
                data-tone="warn"
                aria-pressed={spot.only === 'lost'}
                onClick={() =>
                  go({ only: spot.only === 'lost' ? null : 'lost' }, true)
                }
              >
                {c.lostFact(lost)}
                {spot.only === 'lost' ? (
                  <X size={13} strokeWidth={2.6} aria-hidden />
                ) : null}
              </button>
            ) : null}
          </p>
        </div>
        <Btn
          look="main"
          className="tg-new"
          icon={<Plus size={18} strokeWidth={2.3} aria-hidden />}
          onClick={onNew}
        >
          {c.newTour}
        </Btn>
      </header>

      {rows.length > 3 ? (
        <div className="tg-bar">
          {who.length > 1 ? (
            <Tray
              label={c.title}
              strong
              value={spot.who}
              onChange={(next) => go({ who: next }, true)}
              options={[
                {
                  value: 'all' as const,
                  label: (
                    <>
                      {c.all}
                      <small>{rows.length}</small>
                    </>
                  ),
                },
                ...who.map((p) => ({
                  value: p,
                  label: (
                    <>
                      {PORTAL_NAMES[p][locale]}
                      <small>{counts.get(p)}</small>
                    </>
                  ),
                })),
              ]}
            />
          ) : null}
          <label className="tg-find">
            <Search size={17} aria-hidden />
            <span className="tg-only">{c.search}</span>
            <input
              ref={field}
              type="search"
              value={q}
              placeholder={c.search}
              dir={q ? 'auto' : undefined}
              enterKeyHint="search"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                if (q) setQ('');
                else e.currentTarget.blur();
              }}
            />
            {q ? (
              <button
                type="button"
                aria-label={c.clear}
                onClick={() => {
                  setQ('');
                  field.current?.focus();
                }}
              >
                <X size={15} strokeWidth={2.4} aria-hidden />
              </button>
            ) : null}
          </label>
        </div>
      ) : null}

      <p className="tg-only" role="status">
        {filtering ? c.tours(shown.length) : ''}
      </p>
      {shown.length === 0 ? (
        <div className="tg-none">
          <p>{q ? c.noneFound(q) : c.noneHere}</p>
          <Btn
            look="quiet"
            onClick={() => {
              setQ('');
              go({ q: '', who: 'all', only: null }, true);
            }}
          >
            {c.showAll}
          </Btn>
        </div>
      ) : null}
      <ul ref={grid} className="tg-grid">
        {shown.map((row) => (
          <Tile
            key={row.tour.id}
            row={row}
            look={look}
            wide={wide}
            tall={tall}
            onOpen={onOpen}
            onPlay={onPlay}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
            onUses={onUses}
          />
        ))}
      </ul>
    </>
  );
}

const STEP_MS = 1500;

const Tile = memo(function Tile({
  row,
  look,
  wide,
  tall,
  onOpen,
  onPlay,
  onDuplicate,
  onDelete,
  onUses,
}: {
  row: Row;
  look: Look;
  wide: number;
  tall: number;
  onOpen: (tour: Tour, step?: string | null) => void;
  onPlay: (tour: Tour) => void;
  onDuplicate: (tour: Tour) => void;
  onDelete: (tour: Tour) => void;
  onUses: (tour: Tour) => void;
}) {
  const { c, locale } = useWords();
  const { tour, lost } = row;
  const reduced = useReducedMotion();
  const hover = useMedia('(hover: hover) and (pointer: fine)');
  const [near, setNear] = useState(false);
  const [walk, setWalk] = useState<number | null>(null);
  const total = tour.steps.length;

  // Looking closer walks the light through the steps. It never runs by itself.
  useEffect(() => {
    if (!near || reduced || total < 2) return;
    let i = 0;
    const start = window.setTimeout(function next() {
      setWalk(i);
      i = (i + 1) % total;
      timer = window.setTimeout(next, STEP_MS);
    }, 420);
    let timer = 0;
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer);
      setWalk(null);
    };
  }, [near, reduced, total]);

  const step = walk === null ? null : tour.steps[walk];
  const name = tour.name || c.untitled;
  const first = lost[0];
  return (
    <li
      className="tg-tile"
      data-tour-id={tour.id}
      onPointerEnter={hover ? () => setNear(true) : undefined}
      onPointerLeave={hover ? () => setNear(false) : undefined}
      style={{ containIntrinsicSize: `auto ${tall + 70}px` }}
    >
      <button
        type="button"
        className="tg-open"
        onClick={() =>
          onOpen(tour, first === undefined ? undefined : tour.steps[first]?.id)
        }
      >
        <span className="tg-face" data-face={tour.id}>
          <Face
            tour={tour}
            look={look}
            lost={lost}
            walk={walk}
            width={wide}
            height={tall}
          />
          {step ? (
            <motion.span
              key={step.id}
              className="tg-tile-step"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, ease: OUT }}
            >
              <b>{(walk ?? 0) + 1}</b>{' '}
              <bdi>
                {step.title[locale] ||
                  step.title.en ||
                  step.title.ar ||
                  c.untitled}
              </bdi>
            </motion.span>
          ) : null}
        </span>
        {/* A name in the other language still begins where the line under it begins. */}
        <span className="tg-tile-name">
          <bdi>{name}</bdi>
        </span>
      </button>
      <p className="tg-tile-line">
        <span className="tg-tile-facts">
          <span>
            {PORTAL_NAMES[tour.portal][locale]}
            <i aria-hidden />
            {c.steps(total)}
          </span>
          <Status row={row} />
        </span>
      </p>
      <div className="tg-tile-tools">
        <Icon
          className="tg-play"
          label={`${c.play}: ${name}`}
          onClick={() => onPlay(tour)}
        >
          <Play size={17} fill="currentColor" strokeWidth={0} aria-hidden />
        </Icon>
        <Menu
          label={name}
          trigger={
            <button
              type="button"
              className="tg-icon"
              aria-label={`${c.more}: ${name}`}
            >
              <Ellipsis size={19} aria-hidden />
            </button>
          }
        >
          <Item
            icon={<Pencil size={17} aria-hidden />}
            onSelect={() => onOpen(tour)}
          >
            {c.edit}
          </Item>
          <Item
            icon={<Copy size={17} aria-hidden />}
            onSelect={() => onDuplicate(tour)}
          >
            {c.duplicate}
          </Item>
          <Item
            icon={<Link2 size={17} aria-hidden />}
            onSelect={() => onUses(tour)}
          >
            {c.uses}
          </Item>
          <Item
            icon={<Trash2 size={17} aria-hidden />}
            bad
            onSelect={() => onDelete(tour)}
          >
            {c.remove}
          </Item>
        </Menu>
      </div>
    </li>
  );
});

export function Status({ row }: { row: Row }) {
  const { c } = useWords();
  const { lost } = row;
  if (row.failed) return <span data-tone="bad">{c.saveFailed}</span>;
  if (lost.length)
    return (
      <span data-tone="warn">
        {lost.length === 1
          ? c.lostStep(lost[0]! + 1)
          : c.lostSteps(lost.length)}
      </span>
    );
  if (row.waits) return <span data-tone="tint">{c.waiting}</span>;
  if (row.open) return <span>{c.unfinished}</span>;
  if (row.use === 'live')
    return <span data-tone="tint">{c.live(row.version)}</span>;
  if (row.use === 'scheduled')
    return <span data-tone="tint">{c.goesOut(row.version)}</span>;
  if (row.use === 'draft') return <span>{c.inDraft}</span>;
  return <span>{c.notUsed}</span>;
}
