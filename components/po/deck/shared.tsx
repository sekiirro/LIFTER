'use client';

/** Panels: command list, account, shortcuts, workspace list, dialog. */
import { useAskedForKeys, usePageKeys } from './pageKeys';
import {
  ArrowUpRight,
  Building2,
  Check,
  CornerDownLeft,
  Keyboard,
  Layers,
  LayoutTemplate,
  LogOut,
  Map as MapIcon,
  Megaphone,
  Search,
  Settings2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  cloneElement,
  type ReactElement,
  type ButtonHTMLAttributes,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import {
  LOCALE_COOKIE,
  serializePreferenceCookie,
  type Locale,
} from '../../../lib/design/preferences';
import { captureClientLocale } from '../../../lib/i18n/client';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import { useDocumentTheme } from '../../ui/useDocumentTheme';
import { initialsOf } from '../../shell/wo/types';
import { useCompactViewport } from '../../shell/wo/hooks';
import { Popover, PopoverContent, PopoverTrigger } from '../../ds/Overlays';
import {
  ACTIONS,
  fold,
  platformPlace,
  search,
  toldApart,
  workspaceTerm,
  type DeckClient,
  type DeckKey,
  type DeckWorkspace,
  type Place,
  type Result,
} from './core';
import { skin } from './skin';
import { changeTheme } from './ThemeToggle';
import type { Deck } from './useDeck';

export function WsTile({ w, size = 24 }: { w?: DeckWorkspace; size?: number }) {
  if (!w)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- fixed local mark
      <img
        src="/lifter-logo.png"
        alt=""
        width={size}
        height={size}
        className="dk-tile"
      />
    );
  const own = skin(w);
  return (
    <span
      aria-hidden
      className="dk-tile dk-tile-ws"
      {...own}
      style={{
        ...own.style,
        inlineSize: size,
        blockSize: size,
        fontSize: size * 0.4,
      }}
    >
      {w.look?.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the workspace's own published mark
        <img src={w.look.logo} alt="" />
      ) : (
        <bdi>{initialsOf(w.label)}</bdi>
      )}
    </span>
  );
}

/** The name of an own workspace where it may not fit: the part that tells it from the others is never the part cut. */
export function OwnName({ shell, w }: { shell: Deck; w: DeckWorkspace }) {
  const parts = shell.plan.whole
    ? undefined
    : toldApart(
        w.label,
        shell.workspaces.filter((o) => o.id !== w.id).map((o) => o.label),
      );
  return parts ? (
    <bdi className="dk-own-name">
      <span>{parts[0]}</span> <span>{parts[1]}</span>
    </bdi>
  ) : (
    <bdi>{w.label}</bdi>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="dk-kbd">{children}</kbd>;
}
export function useModKey() {
  const [mod, setMod] = useState('Ctrl');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform is only known in the browser
    if (/Mac|iPhone|iPad/i.test(navigator.platform)) setMod('⌘');
  }, []);
  return mod;
}

/** Native modal dialog: focus trap, inert background and focus return come from the platform. */
export function DeckDialog({
  open,
  onClose,
  label,
  className,
  style,
  more,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  style?: CSSProperties;
  /** The phone's list of pages: all of them, or those the tab bar does not show. */
  more?: 'all' | 'rest';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /* What it holds stays until it has finished leaving, so nothing collapses on the way out. */
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      /* The browser takes the first button; a question names the safe one. */
      el.querySelector<HTMLElement>('[data-focus-first]')?.focus();
    }
    if (open || !kept) return;
    if (el.open) el.close();
    let live = true;
    void Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(
      () => live && setKept(false),
    );
    return () => {
      live = false;
    };
  }, [open, kept]);
  /* Sheets on phones follow the finger and leave with its speed. */
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      data-more={more}
      className={`dk-dialog ${className ?? ''}`}
      style={style}
      onClose={onClose}
      onPointerDown={(e) => {
        if (e.target !== ref.current) return;
        /* The dialog's own padding is not the backdrop. */
        const r = ref.current.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          onClose();
      }}
    >
      {open || kept ? (
        <>
          <div
            className="dk-grab"
            aria-hidden
            onPointerDown={(e) => {
              drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current || !ref.current) return;
              const dy = e.clientY - drag.current.y;
              drag.current.dy = dy > 0 ? dy : dy * 0.2;
              ref.current.style.transition = 'none';
              ref.current.style.transform = `translateY(${drag.current.dy}px)`;
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              if (!d || !ref.current) return;
              ref.current.style.transition = '';
              ref.current.style.transform = '';
              const speed = d.dy / Math.max(1, e.timeStamp - d.t);
              if (d.dy > 120 || speed > 0.5) onClose();
            }}
          />
          {children}
        </>
      ) : null}
    </dialog>
  );
}

