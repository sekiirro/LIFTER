'use client';

/** Where they work. A line opens where it stands; taking somebody out of one workspace happens inside that line, and closes back into it. */
import { hrefFor } from '../../../lib/platform-owner/performance';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { count, dateText, put } from './copy';
import {
  onlyOwnerOf,
  type Person,
  type Place,
} from '../../../lib/platform-owner/people';
import { useTeam, type Space } from './store';
import { Find, Pop, WsTile } from './ui';
import { Glyph } from './Glyph';
import { Hold } from './Hold';
import { Unfold } from './Unfold';
import { moreFor } from './words';

/** A line that comes makes its own room, and one that goes closes it, so whatever stands below only ever slides. */
const COME = {
  height: { type: 'spring', duration: 0.44, bounce: 0 },
  opacity: { duration: 0.24, delay: 0.1 },
} as const;
const GO = {
  height: { type: 'spring', duration: 0.42, bounce: 0 },
  opacity: { duration: 0.24, ease: [0.45, 0, 0.6, 1] },
} as const;
export function Places({
  p,
  onLeave,
}: {
  p: Person;
  /** Their whole account instead, from the button that was here. */ onLeave: (
    pressed: Element | null,
  ) => void;
}) {
  const { t, locale, now, workspaces } = useTeam();
  const m = moreFor(locale),
    still = useReducedMotion();
  const [open, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useState<HTMLElement | null>(null);
  const rest = workspaces.filter(
    (w) => w.open && !p.places.some((x) => x.ws === w.id),
  );
  return (
    <section className="ptr-pl">
      <header>
        <h3>{t.worksIn}</h3>
        {rest.length ? (
          <button
            type="button"
            className="ptr-pl-add"
            aria-haspopup="dialog"
            onClick={(e) => setAdd(e.currentTarget)}
          >
            <Plus size={16} aria-hidden />
            {t.addTo}
          </button>
        ) : null}
      </header>
      <ul>
        <AnimatePresence initial={false}>
          {p.places.map((x) => (
            <motion.li
              key={x.ws}
              data-open={open === x.ws || undefined}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{
                opacity: 0,
                height: 0,
                transition: still ? { duration: 0 } : GO,
              }}
              transition={still ? { duration: 0 } : COME}
            >
              <Line
                p={p}
                x={x}
                open={open === x.ws}
                onToggle={() => setOpen(open === x.ws ? null : x.ws)}
                onLeave={onLeave}
              />
            </motion.li>
          ))}
          {p.places.length ? null : (
            <motion.li
              key="none"
              className="ptr-pl-none"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{
                opacity: 0,
                height: 0,
                transition: still ? { duration: 0 } : GO,
              }}
              transition={still ? { duration: 0 } : COME}
            >
              <p>
                {t.nowhere}
                {p.left.length ? (
                  <small>
                    {p.left.slice(-1).map((x) =>
                      put(m.was, {
                        ws: workspaces.find((w) => w.id === x.ws)?.name ?? '',
                        d: dateText(x.until, locale, now),
                      }),
                    )}
                  </small>
                ) : null}
              </p>
            </motion.li>
          )}
        </AnimatePresence>
      </ul>
      {add ? (
        <Pop
          from="start"
          anchor={add}
          onClose={() => setAdd(null)}
          label={t.addTo}
        >
          <Give p={p} list={rest} onDone={() => setAdd(null)} />
        </Pop>
      ) : null}
    </section>
  );
}

