'use client';

/*
 * New tour: the editor before anything is chosen. The page stands asleep where it will stand awake, and beside it are
 * the words: who it is for, and every page they have. The question is also the field, so whoever knows what they want
 * just types it, a page or a part of one.
 */
import { ArrowLeft, Search } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Known } from '../../../lib/tours/health';
import {
  find,
  ROLES,
  type Dest,
  type Found,
  type Role,
} from '../../../lib/tours/find';
import { Dusk, fetchPicture, type Phase } from './Dusk';
import { homeDevice, pictureOf, writtenOn, type Look } from './known';
import { useRoom, useTall, useWholeWindow } from './room';
import { TileMark } from './TileMark';
import {
  Btn,
  Icon,
  layerOpen,
  typingIn,
  useNarrow,
  usePhone,
  useTouch,
  useWords,
} from './ui';

export type Chosen = { role: Role; page: Dest; anchor: string | null };

export function Start({
  roles = ROLES,
  look,
  known,
  at,
  empty,
  phase,
  opens,
  onAt,
  onChoose,
  onBack,
  onRisen,
}: {
  roles?: readonly Role[];
  look: Look;
  known: Known;
  /** The page it opens on: the one looked at last. */
  at: string | null;
  /** The very first tour: there is no list to go back to. */
  empty: boolean;
  phase: Phase;
  opens: 'from-part' | 'from-page';
  onAt: (id: string) => void;
  onChoose: (chosen: Chosen) => void;
  onBack: () => void;
  onRisen: () => void;
}) {
  const { c, locale, dir } = useWords();
  const phone = usePhone();
  const narrow = useNarrow();
  const touch = useTouch();
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const words = useRef<WordsApi>(null);
  const dock = useRef<HTMLDivElement>(null);
  // The very first time there is nothing to go back to, so the shell and its way out stay.
  const full = narrow && !empty;
  useWholeWindow(root, full);
  const room = useRoom(full);
  const tall = useTall(root, full, narrow ? 132 : 20);

  const all = useMemo(
    () => roles.flatMap((role) => role.pages.map((page) => ({ role, page }))),
    [roles],
  );
  const [q, setQ] = useState('');
  const [on, setOn] = useState<{ id: string; part: string | null }>(() => ({
    id: (
      all.find((p) => p.page.id === at) ??
      all.find((p) => at?.endsWith(':') && p.page.id.startsWith(at)) ??
      all[0]!
    ).page.id,
    part: null,
  }));
  /** A part the pointer or a finger is on. */
  const [point, setPoint] = useState<string | null>(null);
  const here = all.find((p) => p.page.id === on.id) ?? all[0]!;
  const device = phone ? 'phone' : homeDevice(here.page.portal);
  const deviceOf = useCallback(
    (portal: Dest['portal']) =>
      phone ? ('phone' as const) : homeDevice(portal),
    [phone],
  );
  const found = useMemo(
    () => find(q, roles, known, deviceOf, locale, writtenOn),
    [q, roles, known, deviceOf, locale],
  );
  const searching = q.trim() !== '';
  const items = useMemo<Found[]>(
    () =>
      searching
        ? found
        : here.role.pages.map((page) => ({
            role: here.role,
            page,
            anchor: null,
            name: page.name[locale],
          })),
    [searching, found, here.role, locale],
  );
  const index = items.findIndex(
    (i) => i.page.id === on.id && i.anchor === on.part,
  );

  const look2 = useCallback(
    (item: { page: Dest; anchor: string | null }) => {
      setPoint(null);
      setOn({ id: item.page.id, part: item.anchor });
      onAt(item.page.id);
    },
    [onAt],
  );
  const type = (next: string) => {
    setQ(next);
    const first = next.trim()
      ? find(next, roles, known, deviceOf, locale, writtenOn)[0]
      : null;
    if (first) look2(first);
    else if (on.part) setOn({ id: on.id, part: null });
  };
  /** Each role remembers the page looked at last. */
  const lastOf = useRef(new Map<string, string>());
  useEffect(() => {
    lastOf.current.set(here.role.id, here.page.id);
  }, [here]);
  const toRole = (role: Role) => {
    setQ('');
    const page =
      role.pages.find((p) => p.id === lastOf.current.get(role.id)) ??
      role.pages[0];
    if (page) look2({ page, anchor: null });
  };
  const step = (by: number) => {
    if (!items.length) return;
    const next = items[(Math.max(index, 0) + by + items.length) % items.length];
    if (next) look2(next);
  };
  const choose = (page: Dest, role: Role, anchor: string | null) => {
    if (phase !== 'asleep') return;
    onChoose({ role, page, anchor });
  };

  /* The photographs of this role are fetched at once, the others when there is nothing better to do. */
  useEffect(() => {
    const srcs = (pages: readonly Dest[]) =>
      pages.flatMap((p) =>
        [false, true].flatMap(
          (down) =>
            pictureOf(p.portal, p.path, deviceOf(p.portal), look, down) ?? [],
        ),
      );
    srcs(here.role.pages).forEach((s) => void fetchPicture(s));
    const rest = () =>
      new Set(srcs(all.map((p) => p.page))).forEach(
        (s) => void fetchPicture(s),
      );
    const idle = window.requestIdleCallback?.(rest, { timeout: 2500 });
    return () => {
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [here.role, all, look, deviceOf]);

  const latest = useRef({ q, step, toRole, here, onBack, phase, roles });
  useEffect(() => {
    latest.current = { q, step, toRole, here, onBack, phase, roles };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const now = latest.current;
      if (now.phase !== 'asleep' || e.defaultPrevented || layerOpen()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (now.q) return type('');
        return now.onBack();
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      // Typing anywhere asks the question. The slash is the shell's own way to a search field.
      if (typingIn(e.target)) return;
      if (e.key.length === 1 && e.key !== ' ') {
        if (e.key === '/') e.preventDefault();
        e.stopPropagation();
        words.current?.focus();
      }
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads what is current from a ref
  }, []);

  /* On a desk the caret is already waiting in the question; on a phone a keyboard would hide the page. */
  useEffect(() => {
    if (!touch) words.current?.focus();
  }, [touch]);

  /* On a small screen both are layers over the window: the light has to be on top of the page it opens on. */
  useLayoutEffect(() => {
    const el = root.current;
    if (phase !== 'rising' || !full || !el) return;
    const raise = () => {
      if (!el.matches(':popover-open')) return;
      el.hidePopover();
      el.showPopover();
    };
    raise();
    // While developing, React runs the editor's effects twice and the second time puts it on top again.
    if (process.env.NODE_ENV === 'production') return;
    const again = requestAnimationFrame(raise);
    return () => cancelAnimationFrame(again);
  }, [phase, full]);

  /* The chosen word goes up to where the editor says which page this is, while the others leave. */
  const [climb, setClimb] = useState<Climb | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (phase !== 'rising' || narrow || reduced || !el) return;
    const word = el.querySelector<HTMLElement>(
      '.tg-dests [aria-selected="true"] b',
    );
    const goal = document.querySelector<HTMLElement>(
      '.tg-editor:not(.tg-start) .tg-page-now > span',
    );
    if (!word || !goal || word.textContent !== goal.textContent) return;
    const o = el.getBoundingClientRect();
    const a = word.getBoundingClientRect();
    const b = goal.getBoundingClientRect();
    const right = dir === 'rtl';
    setClimb({
      word: goal.textContent,
      left: a.left - o.left,
      top: a.top - o.top,
      width: a.width,
      x: right ? b.right - a.right : b.left - a.left,
      y: b.top + b.height / 2 - (a.top + a.height / 2),
      scale: b.width / a.width,
    });
  }, [phase, narrow, reduced, dir]);

  const [under, setUnder] = useState(0);
  useLayoutEffect(() => {
    const el = dock.current;
    if (!phone || !el) return;
    const read = () => setUnder(el.offsetHeight - 26);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      ro.disconnect();
      setUnder(0);
    };
  }, [phone]);

  const part = point ?? on.part;
  const list = (
    <Ask
      ref={words}
      q={q}
      roles={roles}
      role={here.role}
      items={items}
      index={index}
      searching={searching}
      onType={type}
      onRole={toRole}
      onLook={look2}
      onStep={step}
      onGo={(item) => choose(item.page, item.role, item.anchor)}
    />
  );

  return (
    <section
      ref={root}
      className="tg tg-editor tg-start"
      data-phase={phase}
      data-full={full || undefined}
      data-phone={phone || undefined}
      data-tablet={(full && !phone) || undefined}
      lang={locale}
      dir={dir}
      aria-label={c.newTour}
      aria-hidden={phase !== 'asleep' || undefined}
      inert={phase !== 'asleep'}
      style={
        full
          ? room
            ? { height: room.height, top: room.top }
            : undefined
          : tall
            ? { height: tall }
            : undefined
      }
    >
      <header className="tg-ed-head">
        {empty ? (
          phone ? null : (
            <TileMark />
          )
        ) : (
          <Icon
            label={c.backToTours}
            keys="Esc"
            side="bottom"
            className="tg-back"
            onClick={onBack}
          >
            <ArrowLeft
              size={20}
              strokeWidth={2}
              className="tg-flip"
              aria-hidden
            />
          </Icon>
        )}
        <div className="tg-ed-name">
          <h1 className="tg-name" data-first={empty || undefined}>
            {empty ? c.title : c.newTour}
          </h1>
          {phone && !empty ? null : (
            <p>
              <span>{empty ? c.pickEmpty : here.role.name[locale]}</span>
            </p>
          )}
        </div>
      </header>
      <div className="tg-ed-body">
        <Dusk
          dest={here.page}
          look={look}
          device={device}
          part={part}
          pointed={point !== null}
          phase={phase}
          opens={opens}
          under={phone && phase === 'asleep' ? under : 0}
          onPoint={setPoint}
          onStart={(anchor) => choose(here.page, here.role, anchor)}
          onStep={step}
          onRisen={onRisen}
        />
        {phone ? null : <div className="tg-side tg-ask">{list}</div>}
      </div>
      {phone ? (
        <div ref={dock} className="tg-ask tg-ask-dock">
          {list}
          <Btn
            look="main"
            onClick={() => choose(here.page, here.role, part)}
            disabled={items.length === 0}
          >
            {c.startHere}
          </Btn>
        </div>
      ) : null}
      {climb && phase === 'rising' ? (
        <motion.b
          className="tg-climb"
          aria-hidden
          style={{
            left: climb.left,
            top: climb.top,
            width: climb.width,
            transformOrigin: dir === 'rtl' ? '100% 50%' : '0 50%',
          }}
          initial={{ x: 0, y: 0, scale: 1 }}
          animate={{ x: climb.x, y: climb.y, scale: climb.scale }}
          transition={{ type: 'spring', visualDuration: 0.4, bounce: 0 }}
        >
          {climb.word}
        </motion.b>
      ) : null}
    </section>
  );
}

