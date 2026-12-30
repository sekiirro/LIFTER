'use client';

/**
 * What hasn't come in. The whole of it is one bar, and its three parts are also the way to the people in them: late is solid,
 * because its day has come; what is coming gets paler the further away it is; what nobody gave a day is only an outline.
 */
import {
  ArrowUpLeft,
  CalendarOff,
  Check,
  Clock3,
  Hourglass,
} from 'lucide-react';
import Link from 'next/link';
import {
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  openOthers,
  openTotal,
  type Money,
  type Open,
  type OpenKind,
  type Others,
  type Owed,
} from '../model';
import { sum, whole, type Words } from '../words';
import { Sign } from './bits';
import '../css';

export const KINDS = ['late', 'coming', 'undated'] as const;
/** Pounds first; without any, the other currency stands alone. Two currencies are never one number. */
export const sumsText = (minor: number, others: Others) =>
  minor || !others.length
    ? whole(minor)
    : others.map((x) => sum(x.minor, x.cur)).join(' + ');
/** The same in a sentence of its own, where nothing beside it names the pound: every currency by its name. */
export const sumsNamed = (minor: number, others: Others) =>
  [
    ...(minor || !others.length ? [sum(minor, 'EGP')] : []),
    ...others.map((x) => sum(x.minor, x.cur)),
  ].join(' + ');
/** The one large figure of what is open. */
export function Owing({ o }: { o: Open }) {
  const all = openTotal(o);
  const one = all ? undefined : openOthers(o)[0];
  return (
    <>
      {whole(one?.minor ?? all)}
      <small> {one?.cur ?? 'EGP'}</small>
    </>
  );
}
/** What else is open, in another currency. */
export function Besides({ w, o }: { w: Words; o: Open }) {
  const all = openOthers(o).slice(openTotal(o) ? 0 : 1);
  return all.length ? (
    <p className="ow-also">
      {w.t.andAlso}{' '}
      <bdi dir="ltr">{all.map((x) => sum(x.minor, x.cur)).join(' + ')}</bdi>
    </p>
  ) : null;
}
/** How much of it is due within a week, of what is coming. */
export function weekOf(money: Money) {
  const first = money.open.coming.days.slice(0, 7);
  return first.reduce((a, [, x]) => a + x, 0);
}

