'use client';

/**
 * The Year. The workspace as it happened: people joining above the line, the money they brought below it, and every
 * change made to the workspace pinned on the line between them. The sections stand over it and open in the same place.
 */
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useCompactViewport } from '../../shell/wo/hooks';
import { FEATURE_GROUPS, FEATURES } from '../../../lib/platform-owner/features';
import { useReportUnsaved } from '../deck/useReportUnsaved';
import { useNumberedOptions } from '../deck/pageKeys';
import { PlanBooks } from '../documents/PlanBooks';
import { useBooks } from '../documents/store';
import { MiniBooks, booksSay, warmBooks } from '../documents/tab';
import { ClientsToday } from './Clients';
import { Features } from './Features';
import { Identity } from './Header';
import { Look } from './Look';
import { travel } from './move';
import { Avatar, css, isNew, WAIT_ICON } from './parts';
import {
  SECTIONS,
  type Month,
  type SeatKind,
  type Section,
} from '../../../lib/platform-owner/workspace-studio-model';
import { Seats } from './Seats';
import { StalePill, Start, SuspendedNote } from './states';
import { useEdited, useStudio } from './store';
import { Team } from './Team';
import { TheYear } from './TheYear';
import { drawn, shape } from './year-shape';

const BODY: Record<Section, () => ReactNode> = {
  overview: Overview,
  seats: Seats,
  team: Team,
  features: Features,
  appearance: Look,
  documents: PlanBooks,
};

export function Year() {
  const { section: asked, locale, t, go } = useStudio();
  useNumberedOptions(t.sectionsLabel, SECTIONS, t.sections, go);
  const edited = useEdited();
  /* The tab answers in its own frame; what it opens is built right after. */
  const section = useDeferredValue(asked);
  const phone = useCompactViewport();
  const Body = BODY[section];
  /* Edits stay when another section opens, so leaving the page is what has to be asked about. */
  const { unsaved } = useBooks();
  useReportUnsaved(edited !== '' || unsaved);
  /* Which way the new section comes from: the side its tab is on. */
  const at = SECTIONS.indexOf(section);
  const [seen, setSeen] = useState({ at, from: 0, prev: '' });
  if (seen.at !== at)
    setSeen({ at, from: Math.sign(at - seen.at), prev: SECTIONS[seen.at]! });
  return (
    <>
      <Identity>
        <div className="st-id-more">
          <StalePill />
          <Asks />
        </div>
      </Identity>
      <SuspendedNote />
      {phone ? <Strip /> : <Tabs />}
      {/* Surfaces are there at once and people travel to their new place; only the words arrive. */}
      <div
        key={section}
        className="st-stage"
        data-prev={seen.prev || undefined}
        data-from={
          seen.from
            ? seen.from * (locale === 'ar' ? -1 : 1) > 0
              ? 'right'
              : 'left'
            : 'first'
        }
      >
        <Body />
      </div>
    </>
  );
}

