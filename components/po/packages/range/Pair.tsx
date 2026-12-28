'use client';

/** Two packages become one piece. It is split as deep as they differ, and whole where they are the same. */
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  KINDS,
  MARKETS,
  inGroup,
  lifters,
  lines,
  major,
  now,
  perMonth,
  type Pack,
  type Shop,
} from './model';
import { figure, pane } from './motion';
import { Light, Price, useSay } from './ui';
import { money, pct } from './words';

type Row = {
  key: string;
  label: string;
  a: ReactNode;
  b: ReactNode;
  by?: { text: string; signed?: boolean } | null;
};

export function Pair({
  shop,
  a,
  b,
  onSwap,
  onOpen,
  onBack,
}: {
  shop: Shop;
  a: Pack;
  b: Pack;
  onSwap: (side: 0 | 1, id: string) => void;
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const { l, t } = useSay();
  const title = useRef<HTMLHeadingElement>(null);
  const [first] = useState(a.id + b.id);
  const arriving = first === a.id + b.id;
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const [x, y] = [now(a), now(b)];
  const coin = x.currency === y.currency;
  const dMoney = (p: number, q: number) =>
    coin
      ? { text: money(q - p, x.currency, true), signed: true }
      : { text: t.noCompare };
  const gets = (v: typeof x) =>
    lines(l === 'ar' ? v.getsAr || v.getsEn : v.getsEn || v.getsAr);
  const [ga, gb] = [gets(x), gets(y)];
  const both = ga.filter((g) => gb.includes(g));
  const [oa, ob] = [
    ga.filter((g) => !both.includes(g)),
    gb.filter((g) => !both.includes(g)),
  ];
  const place = (p: Pack) => [t.market[p.market], t.kind[p.kind]].join(t.comma);
  const [ma, mb] = [perMonth(x.minor, a.days), perMonth(y.minor, b.days)];
  const [sa, sb] = [lifters(x), lifters(y)];
  const gap = Math.abs(a.days - b.days);
  const rows: Row[] = [];
  const same: string[] = [];
  const big = (minor: number, c: string, cls: string, fit = 7) => (
    <span
      className={cls}
      style={{
        ['--fit' as string]: Math.min(1, fit / major(minor).length),
        ['--len' as string]: major(minor).length,
      }}
    >
      <Price minor={minor} currency={c} />
    </span>
  );
  if (x.minor === y.minor && coin)
    same.push(t.samePrice(money(x.minor, x.currency)));
  else
    rows.push({
      key: 'price',
      label: t.row.price,
      a: big(x.minor, x.currency, 'pk-big'),
      b: big(y.minor, y.currency, 'pk-big'),
      by: dMoney(x.minor, y.minor),
    });
  if (a.days === b.days) same.push(t.sameFor(t.length(a.months, a.days)));
  else
    rows.push({
      key: 'length',
      label: t.row.length,
      a: <b>{t.length(a.months, a.days)}</b>,
      b: <b>{t.length(b.months, b.days)}</b>,
      by: {
        text: (b.days > a.days ? t.more : t.less)(
          t.length(gap % 30 ? null : gap / 30, gap),
        ),
      },
    });
  if (!(a.days === 30 && b.days === 30)) {
    if (ma === mb && coin) same.push(t.sameMonth(money(ma, x.currency)));
    else if (a.days !== b.days || x.minor !== y.minor || !coin)
      rows.push({
        key: 'month',
        label: t.row.month,
        a: big(ma, x.currency, 'pk-mid', 9),
        b: big(mb, y.currency, 'pk-mid', 9),
        by: dMoney(ma, mb),
      });
  }
  if (sa === sb && coin && x.bp === y.bp)
    same.push(t.sameShare(money(sa, x.currency)));
  else
    rows.push({
      key: 'share',
      label: t.row.share,
      a: (
        <>
          {big(sa, x.currency, 'pk-mid', 9)}
          <small>{pct(x.bp)}</small>
        </>
      ),
      b: (
        <>
          {big(sb, y.currency, 'pk-mid', 9)}
          <small>{pct(y.bp)}</small>
        </>
      ),
      by: dMoney(sa, sb),
    });
  if (oa.length || ob.length)
    /* What is only worded differently stands side by side, with the words that changed. */
    twins(oa, ob).forEach(([m, n], i) =>
      rows.push({
        key: `gets${i}`,
        label: i ? '' : t.row.gets,
        a: <Said it={m} than={n} none={t.none1} />,
        b: <Said it={n} than={m} none={t.none1} />,
        by: null,
      }),
    );
  if (a.level === b.level) same.push(t.sameLevel(shop.levels[a.level][l]));
  if (place(a) === place(b)) same.push(t.sameGroup(place(a)));
  else
    rows.push({
      key: 'group',
      label: t.row.group,
      a: <b>{place(a)}</b>,
      b: <b>{place(b)}</b>,
      by: null,
    });
  if (a.onSale === b.onSale) same.push(a.onSale ? t.sameSale : t.sameOff);
  else
    rows.push({
      key: 'sale',
      label: t.row.sale,
      a: <b>{a.onSale ? t.on : t.off}</b>,
      b: <b>{b.onSale ? t.on : t.off}</b>,
      by: null,
    });

  const head = (p: Pack, side: 0 | 1) => (
    <header className="pk-half-head">
      <span className="pk-tag">
        {[shop.levels[p.level][l], t.length(p.months, p.days)].join(t.comma)}
      </span>
      <label className="pk-swap">
        <h2>
          <bdi lang="en" dir="ltr">
            {now(p).en}
          </bdi>
        </h2>
        <ChevronDown size={18} aria-hidden />
        <select
          aria-label={side ? t.change2 : t.change1}
          value={p.id}
          onChange={(e) => onSwap(side, e.target.value)}
        >
          {MARKETS.flatMap((market) =>
            KINDS.map((kind) => {
              const list = inGroup(shop.packs, { market, kind }).sort(
                (m, n) => m.days - n.days || m.level - n.level,
              );
              return list.length ? (
                <optgroup
                  key={market + kind}
                  label={`${t.market[market]}, ${t.kind[kind]}`}
                >
                  {list.map((q) => (
                    <option
                      key={q.id}
                      value={q.id}
                      disabled={q.id === (side ? a : b).id}
                    >
                      {`${now(q).en}, ${shop.levels[q.level][l]}, ${t.length(q.months, q.days)}, ${money(now(q).minor, now(q).currency)}`}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            }),
          )}
        </select>
      </label>
      <button
        type="button"
        className="pk-enter"
        aria-label={t.open(now(p).en)}
        onClick={() => onOpen(p.id)}
      >
        <ArrowUpRight size={20} aria-hidden />
      </button>
    </header>
  );
  const n = rows.length;
  /* The longer one is the subject; of two as long, the dearer one. */
  const flip = a.days === b.days ? x.minor > y.minor : a.days > b.days;
  const [p1, p2] = flip ? [b, a] : [a, b];
  const [v1, v2] = [now(p1), now(p2)];
  const [m1, m2] = [perMonth(v1.minor, p1.days), perMonth(v2.minor, p2.days)];
  const more = v2.minor - v1.minor;
  const say = !coin
    ? t.noSum
    : t.sum(
        p1.days === p2.days
          ? t.sumSameLength(cut(v2.en))
          : t.sumLonger(
              cut(v2.en),
              t.length(
                (p2.days - p1.days) % 30 ? null : (p2.days - p1.days) / 30,
                p2.days - p1.days,
              ),
            ),
        more
          ? t.costs(money(Math.abs(more), v1.currency), more > 0)
          : t.costsSame,
        p1.days !== p2.days && m1 !== m2
          ? t.permonth(money(Math.abs(m2 - m1), v1.currency), m2 > m1)
          : null,
      ) + '.';
  return (
    <section
      className="pk-two"
      data-arriving={arriving || undefined}
      style={{ ['--rows' as string]: n } as CSSProperties}
    >
      <div className="pk-bar-top">
        <button
          type="button"
          className="pk-back"
          aria-label={t.back}
          onClick={onBack}
        >
          <ArrowLeft size={20} aria-hidden />
        </button>
        <div>
          <h1 ref={title} tabIndex={-1}>
            {n ? say : t.sameAll}
          </h1>
        </div>
      </div>
      <div className="pk-slab" role="table" aria-label={t.two} data-water="">
        <div
          className="pk-half"
          data-side="a"
          data-one={a.level === b.level || undefined}
          data-lv={a.level}
          style={pane(a.id)}
          aria-hidden
        >
          <Light />
        </div>
        <div
          className="pk-half"
          data-side="b"
          data-one={a.level === b.level || undefined}
          data-lv={b.level}
          style={pane(b.id)}
          aria-hidden
        >
          <Light />
        </div>
        {a.level === b.level ? null : (
          <div
            className="pk-join"
            aria-hidden
            style={{ gridRow: `${n + 2} / ${n + 3}` }}
          />
        )}
        <div
          className="pk-slot"
          data-one={a.level === b.level || undefined}
          key={`${a.id}${b.id}`}
          aria-hidden
          style={{ gridRow: `1 / ${n + 2}` }}
        />
        <div className="pk-heads" role="row" style={{ gridRow: 1 }}>
          <div role="columnheader" data-lv={a.level}>
            {head(a, 0)}
          </div>
          <p className="pk-way">
            {t.way}
            <ArrowRight size={16} strokeWidth={2.4} aria-hidden />
          </p>
          <div role="columnheader" data-lv={b.level}>
            {head(b, 1)}
          </div>
        </div>
        {rows.map((r, i) => (
          <div
            className="pk-line"
            role="row"
            key={r.key}
            data-k={r.key}
            style={{ gridRow: i + 2 }}
          >
            <div
              role="cell"
              data-lv={a.level}
              style={r.key === 'price' ? figure(a.id) : undefined}
            >
              {r.a}
            </div>
            <div
              role="rowheader"
              className="pk-by"
              data-none={!r.label || undefined}
            >
              <span>{r.label}</span>
              {r.by ? (
                <strong>
                  {r.by.text}
                  {r.by.signed || r.key === 'length' ? (
                    <ArrowRight size={14} strokeWidth={2.6} aria-hidden />
                  ) : null}
                </strong>
              ) : null}
            </div>
            <div
              role="cell"
              data-lv={b.level}
              style={r.key === 'price' ? figure(b.id) : undefined}
            >
              {r.b}
            </div>
          </div>
        ))}
        <div
          className="pk-whole"
          role="row"
          data-a={a.level}
          data-b={b.level}
          style={{ gridRow: n + 2 }}
        >
          <div role="cell">
            <h3>{t.both}</h3>
            <p>
              {same.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </p>
            {both.length ? <List of={both} l={l} /> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
const cut = (s: string) => (s.length > 34 ? `${s.slice(0, 32).trimEnd()}…` : s);
/** Two lines that begin alike are the same thing said of two packages. */
function twins(a: string[], b: string[]): [string, string][] {
  const head = (s: string) =>
    s.split(/\s+/).slice(0, 2).join(' ').toLowerCase();
  const left = [...b];
  const out = a.map((m): [string, string] => {
    const i = left.findIndex((n) => head(n) === head(m));
    return [m, i < 0 ? '' : left.splice(i, 1)[0]!];
  });
  return [
    ...out.filter(([, n]) => n),
    ...left.map((n): [string, string] => ['', n]),
    ...out.filter(([, n]) => !n),
  ];
}
function Said({ it, than, none }: { it: string; than: string; none: string }) {
  if (!it) return <span className="pk-nil">{none}</span>;
  const other = new Set(than.split(/\s+/));
  return (
    <span className="pk-said-of">
      {it
        .split(/\s+/)
        .map((w, i) =>
          than && !other.has(w) ? (
            <mark key={i}>{`${w} `}</mark>
          ) : (
            <span key={i}>{`${w} `}</span>
          ),
        )}
    </span>
  );
}
function List({ of, l }: { of: string[]; l: string }) {
  return (
    <ul lang={l}>
      {of.map((g) => (
        <li key={g}>{g}</li>
      ))}
    </ul>
  );
}