/** Popover from its trigger on desktop, bottom sheet on phones. */
export function Panel({
  open,
  onOpenChange,
  trigger,
  label,
  side,
  align = 'end',
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>;
  label: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'end';
  className?: string;
  children: ReactNode;
}) {
  const compact = useCompactViewport();
  if (compact)
    return (
      <>
        {cloneElement(trigger, {
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          onClick: () => onOpenChange(true),
        })}
        <DeckDialog
          open={open}
          onClose={() => onOpenChange(false)}
          label={label}
          className="dk-sheet"
        >
          {children}
        </DeckDialog>
      </>
    );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        aria-label={label}
        side={side}
        align={align}
        collisionPadding={12}
        onOpenAutoFocus={(e) => {
          /* Keys go straight to the first thing inside. A pointer already knows where it is: no ring. */
          if (document.activeElement?.matches(':focus-visible')) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        className={`dk-pop ${className ?? ''}`}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------ command */

const NO_CLIENTS: readonly DeckClient[] = [];
/** What only the server can find: clients of the workspace in scope, and workspaces past the first page. */
function useFar(shell: Deck, q: string) {
  const { port, ws } = shell;
  const wsId = ws?.id;
  const spaces = useFarWorkspaces(shell, workspaceTerm(q, shell.plan.find));
  const term = q.trim();
  const ask = wsId && term.length > 1 ? `${wsId}:${term}` : '';
  const [got, setGot] = useState({
    ask: '',
    clients: NO_CLIENTS,
    failed: false,
  });
  useEffect(() => {
    if (!ask || !wsId) return;
    let live = true;
    const wait = window.setTimeout(() => {
      port
        .findClients(wsId, term)
        .catch(() => null)
        .then((clients) => {
          if (!live) return;
          setGot({ ask, clients: clients ?? NO_CLIENTS, failed: !clients });
        });
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [ask, port, term, wsId]);
  const mine = !!ask && got.ask === ask;
  return {
    busy: spaces === 'busy' || (!!ask && !mine),
    clients: mine ? got.clients : NO_CLIENTS,
    failed: spaces === 'failed' || (mine && got.failed),
  };
}

const ACTION_ICON = {
  newWorkspace: Building2,
  newStaff: UserPlus,
  newRelease: Megaphone,
  newTour: MapIcon,
  masterIntake: LayoutTemplate,
};

/** The workspace a place has to name. Where there is no platform, the one you are in goes without saying. */
const namedWs = (shell: Deck, place: Place) =>
  place.ws && (shell.plan.whole || place.ws !== shell.ws?.id)
    ? shell.byId.get(place.ws)
    : undefined;
/** "Payments in Nile Strength Club": the one way the shell writes a place. */
export function PlaceText({ shell, place }: { shell: Deck; place: Place }) {
  const w = namedWs(shell, place);
  return (
    <span className="dk-place">
      <span className="dk-place-page">
        {shell.plan.label(place.key, shell.locale)}
      </span>
      {w ? (
        <>
          {' '}
          <span className="dk-place-in">{shell.c.in}</span>{' '}
          <bdi className="dk-place-ws">{w.label}</bdi>
        </>
      ) : null}
    </span>
  );
}

export function CommandPanel({
  shell,
  onClose,
  icon,
}: {
  shell: Deck;
  onClose: () => void;
  icon: (key: DeckKey) => ReactNode;
}) {
  const { c, locale, workspaces, byId, ws, recents, decisions, plan } = shell;
  const t = poCopy(locale);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const far = useFar(shell, q);
  const sections = useMemo(
    () =>
      search(
        q,
        {
          workspaces,
          ws: ws?.id,
          recents,
          decisions,
          clients: far.clients,
        },
        plan.find,
      ),
    [q, workspaces, ws?.id, recents, decisions, far.clients, plan],
  );
  const flat = sections.flatMap((s) => s.results);
  const current = Math.min(at, Math.max(0, flat.length - 1));
  useEffect(() => input.current?.focus(), []);
  /* One highlight that moves, and one surface: it lands as a bar, unfolds to its suggestions, then keeps
     fitting its answers. Sizes are read once the dialog is on screen, and again whenever the content changes. */
  const list = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<'opening' | 'open' | 'typed'>('opening');
  const [mark, setMark] = useState<{ y: number; h: number; still: boolean }>();
  const [size, setSize] = useState({ tall: 0, less: false });
  const lastQ = useRef(q);
  const measure = useCallback(() => {
    const need = inner.current?.offsetHeight;
    if (!need || !body.current || !list.current) return;
    const most = parseFloat(getComputedStyle(body.current).maxHeight);
    const under = foot.current?.offsetHeight ?? 0;
    const tall = Math.min(need + under, most || Infinity);
    setSize((old) =>
      old.tall === tall ? old : { tall, less: tall < old.tall },
    );
    const row = document.getElementById(`${id}-${current}`);
    const typed = lastQ.current !== q;
    lastQ.current = q;
    if (!row) return setMark(undefined);
    const y = row.offsetTop;
    const h = row.offsetHeight;
    setMark((old) =>
      old && old.y === y && old.h === h ? old : { y, h, still: !old || typed },
    );
    /* Scrolled against the size it is heading for, so arrows work while it is still unfolding. */
    const view = most ? tall - under : list.current.clientHeight;
    const at = list.current.scrollTop;
    if (typed || !current) list.current.scrollTop = 0;
    else if (y - 40 < at) list.current.scrollTop = y - 40;
    else if (y + h + 8 > at + view) list.current.scrollTop = y + h + 8 - view;
  }, [id, current, q]);
  useLayoutEffect(() => {
    measure();
    const seen = new ResizeObserver(measure);
    if (inner.current) seen.observe(inner.current);
    window.addEventListener('resize', measure);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, sections]);
  useEffect(() => {
    const done = window.setTimeout(
      () => setStage((s) => (s === 'opening' ? 'open' : s)),
      640,
    );
    return () => window.clearTimeout(done);
  }, []);

  const run = (r: Result | undefined) => {
    if (!r) return;
    onClose();
    /* Closing hands focus back to whatever opened this; having gone somewhere, you belong on that page. */
    requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open], .dk-sel[data-open]'))
        document.getElementById('po-content')?.focus({ preventScroll: true });
    });
    if (r.type === 'place') shell.visit(r.place);
    else if (r.type === 'workspace')
      // A workspace on its own keeps the page you are on, when that page exists there.
      shell.visit(shell.inWorkspace(r.ws));
    else if (r.type === 'client')
      shell.visit({
        key: 'clients',
        ws: r.ws,
        href: `/clients/${r.client.clientId}?${new URLSearchParams({ workspace: r.ws })}`,
      });
    else if (r.type === 'decision') {
      void shell.markRead([r.decision.eventKey]);
      shell.visit(plan.itemPlace(r.decision));
    } else shell.visit(ACTIONS[r.action].to);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const n = flat.length;
    if (e.key === 'ArrowDown') setAt(n ? (current + 1) % n : 0);
    else if (e.key === 'ArrowUp') setAt(n ? (current - 1 + n) % n : 0);
    else if (e.key === 'Enter') run(flat[current]);
    else return;
    e.preventDefault();
  };
  const top = flat[current];
  const said =
    /* Finish the sentence ahead of the typing: "pay" shows "ments in Nile Strength Club". */
    !q || !top
      ? ''
      : top.type === 'place'
        ? [
            plan.label(top.place.key, locale),
            ...(namedWs(shell, top.place)
              ? [c.in, namedWs(shell, top.place)?.label]
              : []),
          ].join(' ')
        : top.type === 'workspace'
          ? (byId.get(top.ws)?.label ?? '')
          : '';
  const ghost = !said
    ? ''
    : said.toLowerCase().startsWith(q.toLowerCase())
      ? said.slice(q.length)
      : `   ${said}`;
  const heading = {
    waiting: c.secWaiting,
    recent: c.secRecent,
    go: c.secGo,
    workspaces: c.secWs,
    clients: fill(c.secClients, { name: ws?.label ?? '' }),
    do: c.secDo,
  };
  return (
    <div
      className="dk-cmd"
      data-fresh={stage === 'opening' || undefined}
      data-typed={stage === 'typed' || undefined}
    >
      <div className="dk-cmd-field">
        <Search size={20} aria-hidden />
        <span className="dk-cmd-ghosted">
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={flat.length ? `${id}-${current}` : undefined}
            aria-autocomplete="list"
            aria-label={c.search}
            placeholder={c.placeholder}
            value={q}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            onKeyDown={onKeyDown}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
              setStage('typed');
            }}
          />
          {ghost ? (
            <span className="dk-cmd-ghost" aria-hidden>
              <span>{q}</span>
              {ghost}
            </span>
          ) : null}
        </span>
        {q ? null : (
          <span className="dk-cmd-try">
            {fill(c.searchHint, { example: c.example })}
          </span>
        )}
        <button
          type="button"
          className="dk-icon"
          aria-label={c.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <span role="status" className="sr-only">
        {far.busy
          ? ''
          : q
            ? `${fill(c.results, { n: flat.length })}${far.failed ? `. ${c.searchFailed}` : ''}`
            : ''}
      </span>
      <div
        ref={body}
        className="dk-cmd-body"
        data-less={size.less || undefined}
        style={{ blockSize: size.tall }}
      >
        <div
          ref={list}
          className="dk-cmd-list"
          role="listbox"
          id={id}
          aria-label={c.search}
        >
          <div ref={inner} className="dk-cmd-in" role="presentation">
            {mark ? (
              <span
                className="dk-cmd-mark"
                aria-hidden
                data-still={mark.still || undefined}
                style={{
                  blockSize: mark.h,
                  transform: `translateY(${mark.y}px)`,
                }}
              />
            ) : null}
            <div
              key={q ? 'found' : 'suggested'}
              className="dk-cmd-set"
              role="presentation"
            >
              {sections.map((s) => (
                <div key={s.id} role="group" aria-labelledby={`${id}-${s.id}`}>
                  <div className="dk-cmd-head" id={`${id}-${s.id}`}>
                    {heading[s.id]}
                  </div>
                  {s.results.map((r) => {
                    const index = flat.indexOf(r);
                    const Action =
                      r.type === 'action' ? ACTION_ICON[r.action] : null;
                    const target =
                      r.type === 'decision'
                        ? plan.itemPlace(r.decision)
                        : r.type === 'place'
                          ? r.place
                          : null;
                    const wsId =
                      target?.ws ?? (r.type === 'workspace' ? r.ws : undefined);
                    const w =
                      r.type === 'workspace' || !target
                        ? wsId
                          ? byId.get(wsId)
                          : undefined
                        : namedWs(shell, target);
                    return (
                      <div
                        key={r.id}
                        id={`${id}-${index}`}
                        role="option"
                        aria-selected={index === current}
                        className="dk-cmd-row"
                        onPointerMove={() => at !== index && setAt(index)}
                        onClick={() => run(r)}
                      >
                        <span className="dk-cmd-lead" aria-hidden>
                          {r.type === 'client' ? (
                            icon('clients')
                          ) : w ? (
                            <WsTile w={w} size={26} />
                          ) : Action ? (
                            <Action size={18} />
                          ) : target ? (
                            icon(target.key)
                          ) : (
                            <WsTile size={26} />
                          )}
                        </span>
                        <span className="dk-cmd-text">
                          {r.type === 'place' ? (
                            <PlaceText shell={shell} place={r.place} />
                          ) : r.type === 'workspace' ? (
                            <bdi className="dk-place-page">{w?.label}</bdi>
                          ) : r.type === 'client' ? (
                            <bdi className="dk-place-page">{r.client.name}</bdi>
                          ) : r.type === 'action' ? (
                            <span className="dk-place-page">
                              {t[ACTIONS[r.action].label]}
                            </span>
                          ) : (
                            <span className="dk-place">
                              <span className="dk-place-page">
                                {plan.itemText(r.decision, locale)}
                              </span>
                              {w ? (
                                <>
                                  {' '}
                                  <span className="dk-place-in">
                                    {c.in}
                                  </span>{' '}
                                  <bdi className="dk-place-ws">{w.label}</bdi>
                                </>
                              ) : null}
                            </span>
                          )}
                        </span>
                        {index === current ? (
                          <CornerDownLeft
                            size={16}
                            aria-hidden
                            className="dk-cmd-enter"
                          />
                        ) : r.type === 'place' && !w && shell.single ? (
                          <span className="dk-keys" aria-hidden>
                            <Kbd>G</Kbd>
                            <Kbd>{plan.letters[r.place.key]}</Kbd>
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
              {q && !flat.length ? (
                <div className="dk-empty">
                  <strong>
                    {far.busy
                      ? c.searching
                      : far.failed
                        ? c.searchFailed
                        : fill(c.none, { q })}
                  </strong>
                  {far.busy ? null : <span>{c.noneHint}</span>}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        {flat.length ? (
          <div ref={foot} className="dk-cmd-foot" aria-hidden>
            <span>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> {c.move}
            </span>
            <span>
              <Kbd>↵</Kbd> {c.open}
            </span>
            {far.failed ? <span>{c.searchFailed}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- decisions */

export function ago(iso: string, locale: Locale, now = Date.now()) {
  const minutes = Math.min(0, Math.round((Date.parse(iso) - now) / 60000));
  const f = new Intl.RelativeTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    { numeric: 'auto', style: 'short' },
  );
  if (minutes > -60) return f.format(minutes, 'minute');
  if (minutes > -1440) return f.format(Math.round(minutes / 60), 'hour');
  return f.format(Math.round(minutes / 1440), 'day');
}

/* ------------------------------------------------------------ account */

function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; lang?: string }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  const index = options.findIndex((o) => o.value === value);
  return (
    <fieldset className="dk-seg-row">
      <legend>{label}</legend>
      <div
        className="dk-seg"
        style={{ '--i': index, '--n': options.length } as CSSProperties}
      >
        <span className="dk-seg-thumb" aria-hidden />
        {options.map((o) => (
          <label key={o.value} lang={o.lang}>
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={o.value === value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

let turning: ViewTransition | null = null;

/**
 * The other language is the page the other way round, so nothing on it has a path to travel: one picture gives way
 * to the other. The server's copy follows once the change has settled (`settled`), not in the middle of it.
 */
export function setLocale(next: Locale) {
  document.cookie = serializePreferenceCookie(LOCALE_COOKIE, next);
  const scroll = captureClientLocale(next, document);
  const apply = (settled?: Promise<unknown>) =>
    flushSync(() => {
      window.dispatchEvent(
        new CustomEvent('lifter:locale-change', {
          detail: { locale: next, scroll, settled },
        }),
      );
    });
  /* The picture is held even with reduced motion, where the new one simply replaces it: the cards and the folding
     page take their mirrored places a frame after the commit, and that frame must never be seen. */
  if (typeof document.startViewTransition !== 'function')
    return apply(
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
    );
  const root = document.documentElement;
  /* Pressed again mid-way: finish the first change at once, then begin the next from a true picture. */
  turning?.skipTransition();
  root.dataset.turn = next;
  const vt = document.startViewTransition(() => apply(vt.finished));
  turning = vt;
  vt.ready.catch(() => {});
  void vt.finished.finally(() => {
    if (turning !== vt) return;
    turning = null;
    delete root.dataset.turn;
  });
}

/** One highlight that travels between the buttons instead of blinking from one to the next. */
function GlideList({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const [on, setOn] = useState<{ y: number; h: number; bad: boolean }>();
  const [shown, setShown] = useState(false);
  const to = (target: EventTarget) => {
    const b = (target as Element).closest('button');
    if (!b) return;
    setOn({
      y: b.offsetTop,
      h: b.offsetHeight,
      bad: b.dataset.danger !== undefined,
    });
    setShown(true);
  };
  return (
    <div
      className={className}
      onPointerOver={(e) => e.pointerType === 'mouse' && to(e.target)}
      onPointerLeave={() => setShown(false)}
      onFocus={(e) => e.target.matches(':focus-visible') && to(e.target)}
      onBlur={() => setShown(false)}
    >
      <span
        className="dk-glide"
        aria-hidden
        data-shown={shown || undefined}
        data-bad={on?.bad || undefined}
        style={{ blockSize: on?.h, transform: `translateY(${on?.y ?? 0}px)` }}
      />
      {children}
    </div>
  );
}

export function AccountPanel({
  shell,
  onClose,
  prefs = true,
  extra,
}: {
  shell: Deck;
  onClose: () => void;
  /** A line of its own for this portal, such as What's New. */
  extra?: ReactNode;
  /** Off where the toolbar already shows language and appearance. */
  prefs?: boolean;
}) {
  const { c, locale } = shell;
  const { profile, signing } = shell;
  const theme = useDocumentTheme();
  return (
    <div
      className="dk-account"
      onKeyDown={(e) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!step || (e.target as Element).matches('input')) return;
        e.preventDefault();
        const all = [
          ...e.currentTarget.querySelectorAll<HTMLElement>(
            '.dk-account-links button',
          ),
        ];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[
          i < 0
            ? step > 0
              ? 0
              : all.length - 1
            : (i + step + all.length) % all.length
        ]?.focus();
      }}
    >
      <div className="dk-account-id">
        <span className="dk-avatar" data-size="lg" aria-hidden>
          <bdi>{initialsOf(profile.name)}</bdi>
        </span>
        <span>
          <strong>{profile.name}</strong>
          {profile.email ? <bdi>{profile.email}</bdi> : null}
        </span>
      </div>
      {prefs ? (
        <>
          <Segments
            label={c.language}
            value={locale}
            options={[
              { value: 'en', label: 'English', lang: 'en' },
              { value: 'ar', label: 'العربية', lang: 'ar' },
            ]}
            onChange={setLocale}
          />
          <Segments
            label={c.theme}
            value={theme === 'dark' ? 'dark' : 'light'}
            options={[
              { value: 'light', label: c.light },
              { value: 'dark', label: c.dark },
            ]}
            onChange={(v) =>
              changeTheme(v, document.activeElement?.closest('label'))
            }
          />
        </>
      ) : null}
      <GlideList className="dk-account-links">
        {extra}
        <button
          type="button"
          onClick={() => {
            onClose();
            shell.setHelp(true);
          }}
        >
          <Keyboard size={18} aria-hidden />
          {c.shortcuts}
          <span className="dk-keys" aria-hidden>
            <Kbd>?</Kbd>
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            shell.visit({ key: 'settings', ws: shell.ws?.id });
          }}
        >
          <Settings2 size={18} aria-hidden />
          {c.settings}
          <ArrowUpRight size={16} aria-hidden className="dk-flip" />
        </button>
        <button
          type="button"
          data-danger
          aria-disabled={signing === 'busy' || undefined}
          onClick={shell.signOut}
        >
          <LogOut size={18} aria-hidden className="dk-flip" />
          {signing === 'busy' ? c.signingOut : c.signOut}
        </button>
      </GlideList>
      <p role="alert" className="dk-account-bad">
        {signing === 'failed' ? c.signOutFailed : null}
      </p>
    </div>
  );
}

/* ---------------------------------------------------------- shortcuts */

export function ShortcutSheet({
  shell,
  groups,
}: {
  shell: Deck;
  groups: readonly { label: string; items: readonly DeckKey[] }[];
}) {
  const { c, locale } = shell;
  const mod = useModKey();
  const page = usePageKeys();
  const { setHelp } = shell;
  useAskedForKeys(useCallback(() => setHelp(true), [setHelp]));
  const rows: [string, string[]][] = [
    [c.scSearch, [mod, 'K']],
    [c.scSidebar, [mod, 'B']],
    ...(shell.several
      ? ([
          [c.scChoose, ['W']],
          [c.scStep, ['[', ']']],
        ] as [string, string[]][])
      : []),
    [c.scHelp, ['H', '?']],
  ];
  return (
    <DeckDialog
      open={shell.help}
      onClose={() => shell.setHelp(false)}
      label={c.shortcuts}
      className="dk-help"
    >
      <div className="dk-panel-head">
        <h2>{c.shortcuts}</h2>
        <button
          type="button"
          className="dk-icon"
          aria-label={c.close}
          onClick={() => shell.setHelp(false)}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="dk-help-body">
        {page ? (
          <section className="dk-help-any">
            <h3>{page.title}</h3>
            <dl>
              {page.rows.map(([label, keys]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd dir="ltr">
                    {keys.map((k) => (
                      <Kbd key={k}>{k === 'Mod' ? mod : k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            {page.note ? <p className="dk-help-note">{page.note}</p> : null}
          </section>
        ) : null}
        <section className="dk-help-any">
          <h3>{c.scAnywhere}</h3>
          <dl>
            {rows.map(([label, keys]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd dir="ltr">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <label className="dk-switch">
            <span>
              <strong>{c.scSingle}</strong>
              <span>{c.scSingleHint}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={shell.single}
              onChange={(e) => shell.setSingle(e.target.checked)}
            />
          </label>
        </section>
        <section data-off={!shell.single || undefined}>
          <h3>{c.scThenLetter}</h3>
          <div className="dk-help-grid">
            {groups.map((g) => (
              <dl key={g.label}>
                {g.items.map((k) => (
                  <div key={k}>
                    <dt>{shell.plan.label(k, locale)}</dt>
                    <dd>
                      <Kbd>{shell.plan.letters[k]}</Kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
        </section>
      </div>
    </DeckDialog>
  );
}

/* --------------------------------------------------------- workspaces */

/** Quick switch: your few first, everyone by name, and a door to the full selector. */
export function WorkspaceList({
  shell,
  onClose,
}: {
  shell: Deck;
  onClose: () => void;
}) {
  const { c, key, locale, workspaces, ws, waits, total } = shell;
  const [q, setQ] = useState('');
  const far = useFarWorkspaces(shell, q);
  const { plan } = shell;
  const alt = plan.find.altitude(key);
  const f = fold(q);
  const rows = f
    ? workspaces.filter((w) => fold(w.label).includes(f)).slice(0, 8)
    : shell.deck;
  /* Stay on the page when it exists inside a workspace; otherwise land on that workspace's overview. */
  const choose = (id: string) => {
    onClose();
    shell.visit(shell.inWorkspace(id));
  };
  return (
    <div className="dk-wslist">
      {total > 7 ? (
        <input
          type="search"
          className="dk-input"
          value={q}
          placeholder={c.findWs}
          aria-label={c.findWs}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && f && rows[0]) choose(rows[0].id);
          }}
        />
      ) : null}
      <ul>
        {q || !plan.whole ? null : (
          <li>
            <button
              type="button"
              className="dk-wsrow"
              aria-current={!ws && alt !== 'needs' ? 'true' : undefined}
              onClick={() => {
                onClose();
                shell.visit(platformPlace(key));
              }}
            >
              <span className="dk-tile dk-tile-new" aria-hidden>
                <Layers size={18} />
              </span>
              <span className="dk-wsrow-name">
                {alt === 'never' ? c.wholePlatform : c.everywhere}
              </span>
              {!ws && alt !== 'needs' ? <Check size={18} aria-hidden /> : null}
            </button>
          </li>
        )}
        {rows.map((w) => {
          const n = waits.get(w.id)?.n;
          return (
            <li key={w.id}>
              <button
                type="button"
                className="dk-wsrow"
                aria-current={ws?.id === w.id ? 'true' : undefined}
                aria-disabled={(!plan.whole && !!w.status) || undefined}
                onClick={() => choose(w.id)}
              >
                <WsTile w={w} size={32} />
                <bdi className="dk-wsrow-name">{w.label}</bdi>
                {n ? (
                  <span className="dk-wsrow-n">{fill(c.waiting, { n })}</span>
                ) : null}
                {ws?.id === w.id ? <Check size={18} aria-hidden /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {q && !rows.length ? (
        <p className="dk-empty">
          {far === 'busy'
            ? c.searching
            : far === 'failed'
              ? c.searchFailed
              : fill(c.noWs, { q })}
        </p>
      ) : null}
      {alt !== 'never' && ws && shell.deck.length > 1 ? (
        <p className="dk-wsnote">
          {fill(c.stays, { page: plan.label(key, locale) })}
        </p>
      ) : null}
      {!plan.whole && total <= rows.length ? null : (
        <button
          type="button"
          className="dk-wsrow dk-wsnew"
          onClick={() => {
            onClose();
            shell.setSelecting({});
          }}
        >
          <span className="dk-tile dk-tile-new" aria-hidden>
            <Layers size={18} />
          </span>
          {total
            ? fill(c.seeAll, { n: total })
            : shell.unreadable
              ? c.wsFailed
              : c.noWsYet}
        </button>
      )}
    </div>
  );
}

/** Looks past the first page of workspaces as you type; what it finds joins the list. */
export function useFarWorkspaces(shell: Deck, q: string) {
  const { port, learn, total, workspaces } = shell;
  const term = total > workspaces.length ? q.trim() : '';
  const [got, setGot] = useState({ term: '', failed: false });
  useEffect(() => {
    if (!term) return;
    let live = true;
    const wait = window.setTimeout(() => {
      port
        .findWorkspaces(term)
        .catch(() => null)
        .then((found) => {
          if (!live) return;
          if (found) learn(found);
          setGot({ term, failed: !found });
        });
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [term, port, learn]);
  return !term
    ? 'idle'
    : got.term !== term
      ? 'busy'
      : got.failed
        ? 'failed'
        : 'idle';
}
