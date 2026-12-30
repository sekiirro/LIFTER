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
  RotateCw,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  countOf,
  KINDS,
  NONE,
  type Group,
  type Item,
  type Kind,
} from '../../../../lib/team/work';
import { Peep } from '../../../po/people/Peep';
import {
  dayText,
  Empty,
  Face,
  faceOf,
  Head,
  smooth,
  useEdges,
  useSettle,
} from '../kit';
import { joined, useDesk, useMore } from '../store';
import { TEAM_MARK } from '../marks';
import { firstOf, num } from '../words';
import { placeOf, quietOf, useSeats, type Pick } from './pick';
import './team.css';

const ICON = {
  all: Layers,
  checkin: MessageCircleReply,
  plan: ClipboardList,
  swap: Repeat2,
} satisfies Record<Pick, unknown>;
/** They come up from behind their work once; whoever returns finds them standing. */
let seen = false;

const FIRST = 10;

export function LineUp() {
  const { d, seats, on, choose, kind, filter, move } = useSeats();
  const { t } = d;
  const [enter] = useState(!seen);
  useEffect(() => {
    seen = true;
  }, []);
  /* Many coaches stand in a line one can push: whoever is chosen is always in sight. */
  /* More coaches than fit: the side they go on to fades out. */
  const [people, beyond, edges] = useEdges<HTMLDivElement>(seats.length);
  const chosen = on?.id;
  const came = useRef(false);
  useLayoutEffect(() => {
    const box = people.current;
    const me = box?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (box && me && box.scrollWidth > box.clientWidth + 4)
      me.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: came.current ? smooth() : 'auto',
      });
    came.current = true;
  }, [chosen, people]);
  const loose = countOf(
    d.work.groups.find((g) => g.id === NONE),
    'all',
  ).count;
  if (!on)
    return (
      <>
        <Head mark={TEAM_MARK} title={t.team} />
        <Empty title={t.noCoaches} why={t.noCoachesWhy}>
          {loose ? (
            <Link prefetch={false} className="gec-do" href={d.to('priority')}>
              {t.loose(loose)}
            </Link>
          ) : null}
        </Empty>
      </>
    );
  const all = countOf(on, 'all').count;
  const total = seats.reduce((n, s) => n + countOf(s, 'all').count, 0);
  const top = joined(on.items, [], d.done).find(
    (i) => kind === 'all' || i.kind === kind,
  );
  const first = firstOf(on.name!);
  const quiet = quietOf(on, kind);
  const say = top ? t.waitsFor(top.kind, first, d.hours(top)) : null;
  const change = `${on.id}.${kind}.${top?.id}`;
  return (
    <>
      <Head mark={TEAM_MARK} title={t.team}>
        <span>{t.coaches(seats.length)}</span>
        <span>{total ? `${t.things(total)} ${t.withCoaches}` : t.calmAll}</span>
        {loose ? (
          <Link prefetch={false} className="gec-link" href={d.to('priority')}>
            {t.loose(loose)}
          </Link>
        ) : null}
      </Head>
      <section
        className="gtl"
        data-calm={!all || undefined}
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
        <i className="gtl-panel" aria-hidden />
        <div
          ref={people}
          className="gtl-people"
          data-before={beyond[0] || undefined}
          data-after={beyond[1] || undefined}
          onScroll={edges}
          role="group"
          aria-label={t.team}
        >
          {seats.map((s, n) => {
            const has = countOf(s, 'all');
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={s === on}
                onClick={() => choose(s.id)}
                style={{ '--n': Math.min(n, 8) } as CSSProperties}
              >
                <span className="gtl-body" data-paint="mono">
                  <i />
                  <Peep f={faceOf(s)} />
                </span>
                <span className="gtl-name">
                  <b>
                    <bdi className="gtl-full">
                      {s.name!.replaceAll('-', '\u2011')}
                    </bdi>
                    <bdi className="gtl-first" aria-hidden>
                      {firstOf(s.name!)}
                    </bdi>
                  </b>
                  <strong className="gec-num">{t.count(has.count)}</strong>
                  <small className="gec-num">{t.clients(s.clients)}</small>
                  {has.count ? (
                    <span className="gec-sr">
                      {t.since1(d.hours({ at: has.oldest } as Item))}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        {/* Everything below belongs to one choice and changes in one go, so nobody's client is ever seen beside another coach. */}
        <div className="gtl-say" key={change} aria-live="polite">
          {top && say ? (
            <>
              <h2>
                <small>{say[0]}</small> <bdi>{top.name}</bdi>{' '}
                <span>
                  {say[1]} <em>{say[2]}</em>
                </span>
              </h2>
              <Link className="gec-do" href={placeOf(d, top, kind)}>
                {t.open[top.kind]}
              </Link>
            </>
          ) : quiet === 'more' ? (
            <h2 className="gtl-quiet">{t.things(countOf(on, kind).count)}</h2>
          ) : quiet === 'noKind' && kind !== 'all' ? (
            <>
              <h2 className="gtl-quiet">{t.noKind(kind, first)}</h2>
              <button
                type="button"
                className="gec-do"
                onClick={() => filter('all')}
              >
                {t.seeAll(all)}
              </button>
            </>
          ) : (
            <h2 className="gtl-quiet">{t.calm(first)}</h2>
          )}
        </div>
        {all ? <Oldest s={on} kind={kind} filter={filter} /> : null}
      </section>
    </>
  );
}

function Line({
  i,
  n,
  top,
  mixed,
  kind,
}: {
  i: Item;
  n: number;
  top: boolean;
  /** Among other kinds of work it says which it is. */
  mixed: boolean;
  kind: Pick;
}) {
  const d = useDesk();
  const { t, l } = d;
  const Icon = ICON[i.kind];
  return (
    <li
      data-top={top || undefined}
      style={{ '--n': Math.min(n, 8) } as CSSProperties}
    >
      <Link prefetch={false} href={placeOf(d, i, kind)}>
        <strong className="gec-num">{t.wait(d.hours(i))}</strong>
        <span>
          <bdi>{t.person(i.name)}</bdi>
          {i.handle ? <small dir="ltr">@{i.handle}</small> : null}
        </span>
        <time className="gtl-day" dateTime={new Date(i.at).toISOString()}>
          {t.since} {dayText(i.at, l, false)}
        </time>
        {mixed ? (
          <Icon
            size={18}
            strokeWidth={2}
            role="img"
            aria-label={t.kind[i.kind]}
          >
            <title>{t.kind[i.kind]}</title>
          </Icon>
        ) : null}
      </Link>
    </li>
  );
}

/** The oldest first, whatever they are; one kind at a time is one press away, with its count always in sight. */
function Oldest({
  s,
  kind,
  filter,
}: {
  s: Group;
  kind: Pick;
  filter: (k: Pick) => void;
}) {
  const d = useDesk();
  const { t } = d;
  const settle = useSettle();
  const [whole, setWhole] = useState<string | null>(null);
  /* A kind that was finished while the page is open keeps its place, with nothing in it. */
  const [had, setHad] = useState<Record<string, Kind[]>>({});
  const seen = had[s.id] ?? [];
  const has = KINDS.filter((k) => s.kinds[k]?.count || seen.includes(k));
  if (has.length !== seen.length) setHad({ ...had, [s.id]: has });
  const tabs: Pick[] = has.length > 1 ? ['all', ...has] : has;
  const now: Pick = has.length > 1 ? kind : has[0]!;
  const id = `${s.id}.${now}`;
  const more = useMore(id, s.id, { kind: now === 'all' ? undefined : now });
  const all = countOf(s, now).count;
  const list = joined(s.items, more.extra, d.done).filter(
    (i) => now === 'all' || i.kind === now,
  );
  /* Of one kind the first ten can stand further down the whole list than its tenth: what is shown never skips anybody. */
  const sure = more.extra.length ? list : list.slice(0, FIRST);
  const open = whole === id;
  const rows = open ? sure : sure.slice(0, FIRST);
  const rest = all - rows.length;
  return (
    <>
      {/* Measured from this row, so the mark never travels because the sentence above changed its height. */}
      <motion.div
        layoutRoot
        className="gtl-kinds"
        role="group"
        aria-label={firstOf(s.name!)}
      >
        {tabs.map((k) => {
          const mine = countOf(s, k);
          const Icon = ICON[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === now}
              onClick={() => filter(k)}
            >
              {k === now ? (
                <motion.i layoutId="gtl-kind" transition={settle} />
              ) : null}
              <Icon size={24} strokeWidth={2} aria-hidden />
              <span>
                {k === 'all' ? t.allKinds : t.kinds[k]}
                <small className="gec-num">
                  {mine.count
                    ? t.since1(d.hours({ at: mine.oldest } as Item))
                    : t.count(0)}
                </small>
              </span>
              <b className="gec-num">{num(mine.count)}</b>
            </button>
          );
        })}
      </motion.div>
      <div className="gtl-list">
        {rows.length ? (
          <h3>
            <Face f={faceOf(s)} />
            {t.whose(now, firstOf(s.name!))}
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
              mixed={now === 'all'}
              kind={kind}
            />
          ))}
        </ul>
        {more.state === 'lost' && open ? (
          <p className="gtl-lost" role="alert">
            {t.moreFailed}
          </p>
        ) : null}
        {rest > 0 || (open && rows.length > FIRST) ? (
          <button
            type="button"
            className="gtl-more gec-link"
            aria-expanded={open && rest <= 0}
            aria-disabled={more.state === 'busy'}
            onClick={() => {
              if (more.state === 'busy') return;
              if (open && rest <= 0) return setWhole(null);
              setWhole(id);
              if (!open && more.extra.length) return;
              void more.more(sure);
            }}
          >
            {open && rest <= 0 ? t.less : t.more(rest)}
            {more.state === 'busy' ? (
              <RotateCw size={16} aria-hidden data-spin="" />
            ) : (
              <ChevronDown size={18} aria-hidden />
            )}
          </button>
        ) : null}
      </div>
    </>
  );
}
