'use client';

/**
 * The coaches stand side by side, all the same size, right behind the work that waits for them: whoever is chosen steps up
 * and the light around them falls on the work below. One choice, a coach and a kind of work, decides everything that is
 * said: the sentence, its button and the first line are always the same client.
 */
import {
  ChevronDown,
  ClipboardList,
  Layers,
  MessageCircleReply,
  Repeat2,
  UsersRound,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type CSSProperties } from 'react';
import { Peep } from '../../po/people/Peep';
import { KINDS, type Item, type Kind } from '../data';
import { dayText, Empty, Face, Head, useDesk, useSettle } from '../kit';
import { firstOf } from '../words';
import { useOpen, useSeats, type Seat } from './pick';
import './team.css';

const ICON = {
  all: Layers,
  checkin: MessageCircleReply,
  plan: ClipboardList,
  swap: Repeat2,
} satisfies Record<Kind | 'all', unknown>;
/** They come up from behind their work once; whoever returns finds them standing. */
let seen = false;

export function LineUp({ groups }: { groups?: boolean }) {
  const { d, seats, on, choose, kind, filter, move } = useSeats();
  const { t } = d;
  const open = useOpen();
  const [enter] = useState(!seen);
  useEffect(() => {
    seen = true;
  }, []);
  const mark = <UsersRound size={28} strokeWidth={2.2} />;
  if (!on)
    return (
      <>
        <Head mark={mark} title={t.team} />
        <Empty title={t.noCoaches} why={t.noCoachesWhy} />
      </>
    );
  const list = on.items.filter((i) => kind === 'all' || i.kind === kind);
  const top = list[0];
  const first = firstOf(on.c.name);
  const say = top ? t.waitsFor(top.kind, first, top.hours) : null;
  const change = `${on.c.id}.${kind}.${top?.id}`;
  return (
    <>
      <Head mark={mark} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>
          {d.open.length
            ? `${t.things(d.open.length)} ${t.withCoaches}`
            : t.calmAll}
        </span>
      </Head>
      <section
        className="tl"
        data-groups={groups || undefined}
        data-calm={!on.items.length || undefined}
        data-enter={enter || undefined}
        data-quick={!move || undefined}
        data-many={seats.length > 5 || undefined}
        style={
          {
            '--seats': seats.length,
            '--dx': `${(move?.[0] ?? 0) * 26}px`,
            '--dy': `${(move?.[1] ?? 0) * 12}px`,
          } as CSSProperties
        }
      >
        <i className="tl-panel" aria-hidden />
        <div className="tl-people" role="group" aria-label={t.team}>
          {seats.map((s, n) => (
            <button
              key={s.c.id}
              type="button"
              aria-pressed={s === on}
              onClick={() => choose(s.c.id)}
              style={{ '--n': n } as CSSProperties}
              aria-label={`${s.c.name}. ${t.clients(s.c.clients)}. ${s.oldest ? t.carry(s.items.length, s.oldest.hours) : t.free}`}
            >
              <span className="tl-body" data-paint="mono">
                <i />
                <Peep f={s.c.figure} />
              </span>
              <span className="tl-name">
                <b>
                  <bdi className="tl-full">
                    {s.c.name.replaceAll('-', '\u2011')}
                  </bdi>
                  <bdi className="tl-first">{firstOf(s.c.name)}</bdi>
                </b>
                <strong className="ec-num">{t.count(s.items.length)}</strong>
                <small className="ec-num">{t.clients(s.c.clients)}</small>
              </span>
            </button>
          ))}
        </div>
        {/* Everything below belongs to one choice and changes in one go, so nobody's client is ever seen beside another coach. */}
        <div className="tl-say" key={change} aria-live="polite">
          {top && say ? (
            <>
              <h2>
                <small>{say[0]}</small> <bdi>{top.name}</bdi>{' '}
                <span>
                  {say[1]} <em>{say[2]}</em>
                </span>
              </h2>
              <button
                type="button"
                className="ec-do"
                onClick={() => open(top, kind)}
              >
                {t.open[top.kind]}
              </button>
            </>
          ) : kind !== 'all' && on.items.length ? (
            <>
              <h2 className="tl-quiet">{t.noKind(kind, first)}</h2>
              <button
                type="button"
                className="ec-do"
                onClick={() => filter('all')}
              >
                {t.seeAll(on.items.length)}
              </button>
            </>
          ) : (
            <h2 className="tl-quiet">{t.calm(first)}</h2>
          )}
        </div>
        {on.items.length ? (
          groups ? (
            <Groups key={on.c.id} s={on} open={open} />
          ) : (
            <Oldest
              s={on}
              list={list}
              kind={kind}
              filter={filter}
              open={open}
            />
          )
        ) : null}
      </section>
    </>
  );
}

