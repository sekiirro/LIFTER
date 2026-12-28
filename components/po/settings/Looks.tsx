'use client';

import { pageKeyAllowed } from '../deck/pageKeys';

/**
 * Every workspace by its own mark, ten at a time, however many there are. Search and pages are asked of the server.
 * What people see in a workspace is read only when its row is opened; Edit goes straight to Appearance.
 */
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  DEFAULT_BRAND,
  deriveBrand,
  type Hex,
} from '../../../lib/design/color';
import type { Locale } from '../../../lib/design/preferences';
import { CORNER_RADIUS } from '../../../lib/platform-owner/themes';
import type { Look } from '../../../lib/platform-owner/workspace-studio-model';
import { initialsOf } from '../../shell/wo/types';
import { ago, Kbd } from '../deck/shared';
import { Shot, type ShotScreen } from '../studio/Shot';
import {
  PAGE_SIZE,
  type LookPage,
  type LookRow,
  type SettingsPort,
} from './port';
import type { SettingsWords } from './words';

const SCREENS: ShotScreen[] = ['join', 'signin', 'staff', 'home'];
const LOOK = 'look';
const QUERY = 'q';
const PAGE = 'page';

/* Kept in the address, so Back from Appearance returns to the same search and the same open row. */
function remember(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  window.history.replaceState(window.history.state, '', url);
}