type Climb = {
  word: string;
  left: number;
  top: number;
  width: number;
  x: number;
  y: number;
  scale: number;
};
type WordsApi = { focus: () => void };

/** The question, who it is for, and the pages. */
const Ask = forwardRef<
  WordsApi,
  {
    q: string;
    roles: readonly Role[];
    role: Role;
    items: Found[];
    index: number;
    searching: boolean;
    onType: (q: string) => void;
    onRole: (role: Role) => void;
    onLook: (item: Found) => void;
    onStep: (by: number) => void;
    onGo: (item: Found) => void;
  }
>(function Ask(
  {
    q,
    roles,
    role,
    items,
    index,
    searching,
    onType,
    onRole,
    onLook,
    onStep,
    onGo,
  },
  ref,
) {
  const { c, locale, dir } = useWords();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const line = useRef<HTMLDivElement>(null);
  /** Safari's click does not say it came from a finger, so the press is asked. */
  const finger = useRef(false);
  /*
   * On its way to the page, the pointer crosses the words between. While it heads there they stay as they are; a word
   * it stops on is lit a moment later.
   */
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const stop = useRef(0);
  useEffect(() => () => window.clearTimeout(stop.current), []);
  const passing = (e: {
    clientX: number;
    clientY: number;
    timeStamp: number;
  }) => {
    const now = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    // Where it was a moment ago, or where it last stood still.
    const recent = trail.current.filter((p) => now.t - p.t < 110);
    const from = recent[0] ?? trail.current.at(-1) ?? now;
    trail.current = [...recent, now];
    const away = (now.x - from.x) * (dir === 'rtl' ? 1 : -1);
    return away > 5 && away > Math.abs(now.y - from.y) * 0.35;
  };
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus({ preventScroll: true }),
  }));

  /* The word that is lit is always in view. */
  useLayoutEffect(() => {
    const li = list.current?.children[index] as HTMLElement | undefined;
    li?.scrollIntoView({ block: 'nearest' });
  }, [index, role, searching]);
  useLayoutEffect(() => {
    const el = line.current;
    const now = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !now || el.scrollWidth <= el.clientWidth) return;
    const a = el.getBoundingClientRect();
    const b = now.getBoundingClientRect();
    if (b.left < a.left + 16 || b.right > a.right - 16)
      el.scrollBy({
        left: b.left + b.width / 2 - (a.left + a.width / 2),
        behavior: 'smooth',
      });
  }, [role, searching]);

  const active = items[index];
  return (
    <>
      <label className="tg-question" data-asked={q ? '' : undefined}>
        <span aria-hidden>{c.ask}</span>
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-label={c.ask}
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={active ? `${id}-${index}` : undefined}
          aria-describedby={`${id}-how`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          value={q}
          dir={q ? 'auto' : undefined}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              onStep(e.key === 'ArrowDown' ? 1 : -1);
            } else if (
              (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
              !q
            ) {
              e.preventDefault();
              const on = (e.key === 'ArrowRight') === (dir === 'ltr') ? 1 : -1;
              const n = roles.indexOf(role) + on + roles.length;
              onRole(roles[n % roles.length]!);
            } else if (e.key === 'Enter' && active) {
              e.preventDefault();
              onGo(active);
            }
          }}
        />
        <Search size={20} strokeWidth={2} aria-hidden />
        <span id={`${id}-how`} className="tg-only">
          {c.askHow}
        </span>
      </label>
      {searching ? null : (
        <div ref={line} className="tg-roles" role="group" aria-label={c.whoFor}>
          {roles.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r === role}
              onClick={() => onRole(r)}
            >
              {r.name[locale]}
            </button>
          ))}
        </div>
      )}
      <ul
        ref={list}
        id={`${id}-list`}
        className="tg-dests"
        role="listbox"
        aria-label={searching ? c.ask : role.name[locale]}
        data-searching={searching || undefined}
        onPointerLeave={() => {
          window.clearTimeout(stop.current);
          trail.current = [];
        }}
      >
        {items.map((item, i) => (
          <li
            key={`${item.page.id}${item.anchor ?? ''}`}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === index}
            onPointerDown={(e) => {
              finger.current = e.pointerType === 'touch';
              // The question keeps the caret.
              if (!finger.current) e.preventDefault();
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'touch') return;
              const going = passing(e);
              window.clearTimeout(stop.current);
              if (i === index) return;
              if (going)
                stop.current = window.setTimeout(() => onLook(item), 260);
              else onLook(item);
            }}
            onClick={() =>
              finger.current && i !== index ? onLook(item) : onGo(item)
            }
          >
            <span className="tg-dest">
              <b>{item.name}</b>
              {searching ? (
                <small>
                  {item.anchor ? `${item.page.name[locale]} · ` : ''}
                  {item.role.name[locale]}
                </small>
              ) : null}
            </span>
            <ArrowLeft
              size={18}
              strokeWidth={2.2}
              className="tg-go"
              aria-hidden
            />
          </li>
        ))}
      </ul>
      {items.length === 0 ? <p className="tg-lost">{c.nothing(q)}</p> : null}
      <p className="tg-only" role="status">
        {searching ? c.foundN(items.length) : ''}
      </p>
    </>
  );
});
