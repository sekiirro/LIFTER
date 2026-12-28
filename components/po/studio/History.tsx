'use client';

/**
 * The record under the strip. A day is written once and everything done that day stands beside it; a person is named
 * once for everything they did in a row. Each kind of change is drawn as what it did: seats as the block that was added
 * to the block that was there, a feature as its switch, a look as the colour it came from under the colour it became.
 * Pointing at a change lets it happen again.
 */
import {
  Archive,
  ChevronRight,
  ArchiveRestore,
  Armchair,
  FileText,
  Images,
  Paintbrush,
  PauseCircle,
  PenLine,
  Play,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { deriveBrand, DEFAULT_BRAND } from '../../../lib/design/color';
import { FEATURES } from '../../../lib/platform-owner/features';
import type { Locale } from '../../../lib/design/preferences';
import {
  clock,
  dayNumber,
  monthName,
  monthYear,
  num,
  weekday,
  type StudioCopy,
} from './copy';
import { FEATURE_ICON } from './Features';
import { kindOf, more, type Kind, type More } from './more';
import { Avatar, Chev, css } from './parts';
import type { Change } from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio } from './store';
import { Roll } from './ui';
import type { Words } from './words';
import { spot } from './year-shape';

export type Jump = { n: number; month: number | null; id?: string };
const KINDS: Kind[] = ['all', 'seats', 'member', 'feature', 'look', 'state'];
const STEP = 40;
type Day = { key: string; at: string; list: Change[] };
type Months = { key: string; at: string; index: number | null; days: Day[] };

const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
function group(list: Change[], shown: string[]): Months[] {
  const out: Months[] = [];
  for (const c of list) {
    const d = cairo.format(new Date(c.at));
    const k = d.slice(0, 7);
    let m = out.at(-1);
    if (m?.key !== k) {
      const index = shown.indexOf(k);
      m = { key: k, at: c.at, index: index < 0 ? null : index, days: [] };
      out.push(m);
    }
    const last = m.days.at(-1);
    if (last?.key === d) last.list.push(c);
    else m.days.push({ key: d, at: c.at, list: [c] });
  }
  return out;
}

