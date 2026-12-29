'use client';

/**
 * The coaches stand side by side, all the same size, right behind the work that waits for them: whoever is chosen steps up
 * and the light around them falls on the work below. The sentence says which client waits, never who is at fault, and the
 * first line of the work is that same client.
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
import { useState, type CSSProperties } from 'react';
import { Peep } from '../../po/people/Peep';
import { KINDS, type Item, type Kind } from '../data';
import { Face, Head, useDesk, useSettle } from '../kit';
import { firstOf } from '../words';
import { useOpen, useSeats, type Seat } from './pick';
import './team.css';

const ICON = {
  all: Layers,
  checkin: MessageCircleReply,
  plan: ClipboardList,
  swap: Repeat2,
} satisfies Record<Kind | 'all', unknown>;

export function LineUp({ groups }: { groups?: boolean }) {
  const { d, seats, on, choose } = useSeats();
  const { t } = d;
  const open = useOpen();
  const top = on.oldest;
  const first = firstOf(on.c.name);
  const say = top ? t.waitsFor(top.kind, first, top.hours) : null;
  return (
    <>
      <Head mark={<UsersRound size={28} strokeWidth={2.2} />} title={t.team}>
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
        style={{ '--seats': seats.length } as CSSProperties}
      >
        <i className="tl-panel" aria-hidden />
        <div className="tl-people" role="group" aria-label={t.team}>
          {seats.map((s) => (
            <button
              key={s.c.id}
              type="button"
              aria-pressed={s === on}
              onClick={() => choose(s.c.id)}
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
        {/* Everything below belongs to one person and changes in one go, so nobody's client is ever seen beside another coach. */}
        <div
          className="tl-say"
          key={`say${on.c.id}${top?.id}`}
          aria-live="polite"
        >
          {top && say ? (
            <>
              <h2>
                <small>{say[0]}</small> <bdi>{top.name}</bdi>{' '}
                <span>
                  {say[1]} <em>{say[2]}</em>
                </span>
              </h2>
              <button type="button" className="ec-do" onClick={() => open(top)}>
                {t.open[top.kind]}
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
            <Oldest key={on.c.id} s={on} open={open} />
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
  const settle = useSettle();
  const { t } = useDesk();
  const Icon = ICON[i.kind];
  return (
    <motion.li
      data-top={top || undefined}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        ...settle,
        delay: settle.duration === 0 ? 0 : Math.min(n, 10) * 0.008,
      }}
    >
      <button type="button" onClick={() => open(i)}>
        <WaitText h={i.hours} />
        <span>
          <bdi>{i.name}</bdi>
          {i.handle ? <small dir="ltr">{i.handle}</small> : null}
        </span>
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
    </motion.li>
  );
}
function WaitText({ h }: { h: number }) {
  const d = useDesk();
  return <strong className="ec-num">{d.t.wait(h)}</strong>;
}

/** The oldest first, whatever they are; one kind at a time is one press away, with its count always in sight. */
function Oldest({ s, open }: { s: Seat; open: (i: Item) => void }) {
  const d = useDesk();
  const { t } = d;
  const settle = useSettle();
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [whole, setWhole] = useState(false);
  const has = KINDS.filter((k) => s.items.some((i) => i.kind === k));
  const tabs = has.length > 1 ? (['all', ...has] as const) : has;
  const now = has.length > 1 ? kind : has[0]!;
  const list = s.items.filter((i) => now === 'all' || i.kind === now);
  const rows = whole ? list : list.slice(0, 10);
  return (
    <>
      <div className="tl-kinds" role="group" aria-label={firstOf(s.c.name)}>
        {tabs.map((k) => {
          const mine = s.items.filter((i) => k === 'all' || i.kind === k);
          const Icon = ICON[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === now}
              onClick={() => {
                setKind(k);
                setWhole(false);
              }}
            >
              {k === now ? (
                <motion.i layoutId="tl-kind" transition={settle} />
              ) : null}
              <Icon size={24} strokeWidth={2} aria-hidden />
              <span>
                {k === 'all' ? t.allKinds : t.kinds[k]}
                <small className="ec-num">{t.since1(mine[0]!.hours)}</small>
              </span>
              <b className="ec-num">{mine.length}</b>
            </button>
          );
        })}
      </div>
      <div className="tl-list">
        <h3>
          <Face f={s.c.figure} />
          {t.whose(now, firstOf(s.c.name))}
        </h3>
        <ul
          key={now}
          data-one={rows.length < 4 || undefined}
          style={{ '--half': Math.ceil(rows.length / 2) } as CSSProperties}
        >
          {rows.map((i, n) => (
            <Line
              key={i.id}
              i={i}
              n={n}
              top={i === s.oldest}
              kind={now === 'all'}
              open={open}
            />
          ))}
        </ul>
        {list.length > rows.length || whole ? (
          <button
            type="button"
            className="tl-more ec-link"
            aria-expanded={whole}
            onClick={() => setWhole((x) => !x)}
          >
            {whole ? t.less : t.more(list.length - rows.length)}
            <ChevronDown size={17} aria-hidden />
          </button>
        ) : null}
      </div>
    </>
  );
}
/** Three groups side by side, each with its own oldest first. */
function Groups({ s, open }: { s: Seat; open: (i: Item) => void }) {
  const d = useDesk();
  const { t } = d;
  const [whole, setWhole] = useState<Kind | null>(null);
  return (
    <div className="tl-groups">
      {KINDS.map((k) => {
        const list = s.items.filter((i) => i.kind === k);
        const Icon = ICON[k];
        const rows = whole === k ? list : list.slice(0, 4);
        return list.length ? (
          <section key={k}>
            <h3>
              <Icon size={26} strokeWidth={2} aria-hidden />
              <b className="ec-num">{list.length}</b> {t.kinds[k]}
            </h3>
            <ul>
              {rows.map((i, n) => (
                <Line key={i.id} i={i} n={n} top={i === s.oldest} open={open} />
              ))}
            </ul>
            {list.length > 4 ? (
              <button
                type="button"
                className="tl-more ec-link"
                aria-expanded={whole === k}
                onClick={() => setWhole(whole === k ? null : k)}
              >
                {whole === k ? t.less : t.more(list.length - 4)}
                <ChevronDown size={17} aria-hidden />
              </button>
            ) : null}
          </section>
        ) : null;
      })}
    </div>
  );
}
