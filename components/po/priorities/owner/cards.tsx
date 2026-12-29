'use client';

/**
 * What opens for a workspace owner. Each kind answers the owner's question about it: who has waited, what is missing, what
 * was asked, when it ends. Nothing is settled here; every line opens its exact record.
 */
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CircleCheck,
  Copy,
} from 'lucide-react';
import Link from 'next/link';
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { moneyText } from '../../../../lib/revenue/format';
import { isUrgent } from '../../../../lib/priorities/urgent';
import { Urgent } from '../../../priorities/Urgent';
import { initialsOf } from '../../../shell/wo/types';
import { Frame } from '../cards';
import { usePriorities } from '../context';
import {
  countOf,
  DAY,
  personOf,
  type Item,
  type Person,
  type WorkKind,
} from '../model';
import { cairoDay, dayText, tag } from '../parts';
import { useLine } from '../use';
import { Spread, zoneCount, zoneOf } from './Spread';
import { ownerWords } from './words';

/** How many come with one question for more. */
export const PAGE = 20;
function useWords() {
  const { t, locale } = useLine();
  const { now } = usePriorities();
  return {
    t,
    locale,
    now,
    w: ownerWords(locale),
    /** The end of the last day somebody still has. */
    left: (at: number) =>
      Math.round((Date.parse(cairoDay(at)) - Date.parse(cairoDay(now))) / DAY),
    ago: (at: number | null) =>
      at === null ? '' : t.waited(Math.max(0, (now - at) / DAY)),
  };
}

/** One person, one line, one way to their record. */
function Line({
  item,
  p,
  face,
  under,
  end,
  words,
}: {
  item: Item;
  p: Pick<Person, 'id' | 'name' | 'handle' | 'href'> & { fresh?: boolean };
  face?: ReactNode;
  under?: ReactNode;
  end?: ReactNode;
  /** What they wrote, across the whole line. */
  words?: ReactNode;
}) {
  const { w } = useWords();
  const { leave, back } = usePriorities();
  const link = useRef<HTMLAnchorElement>(null);
  /* Opening the card reads it. The mark stays for as long as the card does, or nobody would have seen it. */
  const [fresh] = useState(!!p.fresh);
  /* Back from a record: on the same line again, after the card has taken its first focus. */
  const here = back?.key === item.key && back.id === p.id;
  useEffect(() => {
    if (!here) return;
    const el = link.current;
    const box = el?.closest<HTMLElement>('.ln-scroll');
    if (!el || !box) return;
    el.focus({ preventScroll: true });
    /* Only the list may move. scrollIntoView would also push the sheet itself, which is still on its way up. */
    const y = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (y < 0 || y > box.clientHeight - el.offsetHeight)
      box.scrollTop += y - (box.clientHeight - el.offsetHeight) / 2;
  }, [here]);
  return (
    <li data-flip>
      <Link
        ref={link}
        href={p.href}
        prefetch={false}
        className="ln-go-line"
        onClick={() => leave?.(item, p)}
      >
        <span className="ln-face" aria-hidden>
          {face ?? <bdi>{initialsOf(p.name)}</bdi>}
        </span>
        <span className="ln-who">
          <span className="ln-who-is">
            <bdi>{p.name}</bdi>
            {fresh ? (
              <i className="ln-new" role="img" aria-label={w.fresh} />
            ) : null}
          </span>
          {p.handle ? (
            <span dir="ltr" className="ln-handle">
              {p.handle}
            </span>
          ) : null}
          {under ? <span>{under}</span> : null}
        </span>
        {end ? <span className="ln-end">{end}</span> : null}
        <ArrowRight size={16} className="dk-flip" aria-hidden />
        {words}
      </Link>
    </li>
  );
}

/**
 * The first few people come with the row. The rest is asked for in parts, and everything stays reachable from here: all of
 * them, one stretch of time, one day.
 */
