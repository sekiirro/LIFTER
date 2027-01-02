'use client';

/** One coach's month. The lane that was pressed, closer: the same face, the same marks, and under them whatever the numbers are made of. */
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  X,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  average,
  counted,
  dayAt,
  ENOUGH,
  HOUR,
  LOST,
  phaseOf,
  repliesOf,
  scaleOf,
  shift,
  STATES,
  strikesOf,
  TABS,
  WHYS,
  type Mark,
  type Strike,
  type Tab,
  type Why,
} from '../../../../lib/platform-owner/performance';
import { count, firstName, put } from '../copy';
import { figureFor } from '../figure';
import { hueOf, Peep } from '../Peep';
import { PointsCard } from '../Points';
import { useTeam } from '../store';
import { Pop, Segments } from '../ui';
import { monthName, pts } from '../words';
import { Checks, Choose, Options } from './Checks';
import { Axis, Columns } from './Columns';
import { useKeys } from './keys';
import {
  marksOf,
  Rate,
  ratesOf,
  useFigure,
  useLaneOf,
  useLanes,
  type Lane,
} from './Performance';
import { dawn, light, standOf, travel, type Flight } from './flight';
import { Results } from './Results';
import { draftKey, useDraft } from './drafts';
import { useBook, useWork } from './store';
import { useOther, Versus } from './Versus';
import {
  checks,
  dayText,
  joinNames,
  lates,
  monthShort,
  own,
  partName,
  planWhy,
  say,
  span,
  stateName,
  tabName,
  timeText,
} from './words';

const KEY: Record<Tab, string> = {
  checkins: 'C',
  results: 'R',
  plans: 'F',
  points: 'O',
};

