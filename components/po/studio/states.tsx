'use client';

/** The page when it is not simply there: loading, not reachable, old figures, closed to its people, or brand new. */
import {
  Check,
  Clock3,
  ClipboardCheck,
  Layers,
  Link2,
  Paintbrush,
  PauseCircle,
  RotateCw,
  Unplug,
  UserPlus,
  UserRoundCheck,
  UserRoundCog,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { WsTile } from '../deck/shared';
import { clock, day } from './copy';
import { more } from './more';
import { travel } from './move';
import { Chev, css } from './parts';
import { useHere, useStudio, useStudioFrame } from './store';
import { CheckDraw, Rolls } from './ui';

export function Skeleton() {
  const { t, ws } = useHere();
  return (
    <div className="st-skel" role="status">
      <span className="sr-only">{t.loading}</span>
      {/* The shell already knows whose page this is. Only what is still travelling is drawn as a shape. */}
      <header className="st-id">
        <WsTile w={ws} size={48} />
        <div className="st-id-text">
          <h1>
            <bdi>{ws.label}</bdi>
          </h1>
        </div>
      </header>
      <i aria-hidden className="st-skel-nav" />
      <div aria-hidden className="st-skel-year">
        <div>
          <i />
          <i />
          <i />
        </div>
        <svg viewBox="0 0 1000 300" preserveAspectRatio="none">
          <path d={GHOST_UP} />
          <path d={GHOST_DOWN} />
        </svg>
      </div>
      <i aria-hidden className="st-skel-people" />
    </div>
  );
}
/* A year nobody has numbers for: two calm shapes around the line. */
const GHOST_UP =
  'M0 140L0 96C80 92 130 72 210 78C290 84 340 52 430 58C520 64 560 40 640 34C720 28 770 62 840 50C910 40 950 22 1000 18L1000 140Z';
const GHOST_DOWN =
  'M0 176L0 212C90 214 150 228 230 226C320 224 380 244 470 240C560 236 610 262 690 258C780 254 850 284 1000 278L1000 176Z';

const online = {
  watch: (run: () => void) => {
    window.addEventListener('online', run);
    window.addEventListener('offline', run);
    return () => {
      window.removeEventListener('online', run);
      window.removeEventListener('offline', run);
    };
  },
  now: () => navigator.onLine,
};

/**
 * Nothing of the studio arrived. The page stays this workspace's page: its name, a year whose line has come apart, what
 * happened, and the ways on. Trying again draws the line back together.
 */
export function Failed() {
  const { w, ws, locale, retry, busy, tries, lastTry, to } = useStudioFrame();
  const up = useSyncExternalStore(online.watch, online.now, () => true);
  /* Back online: no need to press anything. */
  const [was, setWas] = useState(up);
  useEffect(() => {
    if (up === was) return;
    const id = window.setTimeout(() => {
      setWas(up);
      if (up) void retry();
    }, 0);
    return () => window.clearTimeout(id);
  }, [up, was, retry]);
  const again = tries > 0;
  const title = !up ? w.down.offline : again ? w.down.again : w.down.title;
  const body = !up
    ? w.down.offlineBody
    : again && lastTry
      ? w.down.againBody(clock(lastTry, locale))
      : w.down.body;
  const others = [
    { href: to('/registration-approvals'), icon: ClipboardCheck, id: 'ok' },
    { href: to('/clients'), icon: Users, id: 'clients' },
    { href: to('/payments'), icon: Wallet, id: 'pay' },
  ];
  const names =
    locale === 'ar'
      ? ['الموافقات', 'العملاء', 'المدفوعات']
      : ['Approvals', 'Clients', 'Payments'];
  return (
    <>
      <header className="st-id">
        <WsTile w={ws} size={48} />
        <div className="st-id-text">
          <h1 data-long={ws.label.length > 28 || undefined}>
            <bdi>{ws.label}</bdi>
          </h1>
        </div>
      </header>
      <section className="st-down" aria-busy={busy}>
        <Broken joining={busy} />
        <div className="st-down-say">
          <div role="alert">
            <h2>{title}</h2>
            <p>{body}</p>
          </div>
          <div className="st-down-act">
            <button
              type="button"
              className="st-btn"
              data-main
              disabled={busy || !up}
              onClick={() => void retry()}
            >
              {up ? (
                <RotateCw size={16} aria-hidden data-spin={busy || undefined} />
              ) : (
                <WifiOff size={16} aria-hidden />
              )}
              {busy ? w.down.trying : w.save.again}
            </button>
            <Link className="st-btn" href="/workspaces">
              <Layers size={16} aria-hidden />
              {w.down.all}
            </Link>
          </div>
        </div>
      </section>
      <nav className="st-down-else" aria-label={w.down.others}>
        <h2>{w.down.others}</h2>
        {others.map((o, i) => (
          <Link key={o.id} href={o.href}>
            <o.icon size={18} aria-hidden />
            <span>{names[i]}</span>
            <Chev />
          </Link>
        ))}
      </nav>
    </>
  );
}

/** The year, parted. Each half keeps its shape; the pin on the line between them says why. */
function Broken({ joining }: { joining: boolean }) {
  const id = useId();
  const part = joining ? 0 : 1;
  const spring = {
    type: 'spring',
    visualDuration: 0.5,
    bounce: 0.18,
  } as const;
  const half = (side: 'a' | 'b') => (
    <motion.g
      initial={false}
      animate={{
        x: (side === 'a' ? -9 : 9) * part,
        y: (side === 'a' ? 5 : -5) * part,
      }}
      transition={spring}
    >
      <g clipPath={`url(#${id}${side})`}>
        <path className="st-gone-up" d={GHOST_UP} />
        <path className="st-gone-down" d={GHOST_DOWN} />
      </g>
    </motion.g>
  );
  return (
    <div className="st-broken" aria-hidden>
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none">
        <defs>
          <clipPath id={`${id}a`}>
            <path d="M-20 -20H516L484 320H-20Z" />
          </clipPath>
          <clipPath id={`${id}b`}>
            <path d="M516 -20H1020V320H484Z" />
          </clipPath>
        </defs>
        {half('a')}
        {half('b')}
      </svg>
      <span className="st-broken-line" data-run={joining || undefined} />
      <span className="st-broken-pin">
        {joining ? <RotateCw size={20} data-spin /> : <Unplug size={20} />}
      </span>
    </div>
  );
}

/** Old figures, said beside the name so the page never moves when they arrive. */
export function StalePill() {
  const { model, stale, fresh, busy, retry, locale, t, w } = useStudio();
  if (!stale && !fresh) return null;
  return (
    <div
      className="st-ask st-stale"
      role="status"
      data-fresh={fresh || undefined}
    >
      {fresh ? <CheckDraw /> : <Clock3 size={18} aria-hidden />}
      {fresh ? (
        <span>
          <b>{w.stale.fresh}</b>
        </span>
      ) : (
        <>
          <span>
            <b>{w.stale.from(clock(model.now, locale))}</b>
            <span>{w.stale.why}</span>
          </span>
          <button
            type="button"
            className="st-ask-verb"
            disabled={busy}
            onClick={() => void retry()}
          >
            <RotateCw size={14} aria-hidden data-spin={busy || undefined} />
            {t.refresh}
          </button>
        </>
      )}
    </div>
  );
}

/** Closed to its people. Heavier than anything else on the page, and the way back is one press: nothing is lost by it. */
export function SuspendedNote() {
  const { model, w, act, locale } = useStudio();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const run = async () => {
    setState('busy');
    setState((await act('resume')) === 'ok' ? 'idle' : 'failed');
  };
  const m = more(locale).manage;
  return (
    <AnimatePresence initial={false}>
      {model.status === 'suspended' ? (
        <motion.div
          className="st-note-room"
          exit={{ height: 0, opacity: 0, marginBlockEnd: -16 }}
          transition={{ ...travel, opacity: { duration: 0.12 } }}
        >
          <div className="st-note" role="status">
            <PauseCircle size={20} aria-hidden />
            <p>
              <b>{w.resume.noteTitle}</b>{' '}
              <span>{state === 'failed' ? m.failed : w.resume.note}</span>
            </p>
            <button
              type="button"
              className="st-btn"
              disabled={state === 'busy'}
              onClick={() => void run()}
            >
              {state === 'busy' ? (
                <RotateCw size={16} data-spin aria-hidden />
              ) : null}
              {state === 'failed' ? w.save.again : w.resume.go}
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * A workspace nobody has joined. Every stop is something the server really knows: an owner, a coach, a published look, a
 * registration link that was created, and the first sign-up that came through one. Whether a link was copied or sent
 * is not known, so it is never claimed.
 */
export function Start() {
  const { model, w, to, go, locale } = useStudio();
  const m = more(locale).start;
  const has = (role: string) => model.members.some((x) => x.role === role);
  const { linkCreatedAt: created, registeredAt: registered } = model.setup;
  const steps = [
    {
      id: 'owner',
      icon: UserRoundCog,
      done: has('workspace_owner'),
      act: () => go('team'),
      verb: w.start.go.owner,
    },
    {
      id: 'coach',
      icon: UserPlus,
      done: has('trainer'),
      act: () => go('team'),
      verb: w.start.go.coach,
    },
    {
      id: 'look',
      icon: Paintbrush,
      done: model.setup.lookPublishedAt !== null,
      act: () => go('appearance'),
      verb: w.start.go.look,
    },
    {
      id: 'link',
      icon: Link2,
      done: created !== null,
      href: to('/registration-links'),
      verb: w.start.go.link,
    },
    { id: 'first', icon: UserRoundCheck, done: registered !== null },
  ] as const;
  const at = steps.findIndex((s) => !s.done);
  const left = steps.filter((s) => !s.done).length;
  return (
    <section className="st-start">
      <header>
        <h2>{w.start.title}</h2>
        <p>
          <Rolls>{w.start.left(left)}</Rolls>
        </p>
      </header>
      <ol
        style={css({
          '--at': at < 0 ? steps.length - 1 : at,
          '--of': steps.length,
        })}
      >
        {steps.map((s, i) => {
          const next = i === at && 'verb' in s;
          const [name, why] = m[s.id];
          const cls = next ? 'st-btn' : 'st-start-go';
          return (
            <li
              key={s.id}
              data-done={s.done || undefined}
              data-next={next || undefined}
            >
              <i aria-hidden>
                {s.done ? (
                  <Check size={18} strokeWidth={2.75} />
                ) : (
                  <s.icon size={18} />
                )}
              </i>
              <div>
                <b>{name}</b>
                <p>
                  {s.id === 'link' && created
                    ? m.made(day(created, locale))
                    : why}
                </p>
              </div>
              {s.done ? (
                <small>{w.start.done}</small>
              ) : s.id === 'first' ? (
                created ? (
                  <small data-wait="">{m.waiting}</small>
                ) : null
              ) : 'href' in s ? (
                <Link
                  className={cls}
                  data-main={next || undefined}
                  href={s.href}
                >
                  {s.verb}
                </Link>
              ) : (
                <button
                  type="button"
                  className={cls}
                  data-main={next || undefined}
                  onClick={s.act}
                >
                  {s.verb}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