function Line({
  i,
  n,
  top,
  kind,
  open,
}: {
  i: Item;
  n: number;
  top: boolean;
  kind?: boolean;
  open: (i: Item) => void;
}) {
  const { t, l } = useDesk();
  const Icon = ICON[i.kind];
  return (
    <li
      data-top={top || undefined}
      style={{ '--n': Math.min(n, 8) } as CSSProperties}
    >
      <button type="button" onClick={() => open(i)}>
        <strong className="ec-num">{t.wait(i.hours)}</strong>
        <span>
          <bdi>{i.name}</bdi>
          {i.handle ? <small dir="ltr">{i.handle}</small> : null}
        </span>
        <time className="tl-day">
          {t.since} {dayText(i.hours, l, false)}
        </time>
        {kind ? (
          <Icon
            size={18}
            strokeWidth={2}
            role="img"
            aria-label={t.kind[i.kind]}
          >
            <title>{t.kind[i.kind]}</title>
          </Icon>
        ) : null}
      </button>
    </li>
  );
}

/** The oldest first, whatever they are; one kind at a time is one press away, with its count always in sight. */
function Oldest({
  s,
  list,
  kind,
  filter,
  open,
}: {
  s: Seat;
  list: Item[];
  kind: Kind | 'all';
  filter: (k: Kind | 'all') => void;
  open: (i: Item, kind: Kind | 'all') => void;
}) {
  const { t, world } = useDesk();
  const settle = useSettle();
  const [whole, setWhole] = useState<string | null>(null);
  /* A kind that was finished today keeps its place, with nothing in it. */
  const had = KINDS.filter((k) =>
    world.items.some((i) => i.coach === s.c.id && i.kind === k),
  );
  const tabs = had.length > 1 ? (['all', ...had] as const) : had;
  const now = had.length > 1 ? kind : had[0]!;
  const id = `${s.c.id}.${now}`;
  const rows = whole === id ? list : list.slice(0, 10);
  return (
    <>
      {/* Measured from this row, so the mark never travels because the sentence above changed its height. */}
      <motion.div
        layoutRoot
        className="tl-kinds"
        role="group"
        aria-label={firstOf(s.c.name)}
      >
        {tabs.map((k) => {
          const mine = s.items.filter((i) => k === 'all' || i.kind === k);
          const Icon = ICON[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === now}
              onClick={() => filter(k)}
            >
              {k === now ? (
                <motion.i layoutId="tl-kind" transition={settle} />
              ) : null}
              <Icon size={24} strokeWidth={2} aria-hidden />
              <span>
                {k === 'all' ? t.allKinds : t.kinds[k]}
                <small className="ec-num">
                  {mine[0] ? t.since1(mine[0].hours) : t.count(0)}
                </small>
              </span>
              <b className="ec-num">{mine.length}</b>
            </button>
          );
        })}
      </motion.div>
      <div className="tl-list">
        {rows.length ? (
          <h3>
            <Face f={s.c.figure} />
            {t.whose(now, firstOf(s.c.name))}
          </h3>
        ) : null}
        <ul
          key={id}
          data-one={rows.length < 6 || undefined}
          style={{ '--half': Math.ceil(rows.length / 2) } as CSSProperties}
        >
          {rows.map((i, n) => (
            <Line
              key={i.id}
              i={i}
              n={n}
              top={!n}
              kind={now === 'all'}
              open={(x) => open(x, kind)}
            />
          ))}
        </ul>
        {list.length > 10 ? (
          <button
            type="button"
            className="tl-more ec-link"
            aria-expanded={whole === id}
            onClick={() => setWhole(whole === id ? null : id)}
          >
            {whole === id ? t.less : t.more(list.length - rows.length)}
            <ChevronDown size={17} aria-hidden />
          </button>
        ) : null}
      </div>
    </>
  );
}
/** Three groups side by side, each with its own oldest first. Kept from the comparison, ?look=2. */
function Groups({ s, open }: { s: Seat; open: (i: Item) => void }) {
  const { t } = useDesk();
  return (
    <div className="tl-groups">
      {KINDS.map((k) => {
        const list = s.items.filter((i) => i.kind === k);
        const Icon = ICON[k];
        return list.length ? (
          <section key={k}>
            <h3>
              <Icon size={26} strokeWidth={2} aria-hidden />
              <b className="ec-num">{list.length}</b> {t.kinds[k]}
            </h3>
            <ul>
              {list.slice(0, 4).map((i, n) => (
                <Line key={i.id} i={i} n={n} top={i === s.oldest} open={open} />
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </div>
  );
}
