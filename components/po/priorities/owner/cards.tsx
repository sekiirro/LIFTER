'use client';

/**
 * What opens for a workspace owner. Each kind answers the owner's question about it: who has waited, what is missing, what
 * was asked, when it ends. Nothing is settled here; every line opens its exact record.
 */
import { ArrowRight, Check, Circle, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  Fragment,
  useContext,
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
import { countOf, DAY, type Item, type Person } from '../model';
import { cairoDay, dayText, tag } from '../parts';
import { useLine } from '../use';
import { ownerWords } from './words';

/** Round 1 only: three treatments of what is inside the new cards. */
export const TreatmentContext = createContext<'a' | 'b' | 'c'>('a');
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
  below,
  track,
}: {
  item: Item;
  p: Pick<Person, 'id' | 'name' | 'handle' | 'href'> & { fresh?: boolean };
  face?: ReactNode;
  under?: ReactNode;
  end?: ReactNode;
  below?: ReactNode;
  /** Round 1, treatment b: this person's own stretch of the board's line. */
  track?: ReactNode;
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
          {below}
        </span>
        <span className="ln-end">{end}</span>
        <ArrowRight size={16} className="dk-flip" aria-hidden />
        {track}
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

/**
 * Whether one person was forgotten or the whole pile is old: everybody, cut where the board's own dates are. It is what an
 * owner needs before calling a coach.
 */
function Ages({ of }: { of: readonly number[] }) {
  const { w } = useWords();
  const all = of.reduce((a, b) => a + b, 0);
  if (all < 5) return null;
  return (
    <ul className="ln-ages" data-flip>
      {of.map((n, k) =>
        n ? (
          <li key={k} data-k={k} style={{ '--n': n } as CSSProperties}>
            <b>{n.toLocaleString('en')}</b>
            {/* The strip runs left to right like time; its words read as their language does. */}
            <span dir="auto">{w.ages[k]}</span>
          </li>
        ) : null,
      )}
    </ul>
  );
}

function Half({ out, children }: { out: boolean; children: ReactNode }) {
  const { w } = useWords();
  return (
    <span className="ln-half" data-out={out || undefined}>
      {out ? (
        <Check size={13} strokeWidth={3} aria-hidden />
      ) : (
        <Circle size={11} strokeWidth={3} aria-hidden />
      )}
      {children}
      <span className={out ? 'sr-only' : undefined}>{out ? w.out : w.not}</span>
    </span>
  );
}

function Work({ item }: { item: Extract<Item, { people: Person[] }> }) {
  const { w, locale, ago, now } = useWords();
  const look = useContext(TreatmentContext);
  const day = (at: number | null) => (at === null ? '' : dayText(at, locale));
  const band = (p: Person) => {
    const d = (now - (p.at ?? now)) / DAY;
    return d >= 7 ? 0 : d >= 3 ? 1 : d >= 1 ? 2 : 3;
  };
  return (
    <Frame foot={<Foot item={item} first={item.people[0]} />}>
      <Settled item={item} />
      {item.kind === 'unsent' ? (
        <p className="ln-says" data-flip>
          {w.unsentWhy}
        </p>
      ) : null}
      {look === 'a' && 'ages' in item && item.ages ? (
        <Ages of={item.ages} />
      ) : null}
      <List
        of={
          look === 'c' && item.kind === 'plan'
            ? [...item.people].sort((x, y) =>
                (x.missing ?? '').localeCompare(y.missing ?? ''),
              )
            : item.people
        }
        n={item.n}
        head={
          look !== 'c'
            ? undefined
            : (p, before) => {
                const by = (x: Person) =>
                  item.kind === 'plan' ? x.missing : band(x);
                if (before && by(before) === by(p)) return null;
                const n =
                  item.kind === 'checkin' && item.ages
                    ? item.ages[band(p)]
                    : item.people.filter((x) => by(x) === by(p)).length;
                return (
                  <li className="ln-day-of" data-flip>
                    <span>
                      {item.kind === 'plan'
                        ? w.missing[p.missing ?? 'both']
                        : w.ages[band(p)]}
                    </span>
                    <span>{n.toLocaleString('en')}</span>
                  </li>
                );
              }
        }
      >
        {(p) => (
          <Line
            item={item}
            p={p}
            under={
              item.kind === 'checkin' ? (
                w.sent(day(p.at))
              ) : item.kind === 'plan' ? (
                <span className="ln-halves">
                  <Half out={p.missing === 'nutrition'}>
                    {w.halves.workout}
                  </Half>
                  <Half out={p.missing === 'workout'}>
                    {w.halves.nutrition}
                  </Half>
                </span>
              ) : item.kind === 'swap' ? (
                (p.food ?? w.asked(day(p.at)))
              ) : item.kind === 'unsent' ? (
                (p.coach ?? w.noCoach)
              ) : (
                p.pack
              )
            }
            track={
              look === 'b' && p.at !== null ? (
                <span className="ln-own" dir="ltr" aria-hidden>
                  <i
                    style={{
                      inlineSize: `${Math.max(2, 100 * Math.sqrt(Math.min(30, (now - p.at) / DAY) / 30))}%`,
                    }}
                  />
                </span>
              ) : null
            }
            below={
              item.kind === 'swap' && p.says ? (
                <q className="ln-quote" dir="auto">
                  {p.says}
                </q>
              ) : null
            }
            end={
              <>
                <bdi>{item.kind === 'ended' ? day(p.at) : ago(p.at)}</bdi>
                {item.hands === 'you' &&
                (item.kind === 'checkin' ||
                  item.kind === 'plan' ||
                  item.kind === 'swap') ? (
                  <span>{w.noCoach}</span>
                ) : item.kind === 'unsent' && p.at !== null && p.at <= now ? (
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
  const look = useContext(TreatmentContext);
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
      {look === 'a' ? (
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
      ) : null}
      <List
        key={day ?? 'all'}
        of={people}
        n={n}
        head={(p, before) => {
          if (p.at === null || look === 'b') return null;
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
        {(p) => (
          <Line
            item={item}
            p={p}
            under={<bdi>{p.pack}</bdi>}
            end={
              look === 'b' && p.at !== null ? (
                <bdi>{w.left(left(p.at))}</bdi>
              ) : null
            }
            track={
              look === 'b' && p.at !== null ? (
                <span className="ln-own" data-to dir="ltr" aria-hidden>
                  <b
                    data-hot={
                      isUrgent(new Date(p.at).toISOString(), now) || undefined
                    }
                    style={{
                      insetInlineStart: `${((left(p.at) + 0.5) / 7) * 100}%`,
                    }}
                  />
                </span>
              ) : null
            }
          />
        )}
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
  if (
    item.kind === 'checkin' ||
    item.kind === 'plan' ||
    item.kind === 'swap' ||
    item.kind === 'unsent' ||
    item.kind === 'ended'
  )
    return <Work item={item as Extract<Item, { people: Person[] }>} />;
  return null;
}