function Line({
  p,
  x,
  open,
  onToggle,
  onLeave,
}: {
  p: Person;
  x: Place;
  open: boolean;
  onToggle: () => void;
  onLeave: (pressed: Element | null) => void;
}) {
  const { t, locale, now, wsOf, people, revoke } = useTeam();
  const m = moreFor(locale),
    w = wsOf(x.ws),
    only = onlyOwnerOf(p, people).includes(x.ws);
  const [sure, setSure] = useState(false),
    [busy, setBusy] = useState(false),
    [kept, setKept] = useState(false);
  const ask = useRef<HTMLButtonElement>(null),
    tiles = useRef<HTMLDivElement>(null);
  const others = p.places.filter((y) => y.ws !== x.ws);
  if (!open && (sure || kept) && !busy) {
    setSure(false);
    setKept(false);
  }
  const back = () => {
    setSure(false);
    setKept(true);
    requestAnimationFrame(() => ask.current?.focus({ preventScroll: true }));
  };
  return (
    <>
      <button
        type="button"
        className="ptr-pl-row"
        aria-expanded={open}
        onClick={onToggle}
      >
        <WsTile ws={w} />
        <span className="ptr-pl-says">
          <b>
            <bdi title={w.name}>{w.name}</bdi>
          </b>
          <small>{put(t.since, { d: dateText(x.since, locale, now) })}</small>
        </span>
        {p.role === 'coach' ? (
          <strong className="ptr-tm-num">
            {x.clients ? count(locale, x.clients, 'client') : t.noClients}
          </strong>
        ) : null}
        <ChevronDown size={17} aria-hidden />
      </button>
      <Unfold open={open} watch={String(sure)}>
        {sure ? (
          <div
            key="sure"
            className="ptr-pl-in ptr-pl-sure"
            role="group"
            aria-label={put(m.outTitle, { ws: w.name })}
          >
            {/* This one leaves, those stay: the leaving tile goes down as far as the button is held. */}
            <div ref={tiles} className="ptr-pl-tiles" aria-hidden>
              <span className="ptr-pl-goes">
                <WsTile ws={w} />
              </span>
              {others.length ? (
                <span className="ptr-pl-stay">
                  {others.slice(0, 4).map((y) => (
                    <WsTile key={y.ws} ws={wsOf(y.ws)} />
                  ))}
                </span>
              ) : null}
            </div>
            <div className="ptr-pl-tell">
              <b>{put(m.outTitle, { ws: w.name })}</b>
              <p>
                {others.length === 1
                  ? put(m.outStays, { ws: wsOf(others[0]!.ws).name })
                  : others.length
                    ? put(m.outStaysN, { n: others.length })
                    : m.outNowhere}
                {x.clients
                  ? ` ${put(m.outClients, { n: count(locale, x.clients, 'client') })}`
                  : ''}
              </p>
              <button
                type="button"
                className="ptr-pl-all"
                onClick={(e) =>
                  onLeave(
                    e.currentTarget
                      .closest('.ptr-pl-sure')
                      ?.querySelector('.ptr-ho-btn') ?? null,
                  )
                }
              >
                {m.wholeAccount}
                <ChevronRight size={14} className="ptr-pp-flip" aria-hidden />
              </button>
            </div>
            <Hold
              end
              label={m.holdOut}
              twiceLabel={m.outTwice}
              busyLabel={m.outBusy}
              busy={busy}
              cancel={t.cancel}
              onCancel={back}
              onProgress={(n) =>
                tiles.current?.style.setProperty('--gone', n.toFixed(3))
              }
              onDone={() => {
                setBusy(true);
                void revoke(p.id, x.ws).then((ok) => {
                  if (!ok) setBusy(false);
                });
              }}
            />
          </div>
        ) : (
          <div key="view" className="ptr-pl-in">
            <span className="ptr-pl-go">
              <Link
                className="ptr-tm-btn"
                data-quiet
                href={`/workspaces/${x.ws}`}
              >
                {t.openWs}
                <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
              </Link>
              {p.role === 'owner' ? null : (
                <Link
                  className="ptr-tm-btn"
                  data-quiet
                  href={hrefFor(
                    p.role === 'coach'
                      ? { ws: x.ws, who: p.id }
                      : { ws: x.ws, role: 'sales' },
                  )}
                >
                  {m.report}
                  <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
                </Link>
              )}
            </span>
            {only ? (
              <p className="ptr-pl-only">
                {put(t.onlyOwner, { ws: w.name })}. {t.onlyOwnerHelp}
              </p>
            ) : (
              <button
                ref={ask}
                type="button"
                className="ptr-ho-ask"
                data-back={kept || undefined}
                onClick={() => setSure(true)}
              >
                <Glyph is="door" size={19} />
                {m.outOf}
              </button>
            )}
          </div>
        )}
      </Unfold>
    </>
  );
}

function Give({
  p,
  list,
  onDone,
}: {
  p: Person;
  list: Space[];
  onDone: () => void;
}) {
  const { t, grant } = useTeam();
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const some = list.filter((w) =>
    w.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <ul className="ptr-pp-pick">
      {list.length > 8 ? (
        <li className="ptr-pp-seek">
          <Find value={q} onChange={setQ} hint={t.findWs} />
        </li>
      ) : null}
      {some.map((w) => (
        <li key={w.id}>
          <button
            type="button"
            data-busy={busy === w.id || undefined}
            onClick={() => {
              if (busy) return;
              setBusy(w.id);
              void grant(p.id, w.id).then((ok) => {
                setBusy(null);
                if (ok) onDone();
              });
            }}
          >
            <WsTile ws={w} />
            <bdi>{w.name}</bdi>
            <Plus size={17} aria-label={t.give} />
          </button>
        </li>
      ))}
    </ul>
  );
}
