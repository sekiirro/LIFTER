'use client';

/** Under the drawing: why the month differs from the last one, or the payments behind a piece. */
import { CircleAlert, HandCoins, TrendingUp } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { byPack, sumsOf, type Money, type Pay } from '../model';
import { amount, whole, type Words } from '../words';
import { Sign } from './bits';

type Props = { w: Words; money: Money };

/** Why this month is more or less than the last one: both months, their difference, and what each package did to it. */
export function Changed({ w, money }: Props) {
  const { t, monthName } = w;
  const { month } = money;
  const { list, net } = useMemo(() => {
    const was = month.before?.packs ?? {};
    return {
      net: sumsOf(month).net,
      list: byPack(month)
        .map((p) => ({ ...p, by: p.sums.net - (was[p.id] ?? 0) }))
        .sort((a, b) => b.by - a.by),
    };
  }, [month]);
  const { before } = month;
  if (!before)
    return (
      <section className="mn-in">
        <Sign icon={TrendingUp}>{t.firstMonth}</Sign>
      </section>
    );
  /* Both sides on one scale; zero stands where the longest of each side just fits. */
  const up = Math.max(0, ...list.map((p) => p.by));
  const down = Math.max(0, ...list.map((p) => -p.by));
  const span = up + down || 1;
  const by = net - before.total;
  const now = monthName(month.month);
  const was = monthName(before.month);
  const signed = (n: number) =>
    `${n > 0 ? '+' : n < 0 ? '−' : ''}${whole(Math.abs(n))}`;
  return (
    <section className="mn-in mn-why">
      <div>
        <Sign icon={TrendingUp}>{t.why(by >= 0, was)}</Sign>
        <dl>
          <div>
            <dt>
              {month.upTo < month.length
                ? t.soFar(month.upTo, now)
                : t.whole30(now)}
            </dt>
            <dd dir="ltr">{whole(net)}</dd>
          </div>
          <div>
            <dt>{t.whole30(was)}</dt>
            <dd dir="ltr">{whole(before.total)}</dd>
          </div>
          <div data-diff>
            <dt>{t.diff}</dt>
            <dd dir="ltr">{signed(by)}</dd>
          </div>
        </dl>
      </div>
      <ul
        className="mn-diff"
        style={
          {
            '--zero': Math.max(0.04, Math.min(0.96, down / span)),
          } as CSSProperties
        }
      >
        {list.map((p) => (
          <li
            key={p.id}
            data-less={p.by < 0 || undefined}
            style={{ '--v': Math.abs(p.by) / span } as CSSProperties}
          >
            <span>
              <bdi>{p.name}</bdi>
            </span>
            <span className="mn-track" aria-hidden>
              <i />
            </span>
            <b dir="ltr">{signed(p.by)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type ReadRecords = (
  gym: string,
  month: string,
  keep: { day?: number; pack?: string },
) => Promise<Pay[] | null>;

/** The payments behind a piece. An answer for a piece somebody has already left is dropped. */
function useRecords(
  read: ReadRecords,
  gym: string,
  month: string,
  cut: 'packs' | 'days',
  at: string,
) {
  const key = `${gym}|${month}|${cut}|${at}`;
  const [got, setGot] = useState<{ key: string; list: Pay[] | null } | null>(
    null,
  );
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let here = true;
    void read(
      gym,
      month,
      cut === 'days' ? { day: Number(at) } : { pack: at },
    ).then((list) => {
      if (here) setGot({ key, list });
    });
    return () => {
      here = false;
    };
  }, [read, gym, month, cut, at, key, turn]);
  return {
    list: got?.key === key ? got.list : undefined,
    again: () => {
      setGot(null);
      setTurn((n) => n + 1);
    },
  };
}

const SHOWN = 6;
export function Records({
  w,
  money,
  read,
  cut,
  at,
  best,
  open,
  setOpen,
}: Props & {
  read: ReadRecords;
  cut: 'packs' | 'days';
  at: string;
  best: boolean;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const { t, weekday, date } = w;
  const { month } = money;
  const { list, again } = useRecords(read, money.gym, month.month, cut, at);
  const self = useRef<HTMLElement>(null);
  const day = cut === 'days' ? Number(at) : null;
  const iso = (d: number) => `${month.month}-${String(d).padStart(2, '0')}`;
  const name = useMemo(
    () => new Map(month.packs.map((p) => [p.id, p.name])),
    [month],
  );
  const backs = month.backs.filter((b) =>
    day ? b.day === day : b.pack === at,
  );
  const s = sumsOf(month, day ? { day } : { pack: at });
  const title = day ? weekday(iso(day)) : name.get(at);
  /* The newest first for a package; a day keeps the order things came in. */
  const shown = useMemo(() => {
    const all = list ? (day ? list : list.slice().reverse()) : [];
    const first = all.slice(0, SHOWN - backs.length);
    /* Somebody came back to a payment that isn't among the first ones: it is still there. */
    const asked = open ? all.find((p) => p.id === open) : undefined;
    return asked && !first.includes(asked)
      ? [asked, ...first.slice(0, -1)]
      : first;
  }, [list, day, backs.length, open]);
  return (
    <section
      className="mn-in"
      ref={self}
      tabIndex={-1}
      data-tour="wo-reports-table"
    >
      <header className="mn-in-h">
        <Sign icon={HandCoins} n={list?.length}>
          {best ? <em>{day ? t.best : t.most}</em> : null}
          <bdi>{title}</bdi>
        </Sign>
        <p>
          {t.netHead} <b>{amount(s.net)}</b>
        </p>
      </header>
      {list === null ? (
        <div className="mn-fail" role="alert">
          <CircleAlert size={20} aria-hidden />
          <p>
            <b>{t.noList}</b>
            <span>{t.noListSay}</span>
          </p>
          <button
            type="button"
            className="mn-do"
            onClick={() => {
              /* The button goes away; somebody on the keyboard stays with the list. */
              self.current?.focus({ preventScroll: true });
              again();
            }}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <ul className="mn-pays" aria-busy={list === undefined}>
          {list === undefined
            ? Array.from({ length: SHOWN }, (_, i) => (
                <li key={i} className="mn-wait" aria-hidden />
              ))
            : null}
          {list
            ? backs.map((b) => (
                <li key={b.id} data-back>
                  <span className="mn-who">
                    <b>
                      <bdi>{b.client}</bdi>
                    </b>
                    <small>{t.back}</small>
                  </span>
                  <span className="mn-split" dir="ltr">
                    <b>−{whole(b.minor)}</b>
                  </span>
                </li>
              ))
            : null}
          {shown.map((p) => (
            <Row
              key={p.id}
              w={w}
              p={p}
              sub={day ? name.get(p.pack)! : date(iso(p.day))}
              month={month.month}
              open={open === p.id}
              toggle={() => setOpen(open === p.id ? null : p.id)}
            />
          ))}
        </ul>
      )}
      {list && list.length > SHOWN ? (
        <button type="button" className="mn-link">
          {t.all(whole(list.length * 100))}
        </button>
      ) : null}
    </section>
  );
}

/** One payment. Opened, it shows the same cut the month has. */
function Row({
  w,
  p,
  sub,
  month,
  open,
  toggle,
}: {
  w: Words;
  p: Pay;
  sub: string;
  month: string;
  open: boolean;
  toggle: () => void;
}) {
  const { t, date, monthName, to } = w;
  const on = date(`${month}-${String(p.day).padStart(2, '0')}`);
  return (
    <li
      data-open={open || undefined}
      style={{ '--fee': p.fee / p.minor } as CSSProperties}
    >
      <button type="button" aria-expanded={open} onClick={toggle}>
        <span className="mn-who">
          <b>
            <bdi>{p.client}</bdi>
          </b>
          <small>
            <bdi>{sub}</bdi>
            {p.received ? <span>{t.received(date(p.received))}</span> : null}
          </small>
        </span>
        <span className="mn-split" dir="ltr">
          <b>{whole(p.minor)}</b>
          <i aria-hidden />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            className="mn-slip"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={GYM_SETTLE}
          >
            <div>
              <div className="mn-slip-bar" aria-hidden>
                <i data-k="gym" />
                <i data-k="fee" />
              </div>
              <div className="mn-slip-cut">
                <p>
                  <span>{t.gymHead}</span>
                  <b>{amount(p.minor - p.fee)}</b>
                </p>
                <p>
                  <span>{t.fee}</span>
                  <b>{amount(p.fee)}</b>
                </p>
              </div>
              <dl>
                <div>
                  <dt>{t.recorded}</dt>
                  <dd>{on}</dd>
                </div>
                <div>
                  <dt>{t.arrived}</dt>
                  <dd>{p.received ? date(p.received) : t.sameDay}</dd>
                </div>
                {p.part ? (
                  <div>
                    <dt aria-hidden />
                    <dd>{t.part(...p.part)}</dd>
                  </div>
                ) : null}
              </dl>
              {p.received ? (
                <p className="mn-slip-say">{t.counts(monthName(month))}</p>
              ) : null}
              <nav>
                <Link
                  className="mn-link"
                  href={to(`/payments/${p.id}`)}
                  prefetch={false}
                >
                  {t.openPay}
                </Link>
                <Link
                  className="mn-link"
                  href={to(`/clients/${p.id}`)}
                  prefetch={false}
                >
                  {t.openClient}
                </Link>
              </nav>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}