type Ask = { q: string; page: number };
type State = 'loading' | 'ready' | 'failed';
function useLooks(port: SettingsPort, here: string | null) {
  /* Set once in the browser: nothing is asked before the address was read. */
  const [ask, setAsk] = useState<Ask | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [got, setGot] = useState<{ ask: Ask; page: LookPage } | null>(null);
  const [state, setState] = useState<State>('loading');
  const [turn, setTurn] = useState(0);
  /* The row the address asks for, until the first answer shows where it is. */
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    const start = () => {
      const at = new URLSearchParams(window.location.search);
      const back = at.get(LOOK);
      wanted.current = back;
      setOpen(back);
      setFirst(here);
      setAsk({
        q: at.get(QUERY) ?? '',
        page: Math.max(1, Math.trunc(Number(at.get(PAGE))) || 1),
      });
    };
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where the person came from, read once
  }, []);
  const shown = got?.ask.q;
  useEffect(() => {
    if (!ask) return;
    let on = true;
    /* Typing waits for a pause. Turning a page doesn't. */
    const t = window.setTimeout(
      async () => {
        const page = await port
          .looks({ q: ask.q.trim(), page: ask.page, first })
          .catch(() => null);
        if (!on) return;
        setState(page ? 'ready' : 'failed');
        if (!page) return;
        /* An address from before: the list is shorter now. */
        if (!page.rows.length && page.total && ask.page > 1)
          return setAsk({ ...ask, page: 1 });
        /* Coming back to a row that has moved, because it was just changed: it leads the first page. */
        if (wanted.current) {
          const id = wanted.current;
          wanted.current = null;
          if (!page.rows.some((r) => r.id === id)) {
            setFirst(id);
            return setAsk({ ...ask, page: 1 });
          }
        }
        setGot({ ask, page });
        if (page.all === 1) setOpen((v) => v ?? page.rows[0]?.id ?? null);
      },
      shown !== undefined && shown !== ask.q && ask.q ? 180 : 0,
    );
    return () => {
      on = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` only chooses how long to wait
  }, [ask, port, turn, first]);
  return {
    q: ask?.q ?? '',
    got,
    state,
    open,
    busy: Boolean(ask && got && got.ask !== ask),
    search(q: string) {
      setAsk({ q, page: 1 });
      remember(QUERY, q.trim() || null);
      remember(PAGE, null);
    },
    go(page: number) {
      setAsk((v) => ({ q: v?.q ?? '', page }));
      setOpen(null);
      remember(LOOK, null);
      remember(PAGE, page > 1 ? String(page) : null);
    },
    press(id: string | null) {
      setOpen(id);
      remember(LOOK, id);
    },
    again() {
      setState('loading');
      setTurn((n) => n + 1);
    },
  };
}

function Mark({ row }: { row: LookRow }) {
  const { mark, label } = row;
  const b = deriveBrand(
    (mark.colour ?? DEFAULT_BRAND).toUpperCase() as Hex,
  ).light;
  return (
    <span
      className="ps-mark"
      aria-hidden
      style={{
        background: mark.logo ? undefined : b.fill,
        color: b.onFill,
        borderRadius: CORNER_RADIUS[mark.corners] * 0.9,
      }}
    >
      {mark.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the workspace's own stored logo
        <img src={mark.logo} alt="" loading="lazy" decoding="async" />
      ) : (
        <bdi>{initialsOf(label)}</bdi>
      )}
    </span>
  );
}

export function Looks({
  port,
  here,
  keys,
  w,
  locale,
  theme,
  editHref,
  newHref,
}: {
  port: SettingsPort;
  /** The workspace the person came from. It is at the top. */
  here: string | null;
  /** Single-key shortcuts are on in the shell. */
  keys: boolean;
  w: SettingsWords;
  locale: Locale;
  theme: 'light' | 'dark';
  editHref: (id: string) => string;
  newHref: string;
}) {
  const list = useLooks(port, here);
  const { got, state, q } = list;
  const field = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  /* `/` goes to this search. By its place on the keyboard, and only while the shell's single keys are on. */
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Slash' && e.key !== '/') return;
      if (e.defaultPrevented || e.repeat || e.isComposing) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (
        !field.current ||
        !pageKeyAllowed(e) ||
        (e.target as HTMLElement).closest(
          'input:not([type=radio]),textarea,select,[contenteditable]',
        )
      )
        return;
      e.preventDefault();
      field.current.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys]);
  if (state === 'failed')
    return (
      <div className="ps-quiet" role="alert">
        <b>{w.failed}</b>
        <p>{w.failedWhy}</p>
        <button type="button" className="ps-btn" onClick={list.again}>
          {w.again}
        </button>
      </div>
    );
  if (!got)
    return (
      <div className="ps-list" role="status" aria-label={w.loading}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="ps-bone" aria-hidden>
            <i />
            <span />
          </div>
        ))}
      </div>
    );
  const { rows, total, all } = got.page;
  if (!all)
    return (
      <div className="ps-quiet">
        <b>{w.empty}</b>
        <p>{w.emptyWhy}</p>
        <Link className="ps-btn" data-main href={newHref}>
          {w.open}
        </Link>
      </div>
    );
  const clear = () => {
    list.search('');
    field.current?.focus();
  };
  const said = got.ask.q.trim();
  return (
    <div className="ps-looks" ref={top}>
      {all > PAGE_SIZE || q ? (
        <Find
          q={q}
          w={w}
          keys={keys}
          field={field}
          onType={list.search}
          onClear={clear}
        />
      ) : null}
      <p className="ps-sr" role="status">
        {said && total ? w.found(total) : ''}
      </p>
      {rows.length ? (
        <ul
          className="ps-list"
          data-busy={list.busy || undefined}
          aria-busy={list.busy || undefined}
        >
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              port={port}
              on={list.open === row.id}
              w={w}
              locale={locale}
              theme={theme}
              edit={editHref(row.id)}
              onPress={() => list.press(list.open === row.id ? null : row.id)}
            />
          ))}
        </ul>
      ) : (
        <div className="ps-quiet" role="status">
          <b>{w.none(said)}</b>
          <p>{w.noneWhy}</p>
          <button type="button" className="ps-btn" onClick={clear}>
            {w.clear}
          </button>
        </div>
      )}
      <Pages
        page={got.ask.page}
        total={total}
        w={w}
        onGo={(n) => {
          list.go(n);
          /* A new page is read from its first row. */
          const el = top.current;
          if (el && el.getBoundingClientRect().top < 0)
            el.scrollIntoView({ block: 'start' });
        }}
      />
    </div>
  );
}

function Find({
  q,
  w,
  keys,
  field,
  onType,
  onClear,
}: {
  q: string;
  w: SettingsWords;
  keys: boolean;
  field: RefObject<HTMLInputElement | null>;
  onType: (q: string) => void;
  onClear: () => void;
}) {
  return (
    <label className="ps-find">
      <Search size={18} aria-hidden />
      <input
        ref={field}
        type="search"
        value={q}
        maxLength={100}
        placeholder={w.search}
        aria-label={w.search}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key !== 'Escape' || !q) return;
          e.stopPropagation();
          e.preventDefault();
          onClear();
        }}
      />
      {q ? (
        <button type="button" aria-label={w.clear} onClick={onClear}>
          <X size={16} aria-hidden />
        </button>
      ) : keys ? (
        <span className="ps-key" aria-hidden>
          <Kbd>/</Kbd>
        </span>
      ) : null}
    </label>
  );
}

/** The same line as under Registration links: 1–10 of 512, back and on. */
function Pages({
  page,
  total,
  w,
  onGo,
}: {
  page: number;
  total: number;
  w: SettingsWords;
  onGo: (page: number) => void;
}) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages < 2) return null;
  const from = (page - 1) * PAGE_SIZE + 1;
  const step = (by: 1 | -1, off: boolean, name: string) => (
    <button
      type="button"
      aria-label={name}
      /* It stays focusable at the end, so the keyboard is never dropped. */
      aria-disabled={off || undefined}
      onClick={() => !off && onGo(page + by)}
    >
      {by < 0 ? (
        <ChevronLeft size={18} className="dk-flip" aria-hidden />
      ) : (
        <ChevronRight size={18} className="dk-flip" aria-hidden />
      )}
    </button>
  );
  return (
    <nav className="ps-pages" aria-label={w.pages}>
      <span role="status">
        {w.range(from, Math.min(total, from + PAGE_SIZE - 1), total)}
      </span>
      {step(-1, page < 2, w.prev)}
      {step(1, page >= pages, w.next)}
    </nav>
  );
}

function Row({
  row,
  port,
  on,
  w,
  locale,
  theme,
  edit,
  onPress,
}: {
  row: LookRow;
  port: SettingsPort;
  on: boolean;
  w: SettingsWords;
  locale: Locale;
  theme: 'light' | 'dark';
  edit: string;
  onPress: () => void;
}) {
  const [box, setBox] = useState(0);
  const at = useRef<HTMLDivElement>(null);
  /* Read the first time it opens and kept while it closes, so nothing disappears before the row has shut. */
  const [look, setLook] = useState<Look | null | 'failed'>(null);
  const asked = useRef(false);
  const [seen, setSeen] = useState(on);
  if (on && !seen) setSeen(true);
  const read = async () => {
    if (asked.current) return;
    asked.current = true;
    const v = await port.look(row.id).catch(() => null);
    if (!v) asked.current = false;
    setLook(v ?? 'failed');
  };
  useEffect(() => {
    if (!on) return;
    const start = () => void read();
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, [on]);
  useEffect(() => {
    const el = at.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setBox(el.clientWidth - 32));
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  /* Where four don't fit at a useful size, the fourth is clearly cut, so it is clear there is more. */
  const fit = (box - 3 * 12) / 4;
  const each = fit < 112 ? Math.max(104, (box - 3 * 12) / 3.45) : fit;
  const { last } = row;
  const part = last?.part.startsWith('img:') ? 'img' : last?.part;
  return (
    <li data-open={on || undefined}>
      <div className="ps-ws">
        <button type="button" aria-expanded={on} onClick={onPress}>
          <Mark row={row} />
          <span>
            <b>
              <bdi>{row.label}</bdi>
            </b>
            <small>
              {last && part
                ? w.by(
                    w.parts[part]!,
                    last.name ? `\u2068${last.name}\u2069` : w.me,
                    ago(last.at, locale),
                  )
                : w.plain}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden />
        </button>
        {on ? null : (
          <Link
            className="ps-link"
            href={edit}
            prefetch={false}
            aria-label={w.editOf(row.label)}
          >
            {w.edit}
          </Link>
        )}
      </div>
      {seen ? (
        <motion.div
          className="ps-peek"
          initial={{ height: 0 }}
          animate={{ height: on ? 'auto' : 0 }}
          transition={{
            type: 'spring',
            visualDuration: on ? 0.34 : 0.24,
            bounce: 0,
          }}
          inert={!on}
        >
          <div>
            {look === 'failed' ? (
              <p className="ps-note" role="alert">
                {w.lookFailed}{' '}
                <button
                  type="button"
                  className="ps-link"
                  onClick={() => {
                    setLook(null);
                    void read();
                  }}
                >
                  {w.again}
                </button>
              </p>
            ) : (
              <div
                className="ps-shots"
                ref={at}
                role="group"
                aria-label={w.see(row.label)}
                aria-busy={!look || undefined}
                tabIndex={each * 4 + 36 > box + 1 ? 0 : -1}
              >
                {box
                  ? SCREENS.map((s) => (
                      <figure key={s}>
                        {look ? (
                          <Shot
                            look={look}
                            label={row.label}
                            screen={s}
                            theme={theme}
                            locale={locale}
                            width={each}
                          />
                        ) : (
                          <span
                            className="ps-shot-bone"
                            style={{ inlineSize: each }}
                          />
                        )}
                        <figcaption>{w.screens[s as 'join']}</figcaption>
                      </figure>
                    ))
                  : null}
              </div>
            )}
            <Link className="ps-btn" data-main href={edit} prefetch={false}>
              {w.editLong}
            </Link>
          </div>
        </motion.div>
      ) : null}
    </li>
  );
}
