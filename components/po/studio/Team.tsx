'use client';

/**
 * Team: who carries whom. Each coach is a row as long as the clients they follow, cut by where those subscriptions
 * stand, so balance and trouble are read together. A row opens where it is: the face, the name and the count stay put,
 * and the bar itself stretches out until its parts can be read one by one. With one or two coaches there is nothing to
 * compare, so they stand open. No limits or warnings are made up: there is no agreed number of clients a coach should
 * have.
 */
import { ChevronDown, UserPlus, UserRound, UserRoundX } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { monthYear, num } from './copy';
import { People, useGlance, useLight, useSay, type Part } from './Glance';
import { more } from './more';
import { travel } from './move';
import { Avatar, Chev, css, Seg } from './parts';
import {
  noCounts,
  totalOf,
  type Counts,
  type Member,
  type Status,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio } from './store';

const PARTS: Status[] = [
  'active',
  'ending',
  'frozen',
  'expired',
  'awaiting',
  'other',
];
type Load = { id: string; who: Member; n: number; parts: Part[] };
const FIRST = 8;
const cut = (c: Counts): Part[] =>
  PARTS.map((status) => ({ status, n: c[status] })).filter((p) => p.n);

export function Team() {
  const { model, w, locale, to, go, clients } = useStudio();
  const m = more(locale);
  const say = useSay();
  const [sort, setSort] = useState<'most' | 'least' | 'newest'>('most');
  const [all, setAll] = useState(false);
  /* Several can stay open: opening one never moves the name just pressed on another. */
  const [open, setOpen] = useState<readonly string[]>([]);
  const loads = useMemo<Load[]>(
    () =>
      model.members
        .filter((x) => x.role === 'trainer')
        .map((who) => {
          const parts = cut(model.loads[who.id] ?? noCounts());
          return {
            id: who.id,
            who,
            n: parts.reduce((n, p) => n + p.n, 0),
            parts,
          };
        }),
    [model.members, model.loads],
  );
  const rows = useMemo(() => {
    const by = {
      most: (a: Load, b: Load) => b.n - a.n,
      least: (a: Load, b: Load) => a.n - b.n,
      newest: (a: Load, b: Load) => b.who.since.localeCompare(a.who.since),
    }[sort];
    return [...loads].sort(by);
  }, [loads, sort]);
  const alone = totalOf(model.alone);
  const lightAlone = useLight('alone');
  const aloneParts = useMemo(() => cut(model.alone), [model.alone]);
  const aloneSay = useMemo(() => say.coach(null, alone), [say, alone]);
  const longest = Math.max(1, alone, ...loads.map((l) => l.n));
  const shown = all || rows.length <= FIRST + 1 ? rows : rows.slice(0, FIRST);
  const seats = model.seats.trainers;
  const free = seats.limit === null ? null : seats.limit - loads.length;
  const owners = model.members.filter((x) => x.role === 'workspace_owner');
  const sales = model.members.filter((x) => x.role === 'sales');
  const salesFree =
    model.seats.sales.limit === null
      ? null
      : model.seats.sales.limit - sales.length;
  const followed = loads.reduce((n, l) => n + l.n, 0);
  const few = loads.length > 0 && loads.length <= 2;
  return (
    <div className="st-team">
      <section className="st-loads" aria-labelledby="st-loads-h">
        <header className="st-in">
          <div>
            <h2 id="st-loads-h">{w.team.load}</h2>
            <p>
              {loads.length ? w.team.summary(loads.length, followed) : null}
            </p>
          </div>
          {loads.length > 2 ? (
            <Seg
              label={w.team.sort}
              value={sort}
              options={(['most', 'least', 'newest'] as const).map((id) => ({
                id,
                text: w.team.sorts[id],
              }))}
              onChange={(v) => {
                setOpen([]);
                setSort(v);
              }}
            />
          ) : null}
        </header>
        {alone ? (
          <div className="st-coach st-alone" ref={lightAlone}>
            <div className="st-alone-who">
              <span className="st-alone-mark" aria-hidden>
                <UserRoundX size={20} />
              </span>
              <p>
                <b>{w.team.none}</b>
                <Link href={clients({ coach: 'none' })}>
                  <span>{m.team.assign}</span>
                  <Chev />
                </Link>
              </p>
            </div>
            <Track n={alone} longest={longest}>
              <People
                id="alone"
                parts={aloneParts}
                label={w.team.none}
                say={aloneSay}
              />
            </Track>
            <b className="st-load-n">{num(alone)}</b>
          </div>
        ) : null}
        {few ? (
          <ul className="st-few" data-n={loads.length}>
            {rows.map((l) => (
              <li key={l.id}>
                <Portrait l={l} />
              </li>
            ))}
            {loads.length === 1 && (free === null || free > 0) ? (
              <li>
                <Link className="st-open-seat" href={to('/team')}>
                  <i aria-hidden>
                    <UserPlus size={26} />
                  </i>
                  <b>{m.team.openSeat}</b>
                  <span>{m.team.invite}</span>
                  <em>{w.team.addCoach}</em>
                </Link>
              </li>
            ) : null}
          </ul>
        ) : loads.length ? (
          <>
            <ul>
              {shown.map((l, i) => (
                <motion.li
                  key={l.id}
                  layout="position"
                  /* Only a new order moves rows. Opening one is the row's own business. */
                  layoutDependency={`${sort}${all}`}
                  /* Sorted, the rows are dealt again from the top: who climbs goes over, who drops goes under. */
                  style={{ zIndex: shown.length - i }}
                  transition={{
                    ...travel,
                    visualDuration: 0.22 + Math.min(i, 7) * 0.03,
                  }}
                >
                  <Coach
                    l={l}
                    longest={longest}
                    open={open.includes(l.id)}
                    onOpen={() =>
                      setOpen((v) =>
                        v.includes(l.id)
                          ? v.filter((x) => x !== l.id)
                          : [...v, l.id],
                      )
                    }
                  />
                </motion.li>
              ))}
            </ul>
            {rows.length > shown.length || all ? (
              <button
                type="button"
                className="st-go st-loads-all"
                aria-expanded={all}
                onClick={() => setAll((v) => !v)}
              >
                {all ? w.team.fewer : w.team.showAll(rows.length)}
              </button>
            ) : null}
          </>
        ) : (
          <div className="st-none">
            <span aria-hidden>
              <UserPlus size={22} />
            </span>
            <p>
              <b>{w.team.noCoach}</b>
              <span>{w.team.noCoachBody}</span>
            </p>
            <Link className="st-btn" data-main href={to('/team')}>
              {w.team.addCoach}
            </Link>
          </div>
        )}
      </section>
      <aside className="st-crew st-in">
        {loads.length ? (
          <section>
            <p className="st-crew-free" data-full={free === 0 || undefined}>
              {free === null
                ? w.team.openSeats
                : free > 0
                  ? w.team.free(free)
                  : w.team.fullSeats}
            </p>
            {free === 0 ? (
              <button
                type="button"
                className="st-btn"
                onClick={() => go('seats')}
              >
                {w.team.addSeats}
              </button>
            ) : loads.length > 1 ? (
              <Link className="st-btn" href={to('/team')}>
                <UserPlus size={16} aria-hidden />
                {w.team.addCoach}
              </Link>
            ) : null}
          </section>
        ) : null}
        <section className="st-crew-owner">
          <h2>{w.team.owner}</h2>
          {owners.length ? (
            owners.map((x) => (
              <Link key={x.id} href={to(`/team/${x.id}`)}>
                <Avatar name={x.name} size={56} />
                <span>
                  <b>
                    <bdi>{x.name}</bdi>
                  </b>
                  <small>{w.team.since(monthYear(x.since, locale))}</small>
                </span>
              </Link>
            ))
          ) : (
            <p>
              {w.team.ownerNone}
              <Link className="st-go" href={to('/team')}>
                {w.team.addOwner}
              </Link>
            </p>
          )}
        </section>
        <section className="st-crew-sales">
          <h2>{w.team.sales}</h2>
          {sales.length ? (
            <ul>
              {sales.map((x) => (
                <li key={x.id}>
                  <Link href={to(`/team/${x.id}`)}>
                    <Avatar name={x.name} size={32} />
                    <span>
                      <b>
                        <bdi>{x.name}</bdi>
                      </b>
                      <small>{w.team.since(monthYear(x.since, locale))}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>{w.team.salesNone}</p>
          )}
          {salesFree === null || salesFree > 0 ? (
            <Link className="st-go" href={to('/team')}>
              <span>{w.team.addSales}</span>
              <Chev />
            </Link>
          ) : null}
        </section>
      </aside>
    </div>
  );
}

/** As long as the clients it holds, against the fullest coach. */
function Track({
  n,
  longest,
  children,
}: {
  n: number;
  longest: number;
  children: ReactNode;
}) {
  return (
    <div className="st-load">
      <div style={css({ '--w': `${(n / longest) * 100}%` })}>{children}</div>
    </div>
  );
}

/** One coach among several. Only the name is the handle; the space beside a short bar is just space. */
function Coach({
  l,
  longest,
  open,
  onOpen,
}: {
  l: Load;
  longest: number;
  open: boolean;
  onOpen: () => void;
}) {
  const { w, locale } = useStudio();
  const m = more(locale);
  const say = useSay();
  const of = useMemo(() => say.coach(l.who, l.n), [say, l]);
  const id = `st-c-${l.id}`;
  const light = useLight(`coach-${l.id}`);
  return (
    <div className="st-coach" data-open={open || undefined} ref={light}>
      <button
        type="button"
        className="st-coach-who"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${w.team.person(l.who.name, l.n)}. ${m.team.more(l.who.name)}`}
        onClick={onOpen}
      >
        <Avatar name={l.who.name} size={40} />
        <span>
          <b>
            <bdi>{l.who.name}</bdi>
          </b>
          <small>{w.team.since(monthYear(l.who.since, locale))}</small>
        </span>
        <ChevronDown size={18} aria-hidden />
      </button>
      <Track n={l.n} longest={longest}>
        <People
          id={`coach-${l.id}`}
          parts={l.parts}
          label={w.team.person(l.who.name, l.n)}
          say={of}
        />
      </Track>
      <b className="st-load-n">{num(l.n)}</b>
      <div className="st-coach-more" id={id} inert={!open}>
        <div>
          <Detail l={l} />
        </div>
      </div>
    </div>
  );
}

/** The bar's parts as figures, each a way into exactly those clients, and the two places to go from here. */
function Detail({ l }: { l: Load }) {
  const { t, w, to, clients, locale } = useStudio();
  const m = more(locale);
  const store = useGlance();
  const bar = `coach-${l.id}`;
  return (
    <>
      {l.n ? (
        <ul
          className="st-kinds"
          style={css({ '--cols': l.parts.length < 5 ? l.parts.length : 3 })}
        >
          {l.parts.map((p) => (
            <li key={p.status}>
              <Link
                href={clients({ status: p.status, coach: l.id })}
                data-status={p.status}
                onPointerEnter={(e) =>
                  e.pointerType === 'mouse' &&
                  store.light({ bar, key: p.status })
                }
                onPointerLeave={() => store.leave()}
                onFocus={() => store.light({ bar, key: p.status })}
                onBlur={() => store.leave()}
              >
                <b>{num(p.n)}</b>
                <span>
                  {t.status[p.status]} <small>{m.share(p.n, l.n)}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="st-coach-zero">{w.team.zero}</p>
      )}
      <footer>
        {l.n ? (
          <Link className="st-btn" href={clients({ coach: l.id })}>
            {m.team.all(l.n)}
            <Chev />
          </Link>
        ) : null}
        <Link className="st-go" href={to(`/team/${l.id}`)}>
          <UserRound size={16} aria-hidden />
          <span>{m.team.coach}</span>
        </Link>
      </footer>
    </>
  );
}

/** One of only one or two: nothing to rank, so the person comes first and the whole answer is already open. */
function Portrait({ l }: { l: Load }) {
  const { w, locale } = useStudio();
  const say = useSay();
  const of = useMemo(() => say.coach(l.who, l.n), [say, l]);
  const light = useLight(`coach-${l.id}`);
  return (
    <article className="st-portrait" ref={light}>
      <header>
        <Avatar name={l.who.name} size={64} />
        <div>
          <h3>
            <bdi>{l.who.name}</bdi>
          </h3>
          <p>{w.team.since(monthYear(l.who.since, locale))}</p>
        </div>
        <b className="st-fig">{num(l.n)}</b>
      </header>
      {l.n ? (
        <div className="st-portrait-bar">
          <People
            id={`coach-${l.id}`}
            parts={l.parts}
            label={w.team.person(l.who.name, l.n)}
            say={of}
          />
        </div>
      ) : null}
      <Detail l={l} />
    </article>
  );
}