function usePeople(
  item: Extract<Item, { people: Person[] }>,
  part: string,
  n: number,
  here: (p: Person) => boolean,
) {
  const { load, loaded } = usePriorities();
  const key = `${item.key}|${part}`;
  const [state, setState] = useState<'rest' | 'busy' | 'failed'>('rest');
  /* What was not opened when this card was. It stays marked while the card moves between its parts. */
  const [marks] = useState(
    () => new Set(item.people.flatMap((p) => (p.fresh ? [p.id] : []))),
  );
  const mine = item.people
    .filter(here)
    .map((p) => (marks.has(p.id) && !p.fresh ? { ...p, fresh: true } : p));
  const list = [...mine];
  const had = new Set(mine.map((p) => p.id));
  for (const p of loaded?.get(key) ?? [])
    if (!had.has(p.id) || list.some((x) => x.pinned && x.id === p.id)) {
      const at = list.findIndex((x) => x.id === p.id);
      if (at >= 0) list.splice(at, 1);
      had.add(p.id);
      list.push(p);
    }
  /* Always the longest wait first, wherever a page came from. */
  list.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const more = async () => {
    if (state === 'busy' || !load) return;
    setState('busy');
    const got = await load(
      item,
      part,
      list.filter((p) => !p.pinned).length,
    ).catch(() => false);
    if (!live.current) return;
    setState(got ? 'rest' : 'failed');
  };
  /* A part that did not come with the row at all is asked for at once. */
  const none = !list.length && n > 0;
  const asked = useRef('');
  useEffect(() => {
    if (!none || asked.current === key) return;
    asked.current = key;
    void more();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one question for one part
  }, [none, key]);
  return { list, n, left: Math.max(0, n - list.length), state, more };
}
type People = ReturnType<typeof usePeople>;

function List({
  of,
  head,
  children,
}: {
  of: People;
  /** Said once before the people it is true of. */
  head?: (p: Person, before: Person | undefined) => ReactNode;
  children: (p: Person) => ReactNode;
}) {
  const { t } = useLine();
  const { w } = useWords();
  const { list, left, state, more } = of;
  return (
    <>
      <ul
        className="ln-rows ln-lines-of"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          const links = [...e.currentTarget.querySelectorAll('a')];
          const to =
            links[
              links.indexOf(e.target as HTMLAnchorElement) +
                (e.key === 'ArrowDown' ? 1 : -1)
            ];
          if (!to) return;
          e.preventDefault();
          to.focus();
        }}
      >
        {list.map((p, k) => (
          <Fragment key={p.id}>
            {head?.(p, list[k - 1])}
            {children(p)}
          </Fragment>
        ))}
        {!list.length && state === 'busy'
          ? [46, 38, 52].map((x) => (
              <li key={x} className="ln-pick" data-bone aria-hidden>
                <i className="ln-hole" data-tile />
                <span className="ln-who">
                  <i className="ln-hole" style={{ inlineSize: `${x}%` }} />
                  <i className="ln-hole" style={{ inlineSize: `${x - 14}%` }} />
                </span>
              </li>
            ))
          : null}
      </ul>
      {state === 'failed' ? (
        <p className="ln-note" role="alert">
          <AlertTriangle size={18} aria-hidden />
          <span>{w.moreFailed}</span>
          <button type="button" className="ln-text" onClick={more}>
            {t.retry}
          </button>
        </p>
      ) : left && list.length ? (
        <button
          type="button"
          className="ln-second ln-more"
          data-flip
          data-busy={state === 'busy' || undefined}
          onClick={more}
        >
          <span>{t.more(Math.min(PAGE, left))}</span>
          {left > PAGE ? <span className="ln-soft">{w.of(left)}</span> : null}
        </button>
      ) : null}
    </>
  );
}

/**
 * What an owner does next is talk to the coach, somewhere else. The names and the waits go along as a message that is ready
 * to paste. Nothing is sent from here.
 */