export function Parts({
  w,
  money,
  at,
  choose,
  wide,
}: {
  w: Words;
  money: Money;
  at: OpenKind | null;
  choose: (k: OpenKind) => void;
  /** The page of its own has room for more words. */
  wide?: boolean;
}) {
  const { t } = w;
  const { open } = money;
  const all = openTotal(open) || 1;
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<OpenKind | null>(null);
  const kinds = KINDS.filter((k) => open[k].count);
  const soon = weekOf(money);
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowLeft: w.rtl ? 1 : -1, ArrowRight: w.rtl ? -1 : 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const list = [...box.current!.querySelectorAll<HTMLElement>('[role=tab]')];
    const next =
      list[
        (list.indexOf(e.target as HTMLElement) + by + list.length) % list.length
      ]!;
    next.focus();
    next.click();
  };
  const on = near ?? at;
  return (
    <div
      className="ow-parts"
      data-wide={wide || undefined}
      data-at={on ?? undefined}
      onPointerLeave={() => setNear(null)}
    >
      <div className="ow-bar" aria-hidden>
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            tabIndex={-1}
            data-k={k}
            data-on={on === k || undefined}
            style={{ '--part': open[k].minor / all } as CSSProperties}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setNear(k)}
            onClick={() => choose(k)}
          >
            {k === 'coming' && soon && at === k ? (
              <i
                style={{ inlineSize: `${(soon / open.coming.minor) * 100}%` }}
              />
            ) : null}
          </button>
        ))}
      </div>
      <div
        className="ow-tabs"
        role="tablist"
        aria-label={t.out}
        ref={box}
        onKeyDown={keys}
      >
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`ow-${k}`}
            aria-selected={at === k}
            tabIndex={at === k || (!at && k === kinds[0]) ? 0 : -1}
            data-k={k}
            data-on={on === k || undefined}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setNear(k)}
            onClick={() => choose(k)}
          >
            <span>
              <i aria-hidden />
              {t[k]}
            </span>
            <b dir="ltr">{sumsText(open[k].minor, open[k].others)}</b>
            {open[k].minor && open[k].others.length ? (
              <small dir="ltr">+ {sumsText(0, open[k].others)}</small>
            ) : null}
            <small>{t.payN(open[k].count)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/** When the money was due, or will be: the first thing in every row, always in the same place. */
export function When({ w, o }: { w: Words; o: Owed }) {
  const { t } = w;
  if (!o.due)
    return (
      <span className="ow-when" data-k="undated" aria-hidden>
        <CalendarOff size={19} strokeWidth={1.9} />
      </span>
    );
  if (o.late >= 0)
    return (
      <span
        className="ow-when"
        data-k="late"
        aria-hidden
        style={{ '--old': Math.min(1, o.late / 14) } as CSSProperties}
      >
        {o.late ? (
          <>
            <b>{o.late}</b>
            <small>{t.dayWord(o.late)}</small>
          </>
        ) : (
          <Clock3 size={19} strokeWidth={2} />
        )}
      </span>
    );
  const [n, m] = [Number(o.due.slice(8)), w.monthShort(o.due.slice(0, 7))];
  return (
    <span className="ow-when" data-k="coming" aria-hidden>
      <b>{n}</b>
      <small>{m}</small>
    </span>
  );
}
export const whenSaid = (w: Words, o: Owed) =>
  !o.due
    ? w.t.undated
    : o.late >= 0
      ? w.t.lateBy(o.late)
      : -o.late <= 7
        ? w.t.dueIn(-o.late)
        : w.t.stepDue(w.date(o.due));

export function Entry({
  w,
  o,
  pack,
  first,
  open,
  line,
}: {
  w: Words;
  o: Owed;
  pack?: string;
  /** The next one to deal with has the one filled button. */
  first?: boolean;
  open: (o: Owed) => void;
  /** In the long list everything has a column of its own. */
  line?: boolean;
}) {
  const { t } = w;
  return (
    <li className="ow-one" data-first={first || undefined}>
      <button type="button" data-stand={o.id} onClick={() => open(o)}>
        <When w={w} o={o} />
        <span className="ow-who">
          <b>
            <bdi>{o.client}</bdi>
          </b>
          <small>
            <span>{t.part(...o.part)}</span>
            {line ? (
              <span className="pa-part" aria-hidden>
                <span>
                  {Array.from({ length: o.part[1] }, (_, i) => (
                    <i
                      key={i}
                      data-is={
                        i + 1 < o.part[0]
                          ? 'paid'
                          : i + 1 === o.part[0]
                            ? 'now'
                            : undefined
                      }
                    />
                  ))}
                </span>
              </span>
            ) : null}
            {pack && !line ? <bdi dir="ltr">{pack}</bdi> : null}
          </small>
          <span className="mn-sr">{whenSaid(w, o)}</span>
        </span>
        {line ? (
          <>
            <bdi className="ow-pack" dir="ltr">
              {pack}
            </bdi>
          </>
        ) : null}
        <span className="ow-sum" dir="ltr">
          <b>{sum(o.minor, o.cur)}</b>
        </span>
        <span className="ow-act">{t.record}</span>
      </button>
    </li>
  );
}

export function Outstanding({
  w,
  money,
  open,
  size,
}: {
  w: Words;
  money: Money;
  open: (o: Owed) => void;
  size: 'small' | 'mid' | 'wide';
}) {
  const { t, to } = w;
  const { open: o } = money;
  const [at, setAt] = useState<OpenKind | null>(null);
  const kind = at && o[at].count ? at : (KINDS.find((k) => o[k].count) ?? null);
  const few = size === 'small' || kind === 'coming' ? 3 : 4;
  const soon = weekOf(money);
  const rows = useMemo(
    () => (kind ? o[kind].list.slice(0, few) : []),
    [o, kind, few],
  );
  if (!kind)
    return (
      <section className="mn-out ow">
        <Sign icon={Hourglass}>{t.out}</Sign>
        <div className="ow-none">
          <i aria-hidden>
            <Check size={22} strokeWidth={2.6} />
          </i>
          <b>{t.nothingOpen}</b>
          <p>{t.nothingOpenSay}</p>
        </div>
      </section>
    );
  const said = {
    late: t.isLate,
    coming: t.isComing,
    undated: t.isUndated,
  };
  return (
    <section className="mn-out ow" data-kind={kind}>
      <header>
        <Sign icon={Hourglass}>{t.out}</Sign>
        <b className="ow-total" dir="ltr">
          <Owing o={o} />
        </b>
        <Besides w={w} o={o} />
      </header>
      <Parts w={w} money={money} at={kind} choose={setAt} />
      <div
        className="ow-list"
        data-chosen={at ?? undefined}
        role="tabpanel"
        aria-labelledby={`ow-${kind}`}
        key={kind}
      >
        {kind === 'coming' ? (
          <p className="ow-soon">
            <span>
              {t.week} <b dir="ltr">{whole(soon)}</b>
            </span>
            <span>
              {t.later} <b dir="ltr">{whole(o.coming.minor - soon)}</b>
            </span>
          </p>
        ) : null}
        <ul>
          {rows.map((x, i) => (
            <Entry
              key={x.id}
              w={w}
              o={x}
              first={kind === 'late' && i === 0}
              open={open}
            />
          ))}
        </ul>
        <Link
          className="mn-link ow-all"
          href={to(`/payments?show=${kind}`)}
          prefetch={false}
        >
          <span>
            {o[kind].count > rows.length ? t.seeAll(o[kind].count) : t.openAll}
          </span>
          <ArrowUpLeft size={16} aria-hidden className="mn-back" />
          <span className="mn-sr">{said[kind]}</span>
        </Link>
      </div>
    </section>
  );
}