export function History({
  open,
  flow,
  jump,
  onSee,
}: {
  open: boolean;
  /** Part of the page's own scroll, as on a phone. */
  flow: boolean;
  jump: Jump;
  /** The month now at the top. */
  onSee: (month: number) => void;
}) {
  const { model, locale, t, w } = useStudio();
  const m = more(locale);
  const still = useReducedMotion();
  const [kind, setKind] = useState<Kind>('all');
  const [n, setN] = useState(STEP);
  const [lit, setLit] = useState<string | null>(null);
  /* Nothing is built until it is asked for, and it stays afterwards. */
  const [used, setUsed] = useState(open);
  if (open && !used) setUsed(true);
  /* Built while nothing else is going on, so opening it is only movement. */
  useEffect(() => {
    if (used) return;
    const idle =
      window.requestIdleCallback ??
      ((run: () => void) => window.setTimeout(run, 1200));
    const id = idle(() => setUsed(true), { timeout: 4000 });
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id);
  }, [used]);
  const box = useRef<HTMLDivElement>(null);
  const steering = useRef(0);
  const count = useMemo(() => {
    const by = { all: model.changes.length } as Record<Kind, number>;
    for (const c of model.changes) by[kindOf(c)] = (by[kindOf(c)] ?? 0) + 1;
    return by;
  }, [model.changes]);
  const kinds = KINDS.filter((k) => count[k]);
  const keys = useMemo(() => model.months.map((x) => x.key), [model.months]);
  const list = useMemo(
    () =>
      kind === 'all'
        ? model.changes
        : model.changes.filter((c) => kindOf(c) === kind),
    [model.changes, kind],
  );

  /* A month asked for by the strip may lie beyond what is built so far. */
  const [asked, setAsked] = useState(jump.n);
  if (asked !== jump.n) {
    setAsked(jump.n);
    const inKind = jump.id
      ? list.some((c) => c.id === jump.id)
      : list.length > 0;
    const whole = inKind ? list : model.changes;
    if (!inKind) setKind('all');
    const i = jump.id
      ? whole.findIndex((c) => c.id === jump.id)
      : jump.month === null
        ? 0
        : whole.findIndex((c) => {
            return spot(c.at).key <= keys[jump.month!]!;
          });
    setN((v) => Math.max(v, i + STEP));
  }
  const months = useMemo(
    () => (used ? group(list.slice(0, n), keys) : []),
    [used, list, n, keys],
  );

  const place = useCallback(
    (el: HTMLElement, soft: boolean) => {
      steering.current = performance.now() + (soft ? 700 : 80);
      const behavior = soft && !still ? 'smooth' : 'instant';
      if (flow) {
        const top = el.getBoundingClientRect().top + window.scrollY - 236;
        window.scrollTo({ top, behavior });
      } else {
        const root = box.current!;
        const top =
          el.getBoundingClientRect().top -
          root.getBoundingClientRect().top +
          root.scrollTop -
          14;
        root.scrollTo({ top, behavior });
      }
    },
    [flow, still],
  );
  const was = useRef({ n: 0, open: false });
  useLayoutEffect(() => {
    if (!open) {
      was.current.open = false;
      return;
    }
    if (was.current.n === jump.n && was.current.open) return;
    const fresh = !was.current.open;
    was.current = { n: jump.n, open: true };
    const root = box.current!;
    const el = jump.id
      ? root.querySelector<HTMLElement>(`[data-id="${jump.id}"]`)
      : [...root.querySelectorAll<HTMLElement>('[data-month]')].find(
          (s) => jump.month === null || Number(s.dataset.month) <= jump.month,
        );
    if (el && !(flow && fresh && !jump.id)) place(el, !fresh);
    if (!jump.id) return;
    const on = window.setTimeout(() => setLit(jump.id!), fresh ? 260 : 0);
    const off = window.setTimeout(() => setLit(null), 1900);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, [open, jump, flow, place]);

  /* Reading moves the strip; the strip moving the page does not answer itself. */
  const see = useRef(onSee);
  useEffect(() => {
    see.current = onSee;
  });
  useEffect(() => {
    if (!open) return;
    const root = box.current!;
    const target: HTMLElement | Window = flow ? window : root;
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = flow ? 250 : root.getBoundingClientRect().top + 40;
      const end = flow
        ? root.getBoundingClientRect().bottom - window.innerHeight
        : root.scrollHeight - root.scrollTop - root.clientHeight;
      if (end < 500) setN((v) => (v < list.length ? v + STEP : v));
      if (performance.now() < steering.current) return;
      let now: number | null = null;
      for (const s of root.querySelectorAll<HTMLElement>('[data-month]')) {
        if (s.getBoundingClientRect().top > line && now !== null) break;
        now = Number(s.dataset.month);
        if (s.getBoundingClientRect().top > line) break;
      }
      if (now !== null && now >= 0) see.current(now);
    };
    const on = () => {
      frame ||= requestAnimationFrame(read);
    };
    target.addEventListener('scroll', on, { passive: true });
    return () => {
      target.removeEventListener('scroll', on);
      cancelAnimationFrame(frame);
    };
  }, [open, flow, list.length]);

  return (
    <div className="st-history">
      {kinds.length > 2 && model.changes.length > 5 ? (
        <div className="st-filter" role="group" aria-label={m.history.filter}>
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setN(STEP);
                if (!flow) box.current?.scrollTo({ top: 0 });
              }}
            >
              {m.history.kinds[k]} <b>{num(count[k])}</b>
            </button>
          ))}
        </div>
      ) : null}
      <div
        ref={box}
        className="st-history-list"
        data-flow={flow || undefined}
        role="region"
        aria-label={m.history.label}
        tabIndex={flow ? undefined : 0}
      >
        {months.map((x) => (
          <section key={x.key} data-month={x.index ?? -1}>
            <h3>
              {x.index === null
                ? monthYear(x.at, locale)
                : monthName(x.key, locale)}
            </h3>
            {x.days.map((d) => (
              <div key={d.key} className="st-day">
                <p>
                  <b>{dayNumber(d.key)}</b>
                  <span>{weekday(d.at, locale, flow)}</span>
                </p>
                <ul>
                  {d.list.map((c, i) => (
                    <Event
                      key={c.id}
                      c={c}
                      lit={lit === c.id}
                      /* The same person, straight after: said once. */
                      same={i > 0 && d.list[i - 1]!.by === c.by}
                      locale={locale}
                      t={t}
                      w={w}
                      m={m}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
        {n >= list.length && list.length > 3 && !model.older ? (
          <p className="st-history-end">
            {kind === 'all' ? (
              m.history.beginning
            ) : (
              <button
                type="button"
                className="st-go"
                onClick={() => setKind('all')}
              >
                {m.history.showAll}
                <Chev />
              </button>
            )}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- change */

const STATE_ICON: Record<
  'opened' | 'suspended' | 'resumed' | 'archived' | 'restored',
  LucideIcon
> = {
  opened: Sparkles,
  suspended: PauseCircle,
  resumed: Play,
  archived: Archive,
  restored: ArchiveRestore,
};

const Event = memo(function Event({
  c,
  lit,
  same,
  locale,
  t,
  w,
  m,
}: {
  c: Change;
  lit: boolean;
  same: boolean;
  locale: Locale;
  t: StudioCopy;
  w: Words;
  m: More;
}) {
  /* For one frame it is as it was; then it becomes what it is. */
  const [before, setBefore] = useState(false);
  const still = useReducedMotion();
  const again = () => {
    if (still || before) return;
    setBefore(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setBefore(false)));
  };
  const { lead, title, note, draw } = say(c, before, locale, t, w, m);
  return (
    <li
      className="st-event"
      data-id={c.id}
      data-lit={lit || undefined}
      data-kind={c.what.on}
      data-before={before || undefined}
    >
      <span className="st-event-lead" aria-hidden>
        {lead}
      </span>
      <p>
        <b>
          <bdi>{title}</bdi>
        </b>
        <span>{note}</span>
      </p>
      {draw ? (
        <span
          className="st-event-draw"
          onPointerEnter={(e) => e.pointerType === 'mouse' && again()}
        >
          {draw}
        </span>
      ) : null}
      <p className="st-event-who">
        {same ? null : c.by ? (
          <bdi>{c.by}</bdi>
        ) : (
          <span title="">{m.history.nobody}</span>
        )}
        <time dateTime={c.at}>{clock(c.at, locale)}</time>
      </p>
    </li>
  );
});

function say(
  c: Change,
  before: boolean,
  locale: Locale,
  t: StudioCopy,
  w: Words,
  m: More,
): {
  lead: React.ReactNode;
  title: string;
  note: string;
  draw?: React.ReactNode;
} {
  const { what } = c;
  const h = m.history;
  const sep = locale === 'ar' ? '، ' : ', ';
  switch (what.on) {
    case 'seats': {
      const { from, to, deleted } = what;
      const by = from !== null && to !== null ? to - from : null;
      return {
        lead: <Armchair size={18} />,
        title: t.changes.seats[what.kind],
        note: [
          by
            ? by > 0
              ? h.added(num(by))
              : h.fewer(num(-by))
            : to === null
              ? h.limitOff
              : from === null
                ? h.limitOn
                : null,
          deleted ? h.deleted(deleted) : null,
        ]
          .filter(Boolean)
          .join(sep),
        draw: <Block from={from} to={to} before={before} none={h.limitOff} />,
      };
    }
    case 'feature': {
      const Icon = FEATURE_ICON[what.id];
      return {
        lead: <Icon size={18} />,
        title: FEATURES.find((f) => f.id === what.id)!.copy[locale].name,
        note: first(what.to ? t.changes.on : t.changes.off),
        draw: (
          <Turn from={what.to ? h.off : h.on} to={what.to ? h.on : h.off} />
        ),
      };
    }
    case 'member':
    case 'left': {
      const name = what.name ?? h.noName;
      return {
        lead: <Avatar name={name} size={36} />,
        title: name,
        note: (what.on === 'member' ? h.joined : h.left)[what.role],
      };
    }
    case 'papers':
      return {
        lead: <FileText size={18} />,
        title: what.plain ? h.papersPlain : h.papers,
        note: h.papersWhy,
      };
    case 'renamed':
      return {
        lead: <PenLine size={18} />,
        title: h.renamed,
        note: what.from && what.to ? t.changes.fromTo(what.from, what.to) : '',
      };
    case 'look': {
      const parts = [
        what.colour ? h.look.colour : null,
        what.corners
          ? h.look.turned(
              h.look.corners,
              w.look.corner[what.corners.from],
              w.look.corner[what.corners.to],
            )
          : null,
        what.tone
          ? h.look.turned(
              h.look.tone,
              w.look.tone[what.tone.from],
              w.look.tone[what.tone.to],
            )
          : null,
        what.images ? h.look.images(what.images) : null,
        what.signin ? h.look.signin[what.signin] : null,
      ].filter(Boolean);
      return {
        lead:
          what.images && !what.colour ? (
            <Images size={18} />
          ) : (
            <Paintbrush size={18} />
          ),
        title: what.plain ? h.look.plain : h.look.some,
        note: parts.join(sep),
        draw: what.colour ? (
          <span
            className="st-dye"
            style={css({
              '--a': fill(what.colour.from),
              '--st-b': fill(what.colour.to),
            })}
            role="img"
            aria-label={`${what.colour.from ?? 'LIFTER'} – ${what.colour.to ?? 'LIFTER'}`}
          >
            <i />
            <i />
          </span>
        ) : undefined,
      };
    }
    default: {
      const Icon = STATE_ICON[what.on];
      return {
        lead: <Icon size={18} />,
        title: h.state[what.on],
        note: h.stateWhy[what.on],
      };
    }
  }
}
const fills = new Map<string, string>();
const fill = (hex: string | null) => {
  const from = hex ?? DEFAULT_BRAND;
  if (!fills.has(from)) fills.set(from, deriveBrand(from).light.fill);
  return fills.get(from)!;
};

/** One word taking the place of another. Not a switch: nothing here can be pressed. */
const first = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const Turn = ({ from, to }: { from: string; to: string }) => (
  <span className="st-turned">
    <s>{from}</s>
    <ChevronRight size={14} className="dk-flip" aria-hidden />
    <b>{to}</b>
  </span>
);

/** What was there, and what was added to it or taken off, drawn to one scale. */
function Block({
  from,
  to,
  before,
  none,
}: {
  from: number | null;
  to: number | null;
  before: boolean;
  none: string;
}) {
  if (from === null || to === null)
    return (
      <span className="st-block-n">
        {from === null ? null : <s>{num(from)}</s>}
        <b>{to === null ? none : num(to)}</b>
      </span>
    );
  const less = to < from;
  const base = Math.min(from, to);
  const by = Math.abs(to - from);
  return (
    <span className="st-block-n">
      <span
        className="st-block"
        data-less={less || undefined}
        dir="ltr"
        aria-hidden
      >
        <i style={{ flexGrow: Math.max(base, by) }}>{num(base)}</i>
        <i style={{ flexGrow: by }}>
          <span>
            {less ? '−' : '+'}
            {num(by)}
          </span>
        </i>
      </span>
      <b>
        <Roll>{num(before ? from : to)}</Roll>
      </b>
    </span>
  );
}