/** What waits, beside the name. Nothing waiting takes no room. */
function Asks() {
  const { model, waiting, t, section } = useStudio();
  if (!waiting.length || section !== 'overview') return null;
  const full = (['clients', 'trainers', 'sales'] as SeatKind[]).filter((k) => {
    const { used, limit } = model.seats[k];
    return limit !== null && used >= limit;
  });
  return (
    <ul className="st-asks" aria-label={t.waiting}>
      {waiting.map((w, i) => {
        const Icon = WAIT_ICON[w.kind];
        const hours =
          w.since === null
            ? null
            : Math.max(0, Math.floor((model.now - w.since) / 3_600_000));
        return (
          <li key={w.kind}>
            <Link className="st-ask" href={w.href} data-first={!i || undefined}>
              <Icon size={18} aria-hidden />
              <span>
                <b>
                  {w.kind === 'capacity' && full.length === 1
                    ? t.full[full[0]!](model.seats[full[0]!].limit!)
                    : t.ask1[w.kind](w.n)}
                </b>
                {hours === null ? null : <span>{t.waited(w.kind, hours)}</span>}
              </span>
              <span className="st-ask-verb">{t.verb[w.kind]}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------ sections */

/** Each section shows its own state before it is opened. */
function Tabs() {
  const { section, go, model, t, w, locale } = useStudio();
  const edited = useEdited();
  const books = useBooks();
  const { clients } = model.seats;
  const coaches = model.members.filter((m) => m.role === 'trainer');
  const off = Object.values(model.features).filter((on) => !on).length;
  const now = model.months.at(-1)!;
  const part =
    clients.limit === null ? 0 : Math.min(1, clients.used / clients.limit);
  const tight = clients.limit !== null && clients.used >= clients.limit;
  const cells: Record<
    Section,
    { says: string; draw: ReactNode; tight?: boolean }
  > = {
    overview: {
      says: t.newNow(now.joined ?? 0),
      draw: <MiniYear months={model.months} />,
    },
    seats: {
      says:
        clients.limit === null
          ? t.seat.unlimited
          : tight
            ? t.seat.full
            : t.seat.free(clients.limit - clients.used),
      tight,
      draw: (
        <svg
          viewBox="0 0 36 36"
          className="st-ring"
          style={css({ '--v': part })}
          data-tight={tight || undefined}
        >
          <circle cx="18" cy="18" r="14" />
          {part ? <circle cx="18" cy="18" r="14" pathLength={1} /> : null}
        </svg>
      ),
    },
    team: {
      says: coaches.length ? t.n.coaches(coaches.length) : w.team.noCoach,
      draw: (
        <span className="st-stack">
          {(coaches.length ? coaches : model.members).slice(0, 3).map((m) => (
            <Avatar key={m.id} name={m.name} size={26} one />
          ))}
        </span>
      ),
    },
    features: {
      says: off ? t.feature.off(off) : t.feature.allOn,
      draw: (
        <span className="st-pips">
          {FEATURE_GROUPS.map((g) => (
            <span key={g}>
              {FEATURES.filter((f) => f.group === g).map((f) => (
                <i key={f.id} data-on={model.features[f.id] || undefined} />
              ))}
            </span>
          ))}
        </span>
      ),
    },
    appearance: {
      says: model.look.colour ? t.look.custom : t.look.default,
      draw: (
        <span
          className="st-mini-look"
          style={css({ '--c': model.look.colour ?? 'var(--tint-fill)' })}
        />
      ),
    },
    documents: {
      says: booksSay(books, locale),
      draw: <MiniBooks books={books} colour={model.look.colour} />,
    },
  };
  return (
    <nav className="st-tabs" aria-label={t.sectionsLabel} lang={locale}>
      {SECTIONS.map((s) => (
        <button
          key={s}
          type="button"
          data-tour={`workspace-${s}`}
          aria-current={s === section ? 'page' : undefined}
          onPointerEnter={s === 'documents' ? warmBooks : undefined}
          onFocus={s === 'documents' ? warmBooks : undefined}
          onClick={() => go(s)}
        >
          {s === section ? (
            <motion.i
              layoutId="st-tab"
              className="st-tab-thumb"
              layoutDependency={section}
              transition={travel}
            />
          ) : null}
          <span>
            <b>
              {t.sections[s]}
              {!edited.includes(s) ? null : (
                <i className="st-edited" role="img" aria-label={w.save.some} />
              )}
            </b>
            <small data-tight={cells[s].tight || undefined}>
              {cells[s].says}
            </small>
          </span>
          <span className="st-tab-draw" aria-hidden>
            {cells[s].draw}
          </span>
        </button>
      ))}
    </nav>
  );
}

/** On a phone the sections are one line that slides under the thumb. */
function Strip() {
  const { section, go, model, t, w } = useStudio();
  const edited = useEdited();
  const box = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { used, limit } = model.seats.clients;
  useEffect(() => {
    const el = box.current;
    const on = el?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !on) return;
    /* Only the strip moves, never the page. */
    const a = el.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    el.scrollBy({
      left: b.left + b.width / 2 - (a.left + a.width / 2),
      behavior: still ? 'instant' : 'smooth',
    });
  }, [section, still]);
  return (
    <nav className="st-strip" ref={box} aria-label={t.sectionsLabel}>
      {SECTIONS.map((s) => (
        <button
          key={s}
          type="button"
          data-tour={`workspace-${s}`}
          aria-current={s === section ? 'page' : undefined}
          onClick={() => go(s)}
        >
          {s === section ? (
            <motion.i
              layoutId="st-strip"
              className="st-tab-thumb"
              layoutDependency={section}
              transition={travel}
            />
          ) : null}
          <span>
            {t.sections[s]}
            {!edited.includes(s) ? null : (
              <i className="st-edited" role="img" aria-label={w.save.some} />
            )}
            {s === 'seats' && limit !== null && used >= limit ? (
              <i className="st-strip-dot" aria-label={t.seat.full} role="img" />
            ) : null}
          </span>
        </button>
      ))}
    </nav>
  );
}

function MiniYear({ months }: { months: Month[] }) {
  const top = Math.max(1, ...months.map((m) => m.joined ?? 0));
  const low = Math.max(1, ...months.map((m) => m.egp ?? 0));
  const g = shape(drawn(months), 52, 14, 11, 2, top, low);
  return (
    <svg viewBox="0 0 52 27" className="st-mini-year">
      <path d={g.up} />
      <path d={g.down} />
    </svg>
  );
}

/* ------------------------------------------------------------ overview */

function Overview() {
  const { model } = useStudio();
  const fresh = isNew(model);
  return (
    <div className="st-over">
      {fresh ? <Start /> : null}
      <TheYear />
      {fresh ? null : <ClientsToday />}
    </div>
  );
}