export function Coach({ flightRef }: { flightRef: React.RefObject<Flight> }) {
  const { locale, rtl, wsOf, points } = useTeam(),
    { spot, go, back, leave, refresh } = useWork(),
    b = useBook(),
    w = say(locale),
    all = useLanes(),
    laneOf = useLaneOf(),
    figure = useFigure(),
    M = monthName(b.month, locale);
  const hero = useRef<HTMLElement>(null),
    title = useRef<HTMLHeadingElement>(null),
    [pick, setPick] = useState<HTMLElement | null>(null),
    [turn, setTurn] = useState<HTMLElement | null>(null),
    comparer = useRef<HTMLButtonElement>(null);
  /* Somebody with nothing in this month is still somebody: another month was asked for while they were open. */
  const known = all.find((l) => l.id === spot.who),
    alone = !known && spot.who ? laneOf(b, spot.who, []) : null,
    lanes = known ? all : alone?.p ? [...all, alone] : all,
    i = lanes.findIndex((l) => l.id === spot.who),
    x = lanes[i],
    others = lanes.filter((l) => l.p);
  const other = useOther(lanes);
  const step = (by: number) => {
    const next = lanes[(i + by + lanes.length) % lanes.length];
    if (!next || lanes.length < 2) return false as const;
    go({
      who: next.id,
      day: null,
      step: null,
      ...(spot.vs === next.id ? { vs: null } : {}),
      ...(next.p ? {} : { tab: 'checkins' as const }),
    });
  };
  const tab = (id: Tab) => () => (x?.p ? go({ tab: id }) : false);
  useKeys(
    {
      ArrowRight: () => step(rtl ? -1 : 1),
      ArrowLeft: () => step(rtl ? 1 : -1),
      KeyC: tab('checkins'),
      KeyR: tab('results'),
      KeyF: tab('plans'),
      KeyO: tab('points'),
      KeyV: () =>
        !x?.p ? false : spot.vs ? go({ vs: null }) : setPick(comparer.current),
    },
    !spot.sheet,
  );
  /* The light lies where the face and the line are, so it is measured, and again whenever the card changes its size. */
  useLayoutEffect(() => {
    const el = hero.current;
    if (!el) return;
    light(el);
    let first = true;
    const size = new ResizeObserver(() => {
      if (first) first = false;
      else light(el);
    });
    size.observe(el);
    return () => size.disconnect();
  }, [spot.who, spot.vs, spot.lens]);
  /* The face and the marks come from the lane that was pressed. Everything can be read and pressed while they do. */
  useLayoutEffect(() => {
    const el = hero.current;
    if (!el || !spot.who) return;
    const was = flightRef.current.lanes?.[spot.who];
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
    if (was) {
      travel(
        el,
        was,
        [
          ...el.querySelectorAll(
            '.wk-id > div, .wk-three, .wk-three-sub, .wk-axis, .wk-half, .wk-today, .wk-middle, .wk-chips, .wk-versus',
          ),
          ...el.parentElement!.querySelectorAll('.wk-others, .wk-body'),
        ],
        350,
      );
      dawn(el);
    }
    flightRef.current = {};
    const id = spot.who;
    return () => {
      flightRef.current = {
        hero: { id: el.dataset.who ?? id, at: standOf(el) },
      };
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* Points given or taken on the card count here as well. */
  const card = x?.p ? points.of(x.p.id) : null,
    seen = useRef(card);
  useEffect(() => {
    const was = seen.current;
    seen.current = card;
    if (
      was &&
      card &&
      was !== card &&
      was !== 'failed' &&
      spot.tab === 'points'
    )
      refresh();
  }, [card, refresh, spot.tab]);
  if (!x)
    return (
      <div className="ptr-tm-state">
        <h2>{w.none}</h2>
        <button type="button" className="ptr-tm-btn" onClick={back}>
          {w.back}
        </button>
      </div>
    );
  const name = x.p?.name ?? w.nobody,
    ar = locale === 'ar' ? 1 : 0,
    /* A filter that would leave nothing is no filter: the next person may simply have none. */
    only = spot.only && x.n[spot.only] ? spot.only : null,
    running = phaseOf(b) === 'running',
    today = running ? dayAt(b.now) : null,
    { lens } = spot,
    showing: Tab = x.p ? spot.tab : 'checkins',
    marks = marksOf(b, x, lens),
    down: Mark[] | null =
      other?.lane && other.book ? marksOf(other.book, other.lane, lens) : null,
    wide = down ? Math.max(marks.length, down.length) : marks.length,
    pad = (l: Mark[]) => [
      ...l,
      ...Array.from({ length: wide - l.length }, () => ({
        in: 0,
        late: 0,
        open: 0,
        on: 0,
        n: 0,
      })),
    ],
    scale = scaleOf(down ? [...marks, ...down] : marks),
    chosen =
      lens === 'months'
        ? b.months.indexOf(b.month)
        : showing !== 'checkins'
          ? null
          : lens === 'days'
            ? spot.day === null
              ? null
              : spot.day - 1
            : spot.step,
    replies = repliesOf(x.list),
    mean = average(replies);
  /** The five months before this one, as far as the workspace goes back. The latest first. */
  const earlier = [1, 2, 3, 4, 5]
    .map((k) => shift(b.month, -k))
    .filter((m) => m >= (b.spaces[b.ws]?.first ?? b.month));
  const subs = {
    days: x.n.on ? put(w.tOn, { n: x.n.on }) : running ? w.tSoFar : M,
    months:
      x.n.fair >= ENOUGH
        ? put(x.n.due > x.n.fair ? w.tBack : w.few, {
            k: x.n.in,
            n: x.n.fair,
            b: x.n.due - x.n.fair,
          })
        : x.n.fair
          ? w.tooFew
          : w.noneDue,
    reply:
      mean === null
        ? x.n.due || x.n.on
          ? w.tNoReply
          : w.noneDue
        : put(w.tMean, { t: span(mean, locale) }),
  };
  const tabs = (x.p ? TABS : TABS.slice(0, 1)).map((id) => ({
    id,
    label: tabName[id][ar]!,
    ...(id === 'checkins'
      ? { n: x.list.length }
      : id === 'plans'
        ? { n: x.plans }
        : {}),
  }));
  const choose = (at: number | null) => {
    if (lens === 'months') {
      const m = at === null ? null : b.months[at];
      if (m && m !== b.month)
        go({ month: m, day: null, step: null, only: null });
    } else if (lens === 'days')
      go({ day: at === null ? null : at + 1, tab: 'checkins', only: null });
    else go({ step: at, tab: 'checkins', only: null });
  };
  return (
    <div className="wk-coach">
      <nav className="wk-others" aria-label={w.coaches}>
        <button
          type="button"
          className="wk-back"
          onClick={back}
          aria-label={w.back}
          title={`${w.back} · Esc`}
        >
          <ChevronLeft size={18} className="ptr-pp-flip" aria-hidden />
          <span>{w.back}</span>
        </button>
        <ul>
          {others.map((o) => (
            <Face
              key={o.id}
              o={o}
              unsaved={draftKey(b.ws, b.month, o.id)}
              on={o.id === x.id}
              figure={figure(o.id)}
              onPick={() =>
                o.id !== x.id &&
                go({
                  who: o.id,
                  day: null,
                  step: null,
                  ...(spot.vs === o.id ? { vs: null } : {}),
                })
              }
            />
          ))}
        </ul>
        <span className="wk-steps">
          <button
            type="button"
            className="ptr-tm-ico"
            aria-label={w.prev}
            aria-keyshortcuts={rtl ? 'ArrowRight' : 'ArrowLeft'}
            title={`${w.prev} · ${rtl ? '→' : '←'}`}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={19} className="ptr-pp-flip" aria-hidden />
          </button>
          <button
            type="button"
            className="ptr-tm-ico"
            aria-label={w.next}
            aria-keyshortcuts={rtl ? 'ArrowLeft' : 'ArrowRight'}
            title={`${w.next} · ${rtl ? '←' : '→'}`}
            onClick={() => step(1)}
          >
            <ChevronRight size={19} className="ptr-pp-flip" aria-hidden />
          </button>
          <button
            type="button"
            className="ptr-tm-ico"
            aria-label={w.back}
            onClick={back}
          >
            <X size={19} aria-hidden />
          </button>
        </span>
      </nav>

      <section
        ref={hero}
        className="wk-hero"
        data-who={x.id}
        data-vs={other ? '' : undefined}
        aria-label={name}
      >
        <div className="wk-id">
          <span className="wk-face" key={x.id}>
            {x.p ? (
              <Peep f={figure(x.id)} />
            ) : (
              <Peep f={figureFor('nobody', 3)} tone="flat" />
            )}
          </span>
          <div>
            <span className="wk-called">
              <h2 ref={title} tabIndex={-1}>
                <bdi>{name}</bdi>
              </h2>
              {others.length > 1 ? (
                <button
                  type="button"
                  className="wk-switch"
                  aria-haspopup="dialog"
                  aria-label={w.switchTo}
                  onClick={(e) => setTurn(e.currentTarget)}
                >
                  <ChevronDown size={18} aria-hidden />
                </button>
              ) : null}
            </span>
            <p>
              {x.p && x.p.places.some((p) => p.ws === b.ws)
                ? put(b.month === b.thisMonth ? w.clients : w.clientsNow, {
                    n: count(locale, x.clients, 'client'),
                  })
                : x.note}
            </p>
            {x.p ? (
              <span className="wk-doors">
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  onClick={() => leave(x.id)}
                >
                  {w.profile}
                </button>
                <button
                  ref={comparer}
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  aria-haspopup="dialog"
                  aria-keyshortcuts="V"
                  title={`${w.vs} · V`}
                  onClick={(e) => setPick(e.currentTarget)}
                >
                  <GitCompareArrows size={15} aria-hidden />
                  {w.vs}
                </button>
              </span>
            ) : null}
          </div>
        </div>
        <div className="wk-month-of">
          {/* What a coach is doing, in three figures. Each one is also what the marks under it stand on. */}
          <div className="wk-three" role="group" aria-label={w.lens}>
            <Three
              on={lens === 'days'}
              onGo={() => go({ lens: 'days', step: null })}
              says={w.tDue}
              sub={subs.days}
            >
              <b>{x.n.due}</b>
            </Three>
            <Three
              on={lens === 'months'}
              onGo={() => go({ lens: 'months', day: null, step: null })}
              says={w.cRate}
              sub={subs.months}
            >
              <Rate x={x} full />
            </Three>
            <Three
              on={lens === 'reply'}
              onGo={() => go({ lens: 'reply', day: null })}
              says={w.cReply}
              sub={subs.reply}
            >
              {x.reply === null ? <em>–</em> : <b>{span(x.reply, locale)}</b>}
            </Three>
          </div>
          {/* A phone has room for one of the three lines under them: the one that was asked for. */}
          <p className="wk-three-sub" aria-hidden>
            {subs[lens]}
          </p>
          {marks.some((d) => d.n) || down?.some((d) => d.n) ? (
            <div className="wk-chart">
              {other ? (
                <p className="wk-half">
                  <bdi>{other.before ? M : name}</bdi>
                </p>
              ) : null}
              <Columns
                lens={lens}
                month={b.month}
                months={b.months}
                marks={pad(marks)}
                rates={lens === 'months' ? ratesOf(b, x) : undefined}
                max={scale.max}
                tall={down ? 76 : 104}
                today={today}
                middle={x.reply === null ? null : x.reply / HOUR}
                at={chosen}
                onPick={choose}
                label={`${name}, ${M}: ${checks(x.n.due, locale)}. ${lens === 'months' ? w.slideMonths : lens === 'reply' ? w.slideReply : w.slide}`}
              />
              <Axis
                lens={lens}
                month={b.month}
                months={b.months}
                today={today}
                says={
                  lens === 'days'
                    ? w.cDay
                    : lens === 'reply'
                      ? w.xReply
                      : w.xMonths
                }
              />
              {down && other?.lane ? (
                <Columns
                  down
                  lens={lens}
                  month={other.book!.month}
                  months={b.months}
                  marks={pad(down)}
                  rates={
                    lens === 'months'
                      ? ratesOf(other.book!, other.lane)
                      : undefined
                  }
                  max={scale.max}
                  tall={76}
                  today={null}
                  middle={
                    other.lane.reply === null ? null : other.lane.reply / HOUR
                  }
                  label={`${other.name}: ${checks(other.lane.n.due, locale)}`}
                />
              ) : null}
              {down ? (
                <p className="wk-half">
                  <bdi>{other!.name}</bdi>
                </p>
              ) : null}
            </div>
          ) : (
            <p className="wk-idle">{running ? w.nothingNow : w.nothing}</p>
          )}
          {other ? null : (
            <div
              className="wk-chips"
              role="group"
              aria-label={tabName.checkins[ar]}
            >
              {STATES.filter((s) => x.n[s]).map((s) => (
                <button
                  key={s}
                  type="button"
                  data-s={s}
                  aria-pressed={only === s && showing === 'checkins'}
                  onClick={() =>
                    go({
                      tab: 'checkins',
                      day: null,
                      step: null,
                      only: only === s && showing === 'checkins' ? null : s,
                    })
                  }
                >
                  <i aria-hidden />
                  {w[stateName[s]] as string}
                  <b>{x.n[s]}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        {other ? (
          <Versus
            x={x}
            other={other}
            onEnd={() => go({ vs: null })}
            onOther={() => setPick(comparer.current)}
          />
        ) : null}
      </section>
      {turn ? (
        <Pop
          anchor={turn}
          from="start"
          onClose={() => setTurn(null)}
          label={w.switchTo}
        >
          <div className="wk-vs-pick">
            <ul>
              {others.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    data-first={o.id === x.id || undefined}
                    aria-current={o.id === x.id || undefined}
                    onClick={() => {
                      setTurn(null);
                      if (o.id !== x.id)
                        go({
                          who: o.id,
                          day: null,
                          step: null,
                          ...(spot.vs === o.id ? { vs: null } : {}),
                        });
                    }}
                  >
                    <span className="wk-face">
                      <Peep f={figure(o.id)} />
                    </span>
                    <span>
                      <b>
                        <bdi>{o.p!.name}</bdi>
                      </b>
                      <small data-open={o.n.open ? '' : undefined}>
                        {o.n.open
                          ? put(w.openIn, { n: o.n.open })
                          : count(locale, o.clients, 'client')}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Pop>
      ) : null}
      {pick ? (
        <Pop
          anchor={pick}
          from="start"
          onClose={() => setPick(null)}
          label={w.vsWho}
        >
          <div className="wk-vs-pick">
            {earlier.length ? (
              <div
                className="wk-vs-months"
                role="group"
                aria-label={put(w.vsBefore, { name: own(firstName(name)) })}
              >
                <span className="wk-face">
                  <Peep f={figure(x.id)} />
                </span>
                <p>{put(w.vsBefore, { name: own(firstName(name)) })}</p>
                {earlier.map((m, i) => (
                  <button
                    key={m}
                    type="button"
                    data-first={!i || undefined}
                    aria-pressed={spot.vs === m}
                    onClick={() => (setPick(null), go({ vs: m }))}
                  >
                    {monthShort(m, locale)}
                  </button>
                ))}
              </div>
            ) : null}
            <ul>
              {others
                .filter((o) => o.id !== x.id)
                .map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={spot.vs === o.id}
                      onClick={() => (setPick(null), go({ vs: o.id }))}
                    >
                      <span className="wk-face">
                        <Peep f={figure(o.id)} />
                      </span>
                      <span>
                        <b>
                          <bdi>{o.p!.name}</bdi>
                        </b>
                        <small>{count(locale, o.clients, 'client')}</small>
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        </Pop>
      ) : null}

      <div className="wk-body">
        {tabs.length > 1 ? (
          <Segments
            plain
            label={name}
            value={showing}
            items={tabs}
            onChange={(t) => go({ tab: t })}
          />
        ) : null}
        <div className="wk-pane" key={`${x.id}${showing}`}>
          {showing === 'checkins' ? (
            <Checks key={x.id} list={x.list} only={only} />
          ) : showing === 'results' ? (
            <Results key={`${b.ws}${b.month}${x.id}`} id={x.id} />
          ) : showing === 'plans' ? (
            <Plans id={x.id} />
          ) : (
            <Points x={x} hue={hueOf(figure(x.id), 'hues')}>
              {x.p!.places.length + x.p!.left.length > 1 ? (
                <p className="wk-rest">
                  {put(w.oRest, {
                    name: own(firstName(name)),
                    ws: own(wsOf(b.ws).name),
                  })}
                </p>
              ) : null}
              <PointsCard
                key={`${x.id}${b.month}`}
                p={x.p!}
                figure={figure}
                grounds="hues"
                start={b.month}
              />
            </Points>
          )}
        </div>
      </div>
      <span className="ptr-ro-sr">
        {tabs.map((t) => `${t.label}: ${KEY[t.id]}`).join(', ')}
      </span>
    </div>
  );
}
function Face({
  o,
  on,
  unsaved: key,
  figure,
  onPick,
}: {
  unsaved: string;
  o: Lane;
  on: boolean;
  figure: ReturnType<ReturnType<typeof useFigure>>;
  onPick: () => void;
}) {
  const at = useRef<HTMLLIElement>(null),
    unsaved = !!useDraft(key),
    { locale } = useTeam(),
    says = `${o.p!.name}${unsaved ? `. ${say(locale).draft}` : ''}`;
  useEffect(() => {
    const li = at.current,
      box = li?.parentElement;
    if (!on || !li || !box || box.scrollWidth <= box.clientWidth) return;
    const a = li.getBoundingClientRect(),
      c = box.getBoundingClientRect();
    if (a.left < c.left + 20 || a.right > c.right - 20)
      box.scrollBy({
        left: a.left + a.width / 2 - c.left - c.width / 2,
        behavior: 'smooth',
      });
  }, [on]);
  return (
    <li ref={at}>
      <button
        type="button"
        aria-current={on || undefined}
        aria-label={says}
        title={says}
        onClick={onPick}
      >
        <Peep f={figure} />
        {o.n.open ? <i aria-hidden /> : null}
        {unsaved ? <u aria-hidden /> : null}
      </button>
    </li>
  );
}
function Three({
  on,
  onGo,
  says,
  sub,
  children,
}: {
  on: boolean;
  onGo: () => void;
  says: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={on} onClick={onGo}>
      <i>{says}</i>
      <span>{children}</span>
      <small>{sub}</small>
    </button>
  );
}

/* ---------------------------------------------------------------- points */
/** What this month's points here are made of, then the card of Team with every entry and its reason. */
function Points({
  x,
  hue,
  children,
}: {
  x: Lane;
  hue: ReturnType<typeof hueOf>;
  children: ReactNode;
}) {
  const { locale, wsOf } = useTeam(),
    { go } = useWork(),
    b = useBook(),
    w = say(locale),
    parts = [...(b.parts[x.id] ?? [])].sort((p, q) => q.c - p.c),
    most = Math.max(1, ...parts.map((p) => Math.abs(p.c))),
    to = {
      activation: null,
      plan_nutrition: null,
      plan_workout: null,
      checkin_coverage: null,
      coverage_clawback: null,
      coverage_restore: null,
      acquisition: null,
      results: 'results',
      manual: null,
      plan_delay: 'plans',
      checkin_delay: 'late',
      refund: null,
      dispute: null,
    } as const;
  return (
    <div
      className="wk-points ptr-pa ptr-pk-vars"
      style={{ '--h': hue } as CSSProperties}
    >
      <section className="wk-made-of">
        <p className="wk-here">
          <b>
            {put(w.oHere, {
              p: pts(x.points, locale),
              ws: own(wsOf(b.ws).name),
            })}
          </b>
          <span>{monthName(b.month, locale)}</span>
        </p>
        {parts.length ? (
          <ul>
            {parts.map((p) => {
              const leads = to[p.kind],
                inner = (
                  <>
                    <span>
                      {partName(p.kind, locale)}
                      <small>{p.n}</small>
                    </span>
                    <i aria-hidden>
                      <u
                        data-minus={p.c < 0 || undefined}
                        style={{ '--w': Math.abs(p.c) / most } as CSSProperties}
                      />
                    </i>
                    <b dir="ltr" data-minus={p.c < 0 || undefined}>
                      {p.c > 0 ? '+' : p.c < 0 ? '−' : ''}
                      {Math.abs(p.c) / 100}
                    </b>
                  </>
                );
              return (
                <li key={p.kind}>
                  {leads ? (
                    <button
                      type="button"
                      onClick={() =>
                        go(
                          leads === 'late'
                            ? {
                                tab: 'checkins',
                                day: null,
                                step: null,
                                only: x.n.open
                                  ? 'open'
                                  : x.n.late
                                    ? 'late'
                                    : null,
                              }
                            : { tab: leads },
                          true,
                        )
                      }
                    >
                      {inner}
                      <ChevronRight
                        size={15}
                        className="ptr-pp-flip"
                        aria-hidden
                      />
                    </button>
                  ) : (
                    <div>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ptr-tm-help">{w.oNothing}</p>
        )}
      </section>
      {children}
    </div>
  );
}

/* ------------------------------------------------------ late first plans */
/** Ninety days on one line. A strike stands on its day; the marks where LIFTER asks for a look are said in words. */
function Plans({ id }: { id: string }) {
  const { locale } = useTeam(),
    b = useBook(),
    w = say(locale),
    list = strikesOf(b, id),
    n = counted(list);
  return (
    <div className="wk-plans">
      <h3>{n ? put(w.pTitle, { n }) : w.pNone}</h3>
      <p className="ptr-tm-help">{w.pHint}</p>
      <div
        className="wk-ninety"
        dir="ltr"
        role="img"
        aria-label={`${lates(n, locale)}, ${w.cPlansSub}`}
      >
        {list.map((s) => (
          <i
            key={s.id}
            data-void={s.void || undefined}
            style={{
              insetInlineStart: `${Math.max(0, 1 - (b.now - s.at) / LOST) * 100}%`,
            }}
          />
        ))}
        <span>{w.ago90}</span>
        <span>{w.today}</span>
      </div>
      <ul className="wk-strikes">
        {list.map((s) => (
          <StrikeRow key={s.id} s={s} />
        ))}
      </ul>
      {list.length ? <p className="ptr-tm-help">{w.pKeep}</p> : null}
    </div>
  );
}
function StrikeRow({ s }: { s: Strike }) {
  const { locale, people, personOf } = useTeam(),
    { strike } = useWork(),
    b = useBook(),
    w = say(locale),
    [open, setOpen] = useState(false),
    [did, setDid] = useState<'void' | 'reinstate' | 'reattribute' | null>(null),
    [to, setTo] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  /* Only somebody who worked here at that moment can have been responsible. */
  const others = people.filter(
    (p) =>
      p.role === 'coach' &&
      p.id !== s.coach &&
      (p.places.some((x) => x.ws === b.ws && Date.parse(x.since) <= s.at) ||
        p.left.some(
          (x) =>
            x.ws === b.ws &&
            Date.parse(x.since) <= s.at &&
            Date.parse(x.until) > s.at,
        )),
  );
  const go = async (why: string) => {
    if (busy || (did === 'reattribute' && !to)) return;
    setBusy(true);
    const ok = await strike(
      s,
      did!,
      why as Why,
      did === 'reattribute' ? to! : undefined,
    );
    setBusy(false);
    if (ok) {
      setOpen(false);
      setDid(null);
    }
  };
  return (
    <li data-void={s.void || undefined}>
      <div className="wk-strike">
        <span>
          <b>{timeText(s.at, locale)}</b>
          <small>{s.void ? w.pVoid : w.pOne}</small>
        </span>
        <button
          type="button"
          className="ptr-tm-btn"
          aria-expanded={open}
          onClick={() => (setOpen(!open), setDid(null))}
        >
          {open ? w.cancel : w.pAct}
        </button>
      </div>
      {s.log.length ? (
        <ol className="wk-log">
          {s.log.map((l, k) => (
            <li key={k}>
              {l.did === 'void'
                ? w.pLogVoid
                : l.did === 'reinstate'
                  ? w.pLogBack
                  : put(w.pLogMove, {
                      name: joinNames(
                        [personOf(l.to ?? '')?.name ?? '—'],
                        locale,
                      ),
                    })}
              : {planWhy(l.why, locale)}
              <time>{dayText(l.at, locale)}</time>
            </li>
          ))}
        </ol>
      ) : null}
      {open ? (
        <div className="wk-ask" data-busy={busy || undefined}>
          {did ? (
            <Choose
              title={w.pWhy}
              items={WHYS.map((x) => ({ id: x, label: planWhy(x, locale) }))}
              go={w.pSave}
              onCancel={() => setDid(null)}
              onGo={(x) => void go(x)}
            >
              {did === 'reattribute' ? (
                <Options
                  title={w.pWho}
                  items={others.map((p) => ({
                    id: p.id,
                    label: <bdi>{p.name}</bdi>,
                  }))}
                  value={to}
                  onChange={setTo}
                />
              ) : null}
            </Choose>
          ) : (
            <div className="wk-row">
              <button
                type="button"
                className="ptr-tm-btn"
                onClick={() => setDid(s.void ? 'reinstate' : 'void')}
              >
                {s.void ? w.pBack : w.pDrop}
              </button>
              {!s.void && others.length ? (
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() => setDid('reattribute')}
                >
                  {w.pMove}
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}