function Remind({ item, part }: { item: Group; part?: Part }) {
  const { w, t, ago } = useWords();
  const { name } = usePriorities().plan.usePlace(item);
  const [done, setDone] = useState<boolean | null>(null);
  useEffect(() => {
    if (done === null) return;
    const id = setTimeout(() => setDone(null), 2400);
    return () => clearTimeout(id);
  }, [done]);
  const people = part?.people ?? item.people;
  const n = part?.n ?? item.n;
  const some = people.slice(0, NAMED);
  const what = t.short({ ...item, n, people });
  const text = [
    w.remind(name, part ? `${what}، ${part.says}` : what),
    ...some.map(
      (p) => `- ${p.name}${p.handle ? ` (${p.handle})` : ''}: ${ago(p.at)}`,
    ),
    ...(n > some.length ? [w.andMore(n - some.length)] : []),
  ].join('\n');
  return (
    <button
      type="button"
      className="ln-second ln-remind"
      data-done={done || undefined}
      data-hint={w.remindHint}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => setDone(true),
          () => setDone(false),
        )
      }
    >
      {done ? (
        <Check size={16} strokeWidth={3} aria-hidden />
      ) : (
        <Copy size={16} aria-hidden />
      )}
      <span role="status">
        {done === null
          ? w.remindCopy(n > some.length ? some.length : 0)
          : done
            ? w.copied
            : w.copyFailed}
      </span>
    </button>
  );
}

/** A part of a card's people: one stretch of waiting, or one day. */
type Part = { n: number; people: Person[]; says: string };
/** So many are named; the rest is a number. */
const NAMED = 8;

/** Which part the card shows, out of how many, and everybody again in one press. */
function Scope({
  part,
  of,
  onAll,
}: {
  part?: Part;
  of: number;
  onAll: () => void;
}) {
  const { w } = useWords();
  const { t } = useLine();
  if (!part) return null;
  return (
    <p className="ln-only" role="status" data-flip>
      <span>
        <b>{w.outOf(part.n, of)}</b>
        {part.says ? ` ${part.says}` : null}
      </span>
      <button type="button" className="ln-text" onClick={onAll}>
        {t.showAll}
      </button>
    </p>
  );
}

/** All of them on their own page, and the oldest one at once. */
function Foot({
  item,
  first,
  part,
}: {
  item: Item;
  part?: Part;
  first?: Pick<Person, 'id' | 'name' | 'href'>;
}) {
  const { w } = useWords();
  const { hrefOf, leave } = usePriorities();
  const { t } = useLine();
  const n = countOf(item);
  return (
    <div className="ln-commit-row" data-flip>
      {n > 1 ? (
        <Link
          href={hrefOf(item)}
          prefetch={false}
          className="ln-text ln-open ln-own"
        >
          {t.goTo[item.kind]}
        </Link>
      ) : null}
      {item.hands === 'coach' &&
      n > 1 &&
      'people' in item &&
      item.kind !== 'smaller' ? (
        <Remind item={item as Group} part={part} />
      ) : null}
      {first ? (
        <Link
          href={first.href}
          prefetch={false}
          className="ln-go"
          onClick={() => leave?.(item, first)}
        >
          <span>
            {n > 1
              ? w.openFirst[item.kind === 'ending' ? 'next' : 'old']
              : w.open}
          </span>
        </Link>
      ) : null}
    </div>
  );
}

type Group = Extract<Item, { kind: WorkKind }>;
const all = () => true;

/** One half of a first plan, under its own heading. */
function Half({ out, name }: { out: boolean; name: string }) {
  const { w } = useWords();
  return (
    <span className="ln-half" data-out={out || undefined}>
      {out ? (
        <Check size={16} strokeWidth={3} aria-hidden />
      ) : (
        <span aria-hidden>{w.not}</span>
      )}
      <span className="sr-only">
        {name}: {out ? w.out : w.not}
      </span>
    </span>
  );
}

/** Which half is missing is read down a column, not out of sentences. */
function Plans({ item }: { item: Group }) {
  const people = usePeople(item, 'all', item.n, all);
  const { w, ago } = useWords();
  return (
    <Frame foot={<Foot item={item} first={item.people[0]} />}>
      <Settled item={item} />
      <div className="ln-plan-head" aria-hidden data-flip>
        <span>{w.halves.workout}</span>
        <span>{w.halves.nutrition}</span>
      </div>
      <List of={people}>
        {(p) => (
          <Line
            item={item}
            p={p}
            under={
              <>
                {w.since(ago(p.at))}
                {item.hands === 'you' ? ` · ${w.noCoach}` : null}
              </>
            }
            end={
              <span className="ln-halves">
                <Half out={p.missing === 'nutrition'} name={w.halves.workout} />
                <Half out={p.missing === 'workout'} name={w.halves.nutrition} />
              </span>
            }
          />
        )}
      </List>
    </Frame>
  );
}

