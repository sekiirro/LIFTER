'use client';

/** Under the drawing: what changed since last month, the payments behind a piece, and who is late. */
import { CircleAlert, Clock3, HandCoins, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useMemo, type CSSProperties } from 'react';
import { byPack, sumsOf, type Money } from '../model';
import { records } from '../sample';
import { amount, whole, type Words } from '../words';
import { Sign } from './bits';

type Props = { w: Words; money: Money };

/** Why this month is more or less than the last one: each package's difference, on one scale. */
export function Changed({ w, money }: Props) {
  const { t, monthName } = w;
  const { month } = money;
  const list = useMemo(() => {
    const was = month.before?.packs ?? {};
    return byPack(month)
      .map((p) => ({ ...p, by: p.sums.net - (was[p.id] ?? 0), was: was[p.id] ?? 0 }))
      .sort((a, b) => b.by - a.by);
  }, [month]);
  if (!month.before) return null;
  const most = Math.max(...list.map((p) => Math.abs(p.by)), 1);
  return (
    <section className="mn-in">
      <Sign icon={TrendingUp}>{t.why(monthName(month.before.month))}</Sign>
      <ul className="mn-diff">
        {list.map((p) => (
          <li key={p.id} data-less={p.by < 0 || undefined} style={{ '--v': Math.abs(p.by) / most } as CSSProperties}>
            <span>
              <bdi>{p.name}</bdi>
            </span>
            <span className="mn-track" aria-hidden>
              <i />
            </span>
            <b dir="ltr">
              {p.by > 0 ? '+' : p.by < 0 ? '−' : ''}
              {whole(Math.abs(p.by))}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Records({ w, money, cut, at, best }: Props & { cut: 'packs' | 'days'; at: string; best: boolean }) {
  const { t, weekday, date } = w;
  const { month } = money;
  const keep = useMemo(() => (cut === 'days' ? { day: Number(at) } : { pack: at }), [cut, at]);
  const list = useMemo(() => {
    const all = records(money.gym, keep);
    return cut === 'days' ? all : all.slice().reverse();
  }, [money.gym, keep, cut]);
  const iso = (d: number) => `${month.month}-${String(d).padStart(2, '0')}`;
  const name = useMemo(() => new Map(month.packs.map((p) => [p.id, p.name])), [month]);
  const backs = month.backs.filter((b) => (keep.day ? b.day === keep.day : b.pack === keep.pack));
  const s = sumsOf(month, keep);
  const title = cut === 'days' ? weekday(iso(Number(at))) : name.get(at);
  return (
    <section className="mn-in" data-tour="wo-reports-table">
      <header className="mn-in-h">
        <Sign icon={HandCoins} n={list.length}>
          {best ? <em>{cut === 'days' ? t.best : t.most}</em> : null}
          <bdi>{title}</bdi>
        </Sign>
        <p>
          {t.netHead} <b>{amount(s.net)}</b>
        </p>
      </header>
      <ul className="mn-pays" key={at}>
        {backs.map((b) => (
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
        ))}
        {list.slice(0, 6 - backs.length).map((p) => (
          <li key={p.id}>
            <span className="mn-who">
              <b>
                <bdi>{p.client}</bdi>
              </b>
              <small>
                <bdi>{cut === 'days' ? name.get(p.pack) : date(iso(p.day))}</bdi>
                {p.received ? <span>{t.received(date(p.received))}</span> : null}
              </small>
            </span>
            <span className="mn-split" dir="ltr" title={`${t.toGym} ${whole(p.minor - p.fee)}, ${t.toLifter} ${whole(p.fee)}`}>
              <b>{whole(p.minor)}</b>
              <i style={{ '--fee': `${(p.fee / p.minor) * 100}%` } as CSSProperties} aria-hidden />
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="mn-link">
        {t.all(whole(list.length * 100))}
      </button>
    </section>
  );
}

export function Late({ w, money }: Props) {
  const { t, to } = w;
  const { late } = money.open;
  return (
    <section className="mn-out">
      <h2 className="mn-late-h">
        <CircleAlert size={19} strokeWidth={2.2} aria-hidden />
        <span>
          {t.lateHead} <b>{late.count}</b>
        </span>
      </h2>
      <ul className="mn-owed">
        {late.list.slice(0, 3).map((o) => (
          <li key={o.id}>
            <span className="mn-who">
              <b>
                <bdi>{o.client}</bdi>
              </b>
              <small>
                <em>
                  <Clock3 size={13} strokeWidth={2.4} aria-hidden />
                  {t.lateBy(o.late)}
                </em>
              </small>
            </span>
            <span className="mn-sum" dir="ltr">
              <b>{whole(o.minor)}</b> <small>EGP</small>
            </span>
            <Link href={to(`/payments?open=${o.id}`)} prefetch={false}>
              {t.record}
            </Link>
          </li>
        ))}
      </ul>
      <Link className="mn-link" href={to('/payments')} prefetch={false}>
        {t.openAll}
      </Link>
    </section>
  );
}
