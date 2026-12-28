'use client';

/**
 * Seats: how many people can join. Clients stand along one line drawn to scale, and the limit is a handle on that line,
 * so a new limit shows who fits before it is saved. Coaches and sales are few enough to sit in their own seats.
 */
import {
  GripVertical,
  Infinity as Endless,
  Link2,
  Link2Off,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { previewClientOverageAction } from '../../../app/actions/platform-owner-workspace';
import { saveLimitsAction } from '../../../app/(app)/po-workspace-studio';
import { day, num } from './copy';
import { People, useSay, useLight } from './Glance';
import { more } from './more';
import { OUT } from './move';
import { Avatar, css, Seg } from './parts';
import {
  comingOf,
  type Limits,
  type SeatKind,
  type Status,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useDraft, useStudio } from './store';
import { Note, Roll, SaveDock, Stepper, Toggle, TOP } from './ui';

const KINDS: SeatKind[] = ['clients', 'trainers', 'sales'];
/** The end of the line: the first round number with room to grow. */
const roundUp = (n: number) => {
  const step = n > 2000 ? 500 : n > 800 ? 200 : n > 160 ? 50 : 20;
  return Math.max(20, Math.ceil(n / step) * step);
};

export function Seats() {
  const { model, w, commit, latest, locale } = useStudio();
  const saved: Limits = {
    clients: model.seats.clients.limit,
    trainers: model.seats.trainers.limit,
    sales: model.seats.sales.limit,
  };
  const [draft, setDraft] = useDraft<Limits>('seats', saved);
  const [theirs, setTheirs] = useState(false);
  const changed = KINDS.filter((k) => draft[k] !== saved[k]);
  const set = (k: SeatKind) => (v: number | null) => {
    const next = { ...draft, [k]: v };
    setDraft(KINDS.every((x) => next[x] === saved[x]) ? null : next);
  };
  const say = (n: number | null) => (n === null ? w.seats.none : num(n));

  const { used } = model.seats.clients;
  const over =
    draft.clients === null || draft.clients === saved.clients
      ? 0
      : Math.max(0, used - draft.clients);
  /* The server names the accounts: who expired first, and who may be deleted at all, are its rules. */
  const found = useOverage(model.id, over ? draft.clients : null, model.now);
  const going = over && found.list ? found.list : [];
  const [again, setAgain] = useState(false);

  const save = async () => {
    const got = await commit(() =>
      saveLimitsAction(
        model.id,
        draft,
        saved,
        over ? going.map((c) => c.id) : null,
      ),
    );
    setAgain(got === 'changed');
    if (got === 'ok') {
      setTheirs(false);
      setDraft(null);
    }
    if (got === 'changed') {
      const { seats } = latest();
      const now = {
        clients: seats.clients.limit,
        trainers: seats.trainers.limit,
        sales: seats.sales.limit,
      };
      /* A limit nobody touched here follows what was saved elsewhere. */
      const next = { ...now };
      for (const k of changed) next[k] = draft[k];
      setDraft(KINDS.every((k) => next[k] === now[k]) ? null : next);
      setTheirs(now.clients !== saved.clients);
    }
    return got;
  };
  /* Somebody else moved the limit first: the dock asks which one stays. */
  const clash = theirs && saved.clients !== draft.clients;

  return (
    <div className="st-seats">
      <ClientSeats
        saved={saved.clients}
        limit={draft.clients}
        gone={found.list ? going.length : Math.min(over, model.counts.expired)}
        onChange={set('clients')}
      />
      <div className="st-seats-two">
        {(['trainers', 'sales'] as const).map((k) => (
          <StaffSeats
            key={k}
            kind={k}
            saved={saved[k]}
            limit={draft[k]}
            onChange={set(k)}
          />
        ))}
      </div>
      <SaveDock
        n={changed.length}
        blocked={over > 0 && !found.list}
        what={
          <span className="st-dock-list">
            {changed.map((k) => (
              <span key={k}>
                {w.seats.title[k]}{' '}
                <b>{w.seats.change(say(saved[k]), say(draft[k]))}</b>
              </span>
            ))}
          </span>
        }
        main={
          going.length
            ? w.seats.review(going.length)
            : clash
              ? w.seats.useMine(say(draft.clients))
              : undefined
        }
        undo={clash ? w.seats.useTheirs(say(saved.clients)) : undefined}
        onUndo={() => {
          if (clash) set('clients')(saved.clients);
          else setDraft(null);
          setTheirs(false);
          setAgain(false);
        }}
        review={
          going.length
            ? {
                title: w.seats.reviewTitle(going.length),
                body: w.seats.reviewBody(draft.clients ?? 0, going.length),
                keep: w.seats.keep,
                confirm: w.seats.confirm(going.length),
                list: (
                  <ul
                    tabIndex={0}
                    aria-label={w.seats.reviewTitle(going.length)}
                  >
                    {going.map((c) => (
                      <li key={c.id}>
                        <Avatar name={c.name ?? '–'} size={32} />
                        <bdi>{c.name ?? '–'}</bdi>
                        <span>
                          {c.ended ? w.seats.ended(day(c.ended, locale)) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ),
              }
            : undefined
        }
        onSave={save}
      >
        {clash ? (
          <p role="alert">{w.seats.elsewhere(say(saved.clients))}</p>
        ) : again ? (
          <p role="alert">{w.seats.renewed}</p>
        ) : over && !found.list ? (
          <p role="status">
            {found.failed ? w.seats.notFound : w.seats.finding}{' '}
            {found.failed ? (
              <button type="button" onClick={found.retry}>
                {w.save.again}
              </button>
            ) : null}
          </p>
        ) : null}
      </SaveDock>
    </div>
  );
}

type Going = { id: string; name: string | null; ended: string | null };
/** The expired accounts that would leave to reach `limit`. null while it is not known. */
function useOverage(id: string, limit: number | null, reading: number) {
  const [got, setGot] = useState<{ key: string; list: Going[] | null }>();
  const [tries, setTries] = useState(0);
  /* A new reading of the page asks again: other people may be the first to have expired by now. */
  const key = `${limit}|${reading}|${tries}`;
  useEffect(() => {
    if (limit === null) return;
    let on = true;
    /* The handle passes many limits on its way; only where it rests is asked about. */
    const timer = window.setTimeout(async () => {
      const r = await previewClientOverageAction({
        workspaceId: id,
        maxClients: limit,
      }).catch(() => null);
      if (!on) return;
      if (!r?.ok) {
        setGot({ key, list: null });
        return;
      }
      const by = new Map(r.preview.clients.map((c) => [c.id, c]));
      setGot({
        key,
        list: r.preview.selectedIds.map((x) => ({
          id: x,
          name: by.get(x)?.name ?? null,
          ended: by.get(x)?.expiredOn ?? null,
        })),
      });
    }, 260);
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [id, limit, key]);
  const mine = limit !== null && got?.key === key ? got : undefined;
  return {
    list: mine?.list ?? null,
    failed: mine?.list === null,
    retry: useCallback(() => setTries((n) => n + 1), []),
  };
}

/* ------------------------------------------------------------- clients */

const PARTS: Status[] = ['active', 'ending', 'frozen', 'expired'];

function ClientSeats({
  saved,
  limit,
  gone,
  onChange,
}: {
  saved: number | null;
  limit: number | null;
  /** Expired accounts that would leave to reach this limit. */
  gone: number;
  onChange: (v: number | null) => void;
}) {
  const { model, t, w, locale } = useStudio();
  const m = more(locale).seats;
  const { used } = model.seats.clients;
  const way = comingOf(model.counts);
  const free = limit === null ? null : limit - used;
  const was = saved === null ? null : saved - used;
  const moved = limit !== saved;
  const over = free !== null && free < 0 ? -free : 0;
  const says =
    free === null
      ? w.seats.say.openEnd
      : over
        ? w.seats.say.over(over, moved ? gone : 0)
        : !used
          ? w.seats.say.nobody(limit!)
          : !free
            ? w.seats.say.full(way)
            : free >= way
              ? w.seats.say.roomAll(free, way)
              : w.seats.say.roomSome(free, way);
  const step = (limit ?? used) > 800 ? 50 : 10;
  /* A full workspace makes no new registration links. Said here, where the limit that decides it is. */
  const full = saved !== null && used >= saved;
  const fills = limit !== null && used >= limit;
  const links = full
    ? fills
      ? { on: false, text: m.linksOff }
      : { on: true, text: m.linksBack }
    : fills && moved
      ? { on: false, text: m.linksWill }
      : null;
  /* Its words stay while it closes. */
  const [kept, setKept] = useState(links);
  if (links && links.text !== kept?.text) setKept(links);
  return (
    <section className="st-capacity" data-over={over > 0 || undefined}>
      <header>
        <h2>{w.seats.title.clients}</h2>
        <Note label={w.seats.how}>
          <h3>{w.seats.how}</h3>
          <p>{w.seats.howBody}</p>
        </Note>
        <Seg
          label={w.seats.mode}
          value={limit === null ? 'open' : 'limited'}
          options={[
            { id: 'limited', text: w.seats.limited },
            { id: 'open', text: w.seats.open },
          ]}
          onChange={(v) =>
            onChange(
              v === 'open' ? null : (saved ?? Math.max(roundUp(used), 1)),
            )
          }
        />
      </header>
      <div className="st-capacity-set">
        <div className="st-capacity-n">
          {limit === null ? (
            <p className="st-endless">
              <Endless size={44} strokeWidth={2.25} aria-hidden />
              <span>{w.seats.open}</span>
            </p>
          ) : (
            <Stepper
              big
              value={limit}
              step={step}
              label={`${w.seats.limit}: ${w.seats.title.clients}`}
              less={t.seat.less}
              more={t.seat.more}
              onChange={onChange}
            />
          )}
          <p className="st-capacity-say" role="status">
            {says}
          </p>
        </div>
        <dl>
          <div data-k="used">
            <dt>{w.seats.used}</dt>
            <dd className="st-fig">
              <Roll>{num(used)}</Roll>
            </dd>
            <dd>
              {model.counts.expired ? m.held(model.counts.expired) : null}
            </dd>
          </div>
          {way ? (
            <div data-k="way">
              <dt>{w.seats.coming}</dt>
              <dd className="st-fig">{num(way)}</dd>
            </div>
          ) : null}
          <div data-over={over > 0 || undefined}>
            <dt>{over ? w.seats.over : w.seats.free}</dt>
            <dd className="st-fig">
              {free === null ? (
                <Endless size={30} aria-label={w.seats.open} />
              ) : (
                <Roll>{num(Math.abs(free))}</Roll>
              )}
            </dd>
            <dd>
              {moved
                ? w.seats.now(
                    was === null ? w.seats.none : num(Math.max(0, was)),
                  )
                : null}
            </dd>
          </div>
        </dl>
      </div>
      <Line
        used={used}
        way={way}
        limit={limit}
        saved={saved}
        onChange={onChange}
      />
      {/* It opens its own room, so the cards below glide instead of jumping. */}
      <div className="st-links-fold" data-open={links ? '' : undefined}>
        <div>
          {kept ? (
            <p
              key={kept.text}
              className="st-links"
              role="status"
              data-on={kept.on || undefined}
            >
              {kept.on ? (
                <Link2 size={18} aria-hidden />
              ) : (
                <Link2Off size={18} aria-hidden />
              )}
              <span>{kept.text}</span>
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function Line({
  used,
  way,
  limit,
  saved,
  onChange,
}: {
  used: number;
  way: number;
  limit: number | null;
  saved: number | null;
  onChange: (v: number) => void;
}) {
  const { model, w } = useStudio();
  const say = useSay();
  const of = useMemo(() => say.seats(used), [say, used]);
  const box = useRef<HTMLDivElement>(null);
  const light = useLight('seats');
  const knob = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState(false);
  /* A finger that lands here may be scrolling. It sets the limit once it has gone sideways, or when it lifts. */
  const touch = useRef<{ x: number; y: number; was: number } | null>(null);
  const still = useReducedMotion();
  /* The edge it is resting on, so arriving at one is felt once. */
  const rest = useRef<number | null>(null);
  const [end, setEnd] = useState(() =>
    roundUp(Math.max(saved ?? 0, used + way) * 1.5),
  );
  /* Typed past the end: the line grows once and stays that long. */
  if (limit !== null && limit > end * 0.97) setEnd(roundUp(limit * 1.3));
  const at = (n: number) => `${Math.min(100, (n / end) * 100)}%`;
  const span = (from: number, to: number): CSSProperties => ({
    insetInlineStart: at(from),
    inlineSize: `calc(${at(to)} - ${at(from)})`,
  });
  const grain = end > 1000 ? 25 : end > 300 ? 10 : end > 100 ? 5 : 1;
  const read = (x: number) => {
    const el = box.current!;
    const r = el.getBoundingClientRect();
    const rtl = getComputedStyle(el).direction === 'rtl';
    const part = (rtl ? r.right - x : x - r.left) / r.width;
    const raw = part * end;
    /* The edges that mean something hold on for a moment: today's limit, and exactly as many as are in. */
    for (const stop of [used, saved])
      if (stop && Math.abs(raw - stop) < end * 0.012) {
        if (rest.current !== stop) {
          rest.current = stop;
          if (!still)
            knob.current?.animate(
              { scale: ['1.08 1.05', '1.3 0.92', '1.08 1.05'] },
              { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
            );
          navigator.vibrate?.(6);
        }
        return stop;
      }
    rest.current = null;
    return Math.max(1, Math.min(end, Math.round(raw / grain) * grain));
  };
  const parts = useMemo(
    () =>
      PARTS.map((status) => ({ status, n: model.counts[status] })).filter(
        (p) => p.n,
      ),
    [model.counts],
  );
  const moved = limit !== null && saved !== null && limit !== saved;
  const up = moved && limit > saved;
  const wide = moved && Math.abs(limit - saved) / end > 0.05;
  const cut = limit !== null && limit < used;
  return (
    <div
      className="st-line"
      ref={(el) => {
        box.current = el;
        return light(el);
      }}
      data-drag={drag || undefined}
      data-open={limit === null || undefined}
      onPointerDown={(e) => {
        /* The people answer for themselves; only the handle and the open part of the line set the limit. */
        if (
          e.button ||
          limit === null ||
          (e.target as Element).closest('.st-crowd')
        )
          return;
        e.currentTarget.setPointerCapture(e.pointerId);
        if (e.pointerType === 'mouse') {
          setDrag(true);
          onChange(read(e.clientX));
        } else touch.current = { x: e.clientX, y: e.clientY, was: limit };
      }}
      onPointerMove={(e) => {
        const t = touch.current;
        if (t && !drag) {
          /* Up or down first: the page is being scrolled. */
          if (Math.abs(e.clientY - t.y) > 8) touch.current = null;
          if (Math.abs(e.clientY - t.y) > 8 || Math.abs(e.clientX - t.x) < 6)
            return;
        }
        if (t && !drag) setDrag(true);
        if (t || drag) onChange(read(e.clientX));
      }}
      onPointerUp={(e) => {
        if (touch.current && !drag) onChange(read(e.clientX));
        touch.current = null;
        setDrag(false);
      }}
      onPointerCancel={() => {
        if (touch.current && drag) onChange(touch.current.was);
        touch.current = null;
        setDrag(false);
      }}
    >
      <span className="st-line-room" style={span(0, limit ?? end)} />
      {moved ? (
        <span
          className="st-line-new"
          data-less={!up || undefined}
          style={span(Math.min(limit, saved), Math.max(limit, saved))}
        >
          {wide ? (
            <b dir="ltr">
              {up ? '+' : '−'}
              {num(Math.abs(limit - saved))}
            </b>
          ) : null}
        </span>
      ) : null}
      {way ? (
        <span className="st-line-way" style={span(used, used + way)} />
      ) : null}
      {parts.length ? (
        <span className="st-line-in" style={span(0, used)}>
          <People
            id="seats"
            parts={parts}
            label={w.seats.title.clients}
            say={of}
            share
          />
        </span>
      ) : null}
      {cut ? <span className="st-line-over" style={span(limit, used)} /> : null}
      {/* Saved, the old mark goes to the handle and becomes it. */}
      {saved !== null && limit !== null ? (
        <span
          className="st-line-was"
          data-off={moved ? undefined : ''}
          style={{ insetInlineStart: at(saved) }}
        >
          <small data-show={wide || undefined}>{w.seats.now(num(saved))}</small>
        </span>
      ) : null}
      {limit !== null ? (
        <span
          className="st-line-grip"
          role="slider"
          tabIndex={0}
          aria-label={w.seats.drag}
          aria-valuemin={1}
          aria-valuemax={end}
          aria-valuenow={limit}
          style={{ insetInlineStart: at(limit) }}
          onKeyDown={(e) => {
            const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
            const by =
              e.key === 'ArrowUp' ||
              e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
                ? 1
                : e.key === 'ArrowDown' ||
                    e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
                  ? -1
                  : e.key === 'PageUp'
                    ? 10
                    : e.key === 'PageDown'
                      ? -10
                      : 0;
            if (!by) return;
            e.preventDefault();
            onChange(Math.max(1, Math.min(TOP, limit + by)));
          }}
        >
          <i ref={knob}>
            <GripVertical size={14} aria-hidden />
          </i>
        </span>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------- staff */

function StaffSeats({
  kind,
  saved,
  limit,
  onChange,
}: {
  kind: 'trainers' | 'sales';
  saved: number | null;
  limit: number | null;
  onChange: (v: number | null) => void;
}) {
  const { model, t, w, go } = useStudio();
  const people = model.members.filter(
    (m) => m.role === (kind === 'trainers' ? 'trainer' : 'sales'),
  );
  const used = people.length;
  const free = limit === null ? 0 : limit - used;
  const MOST = 16;
  const shown = people.slice(0, used > MOST ? MOST - 1 : MOST);
  const empty = Math.max(0, Math.min(free, MOST - shown.length));
  const hidden = used - shown.length;
  const extra = Math.max(0, free - empty);
  return (
    <section
      className="st-staff"
      style={css({ '--n': used })}
      data-moved={limit !== saved || undefined}
    >
      <header>
        <h2>{w.seats.title[kind]}</h2>
        <Note label={`${w.seats.how}: ${w.seats.title[kind]}`}>
          <h3>{w.seats.how}</h3>
          <p>{w.seats.howStaff}</p>
        </Note>
        {limit === null ? (
          <Endless size={22} aria-hidden className="st-staff-open" />
        ) : (
          <Stepper
            value={limit}
            label={`${w.seats.limit}: ${w.seats.title[kind]}`}
            less={t.seat.less}
            more={t.seat.more}
            onChange={onChange}
          />
        )}
      </header>
      {/* Initials are only a hint. The whole row leads to the people themselves. */}
      <button
        type="button"
        className="st-staff-people"
        aria-label={`${w.seats.title[kind]}: ${people.map((m) => m.name).join(', ')}. ${t.sections.team}`}
        onClick={() => go('team')}
      >
        {shown.map((m, i) => (
          <span
            key={m.id}
            data-tip={m.name}
            data-over={(limit !== null && i >= limit) || undefined}
          >
            <Avatar name={m.name} size={40} />
          </span>
        ))}
        {hidden ? <span className="st-staff-more">+{num(hidden)}</span> : null}
        <AnimatePresence initial={false}>
          {Array.from({ length: empty }, (_, i) => (
            <motion.span
              key={`free-${used + i}`}
              className="st-staff-free"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
              transition={{ duration: 0.2, ease: OUT }}
            />
          ))}
        </AnimatePresence>
        {extra ? <span className="st-staff-more">+{num(extra)}</span> : null}
      </button>
      <footer>
        <p
          role="status"
          data-tight={(limit !== null && free <= 0) || undefined}
        >
          {limit === null
            ? w.seats.say.staffOpen
            : free < 0
              ? w.seats.say.staffOver(-free)
              : free
                ? w.seats.say.staffFree(free)
                : w.seats.say.staffFull}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={limit === null}
          className="st-switch"
          onClick={() =>
            onChange(limit === null ? (saved ?? Math.max(1, used)) : null)
          }
        >
          <span>{w.seats.open}</span>
          <Toggle on={limit === null} />
        </button>
      </footer>
    </section>
  );
}