/** The client's own words lead; everything else is who and since when. */
function Swaps({ item }: { item: Group }) {
  const people = usePeople(item, 'all', item.n, all);
  const { w, ago } = useWords();
  return (
    <Frame foot={<Foot item={item} first={item.people[0]} />}>
      <Settled item={item} />
      <List of={people}>
        {(p) => (
          <Line
            item={item}
            p={p}
            under={item.hands === 'you' ? w.noCoach : null}
            end={<bdi>{ago(p.at)}</bdi>}
            words={
              <q className="ln-quote">
                {p.food ? <b>{w.insteadOf(p.food)}</b> : null}
                <span dir="auto">{p.says}</span>
              </q>
            }
          />
        )}
      </List>
    </Frame>
  );
}

function Work({ item }: { item: Group }) {
  const { w, locale, ago, now } = useWords();
  const day = (at: number | null) => (at === null ? '' : dayText(at, locale));
  const [zone, setZone] = useState<number | null>(null);
  const n = zone === null ? item.n : zoneCount(item.spread ?? [], zone);
  const people = usePeople(
    item,
    zone === null ? 'all' : `z${zone}`,
    n,
    (p) => zone === null || zoneOf((now - (p.at ?? now)) / DAY) === zone,
  );
  const part =
    zone === null
      ? undefined
      : { n, people: people.list, says: w.waited[zone]! };
  return (
    <Frame foot={<Foot item={item} first={people.list[0]} part={part} />}>
      <Settled item={item} />
      {item.kind === 'unsent' ? (
        <p className="ln-says" data-flip>
          {w.unsentWhy}
        </p>
      ) : null}
      {item.kind === 'checkin' && item.spread && item.n >= 5 ? (
        <Spread of={item.spread} zone={zone} onZone={setZone} />
      ) : null}
      <Scope part={part} of={item.n} onAll={() => setZone(null)} />
      <List key={zone ?? 'all'} of={people}>
        {(p) => (
          <Line
            item={item}
            p={p}
            under={
              item.kind === 'checkin'
                ? item.hands === 'you'
                  ? `${w.sent(day(p.at))} · ${w.noCoach}`
                  : w.sent(day(p.at))
                : item.kind === 'unsent'
                  ? (p.coach ?? w.noCoach)
                  : p.pack
            }
            end={
              <>
                <bdi>{item.kind === 'ended' ? day(p.at) : ago(p.at)}</bdi>
                {item.kind === 'unsent' && p.at !== null ? (
                  <span>{w.due(day(p.at))}</span>
                ) : null}
              </>
            }
          />
        )}
      </List>
    </Frame>
  );
}

/** Registrations and late payments: read here, settled on their own pages. */
function Money({
  item,
}: {
  item: Extract<Item, { kind: 'registration' | 'overdue' }>;
}) {
  const { t, locale, now } = useWords();
  const people = usePeople(
    {
      ...item,
      people: item.rows.map((r) => personOf(r, now)),
    } as unknown as Group,
    'all',
    countOf(item),
    all,
  );
  const owed = item.kind === 'overdue' && countOf(item) > 1 ? item.owed : null;
  return (
    <Frame foot={<Foot item={item} first={people.list[0]} />}>
      <Settled item={item} />
      {owed?.length ? (
        <section className="ln-owed" data-flip>
          <h3>{t.owed}</h3>
          <p>
            {owed.map((x) => (
              <bdi key={x.currency}>
                {moneyText(x.minor, x.currency, locale)}
              </bdi>
            ))}
          </p>
        </section>
      ) : null}
      <List of={people}>
        {(p) => {
          const days = Math.max(0, (now - (p.at ?? now)) / DAY);
          return (
            <Line
              item={item}
              p={p}
              under={<bdi>{p.pack}</bdi>}
              end={
                <>
                  {p.currency && p.minor ? (
                    <bdi>{moneyText(p.minor, p.currency, locale)}</bdi>
                  ) : null}
                  <span
                    data-old={
                      (item.kind === 'overdue' && days >= 30) || undefined
                    }
                  >
                    {item.kind === 'overdue'
                      ? t.late(Math.max(1, Math.floor(days)))
                      : days < 1
                        ? t.justIn
                        : t.waiting(t.waited(days))}
                  </span>
                </>
              }
            />
          );
        }}
      </List>
    </Frame>
  );
}

