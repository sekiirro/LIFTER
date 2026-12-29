'use client';

/**
 * What opens for a workspace owner. Each kind answers the owner's question about it: who has waited, what is missing, what
 * was asked, when it ends. Nothing is settled here; every line opens its exact record.
 */
import { ArrowRight, Check, Circle, CircleCheck } from 'lucide-react';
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
import { countOf, DAY, type Item, type Person, type WorkKind } from '../model';
import { cairoDay, dayText, tag } from '../parts';
import { useLine } from '../use';
import { Spread, zoneCount, zoneOf } from './Spread';
import { ownerWords } from './words';

const SHOWN = 8;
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
          <bdi>
            {p.name}
            {p.fresh ? (
              <i className="ln-new" role="img" aria-label={w.fresh} />
            ) : null}
          </bdi>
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

function List<T extends { id: string }>({
  of,
  n,
  head,
  children,
}: {
  of: readonly T[];
  n: number;
  /** Said once before the people it is true of. */
  head?: (p: T, before: T | undefined) => ReactNode;
  children: (p: T) => ReactNode;
}) {
  const { t } = useLine();
  const { back } = usePriorities();
  const [all, setAll] = useState(
    () => of.findIndex((p) => p.id === back?.id) >= SHOWN,
  );
  const shown = all || of.length <= SHOWN + 1 ? of : of.slice(0, SHOWN);
  return (
    <>
      <ul className="ln-rows ln-lines-of">
        {shown.map((p, k) => (
          <Fragment key={p.id}>
            {head?.(p, shown[k - 1])}
            {children(p)}
          </Fragment>
        ))}
      </ul>
      {shown.length < of.length || all ? (
        <button
          type="button"
          className="ln-text ln-more"
          data-flip
          onClick={() => setAll(!all)}
        >
          {all ? t.fewer : t.more(of.length - shown.length)}
        </button>
      ) : null}
      {n > of.length && (all || shown.length === of.length) ? (
        <p className="ln-soft" data-flip>
          {t.firstOf(of.length, n)}
        </p>
      ) : null}
    </>
  );
}

/** All of them on their own page, and the oldest one at once. */
function Foot({
  item,
  first,
}: {
  item: Item;
  first?: Pick<Person, 'id' | 'name' | 'href'>;
}) {
  const { w } = useWords();
  const { hrefOf, leave } = usePriorities();
  const { t } = useLine();
  const n = countOf(item);
  return (
    <div className="ln-commit-row" data-flip>
      {n > 1 ? (
        <Link href={hrefOf(item)} prefetch={false} className="ln-text ln-open">
          {n > SHOWN ? w.whole(n) : t.goTo[item.kind]}
        </Link>
      ) : (
        <span />
      )}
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

/** One half of a first plan, under its own heading. */
function Half({ out, name }: { out: boolean; name: string }) {
  const { w } = useWords();
  return (
    <span className="ln-half" data-out={out || undefined}>
      {out ? (
        <Check size={16} strokeWidth={3} aria-hidden />
      ) : (
        <Circle size={14} strokeWidth={2.5} aria-hidden />
      )}
      <span className="sr-only">
        {name}: {out ? w.out : w.not}
      </span>
    </span>
  );
}

/** Which half is missing is read down a column, not out of sentences. */
function Plans({ item }: { item: Group }) {
  const { w, ago } = useWords();
  return (
    <Frame foot={<Foot item={item} first={item.people[0]} />}>
      <Settled item={item} />
      <div className="ln-plan-head" aria-hidden data-flip>
        <span>{w.halves.workout}</span>
        <span>{w.halves.nutrition}</span>
      </div>
      <List of={item.people} n={item.n}>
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
  const { w, ago } = useWords();
  return (
    <Frame foot={<Foot item={item} first={item.people[0]} />}>
      <Settled item={item} />
      <List of={item.people} n={item.n}>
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
  const people =
    zone === null
      ? item.people
      : item.people.filter((p) => zoneOf((now - (p.at ?? now)) / DAY) === zone);
  const n = zone === null ? item.n : zoneCount(item.spread ?? [], zone);
  return (
    <Frame foot={<Foot item={item} first={people[0]} />}>
      <Settled item={item} />
      {item.kind === 'unsent' ? (
        <p className="ln-says" data-flip>
          {w.unsentWhy}
        </p>
      ) : null}
      {item.kind === 'checkin' && item.spread && item.n >= 5 ? (
        <Spread of={item.spread} zone={zone} onZone={setZone} />
      ) : null}
      <List key={zone ?? 'all'} of={people} n={n}>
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
  const { t, locale } = useWords();
  const rows = [...item.rows].sort((a, b) => b.days - a.days);
  const owed = item.kind === 'overdue' && countOf(item) > 1 ? item.owed : null;
  return (
    <Frame
      foot={
        <Foot
          item={item}
          first={rows[0] && { ...rows[0], href: rows[0].href ?? '' }}
        />
      }
    >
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
      <List of={rows} n={countOf(item)}>
        {(r) => (
          <Line
            item={item}
            p={{ id: r.id, name: r.name, handle: r.handle, href: r.href ?? '' }}
            under={<bdi>{r.detail}</bdi>}
            end={
              <>
                <bdi>{moneyText(r.minor, r.currency, locale)}</bdi>
                <span
                  data-old={
                    (item.kind === 'overdue' && r.days >= 30) || undefined
                  }
                >
                  {item.kind === 'overdue'
                    ? t.late(Math.max(1, Math.floor(r.days)))
                    : r.days < 1
                      ? t.justIn
                      : t.waiting(t.waited(r.days))}
                </span>
              </>
            }
          />
        )}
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
  const people = item.people.filter(
    (p) => !day || (p.at !== null && cairoDay(p.at) === day),
  );
  const n = day ? (item.days.find((d) => d.day === day)?.n ?? 0) : item.n;
  return (
    <Frame foot={<Foot item={item} first={people[0]} />}>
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
      <List
        key={day ?? 'all'}
        of={people}
        n={n}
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
      <bdi>{w.settled(back.settled)}</bdi>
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