/** The week that comes, on the same side of now as on the board. A day that is pressed shows its people. */
function Ending({ item }: { item: Extract<Item, { kind: 'ending' }> }) {
  const { w, locale, now, left } = useWords();
  const [day, setDay] = useState<string | null>(null);
  const hot = item.days.filter((d) => d.urgent);
  const soon = hot.reduce((n, d) => n + d.n, 0);
  const most = Math.max(1, ...item.days.map((d) => d.n));
  const short = new Intl.DateTimeFormat(tag(locale), {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const n = day ? (item.days.find((d) => d.day === day)?.n ?? 0) : item.n;
  const people = usePeople(
    item,
    day ? `d${day}` : 'all',
    n,
    (p) => !day || (p.at !== null && cairoDay(p.at) === day),
  );
  return (
    <Frame foot={<Foot item={item} first={people.list[0]} />}>
      <Settled item={item} />
      <div
        className="ln-week"
        dir="ltr"
        role="group"
        aria-label={w.endsPick}
        style={{ '--hot': hot.length } as CSSProperties}
        data-flip
      >
        {hot.length ? (
          <p data-none={!soon || undefined}>
            <span dir={locale === 'ar' ? 'rtl' : 'ltr'}>
              <Urgent>{w.hotN(soon)}</Urgent>
            </span>
          </p>
        ) : null}
        {item.days.map((d, k) => (
          <button
            key={d.day}
            type="button"
            aria-pressed={d.day === day}
            aria-label={`${dayText(Date.parse(d.day), locale)}: ${d.n}`}
            disabled={!d.n}
            data-hot={d.urgent || undefined}
            style={
              {
                gridColumn: k + 1,
                '--k': k,
                '--d': Math.sqrt(d.n / most),
              } as CSSProperties
            }
            onClick={() => setDay(d.day === day ? null : d.day)}
          >
            <b>{d.n || ''}</b>
            <i />
            <small dir="auto">
              {d.left === 0 ? w.today : short.format(Date.parse(d.day))}
            </small>
          </button>
        ))}
      </div>
      <Scope
        part={
          day
            ? {
                n,
                people: people.list,
                says: '',
              }
            : undefined
        }
        of={item.n}
        onAll={() => setDay(null)}
      />
      <List
        key={day ?? 'all'}
        of={people}
        head={(p, before) => {
          if (p.at === null) return null;
          if (before?.at && cairoDay(before.at) === cairoDay(p.at)) return null;
          const to = w.left(left(p.at));
          return (
            <li className="ln-day-of" data-flip>
              {isUrgent(new Date(p.at).toISOString(), now) ? (
                <Urgent>{to}</Urgent>
              ) : (
                <span>{to}</span>
              )}
              <span>{w.endsOn(dayText(p.at, locale))}</span>
            </li>
          );
        }}
      >
        {(p) => <Line item={item} p={p} under={<bdi>{p.pack}</bdi>} />}
      </List>
    </Frame>
  );
}

/** Somebody settled the one they came from: said where they stand now. */
function Settled({ item }: { item: Item }) {
  const { w } = useWords();
  const { back } = usePriorities();
  if (back?.key !== item.key || !back.settled) return null;
  return (
    <p className="ln-note ln-well" role="status">
      <CircleCheck size={18} aria-hidden />
      <span>{w.settled(back.settled, item.kind)}</span>
    </p>
  );
}

export function WorkCard({ item }: { item: Item }) {
  if (item.kind === 'registration' || item.kind === 'overdue')
    return <Money item={item} />;
  if (item.kind === 'ending') return <Ending item={item} />;
  if (item.kind === 'plan') return <Plans item={item as Group} />;
  if (item.kind === 'swap') return <Swaps item={item as Group} />;
  if (
    item.kind === 'checkin' ||
    item.kind === 'unsent' ||
    item.kind === 'ended'
  )
    return <Work item={item as Group} />;
  return null;
}
