'use client';

/*
 * Collections chart: custom SVG (no chart library), drawn left-to-right in both languages.
 * Daily bars or cumulative step line, zero-day dots, hatched future, today / average / best-day annotations,
 * refund marks, crosshair + tooltip, Day Ledger popover, keyboard navigation and an accessible table view.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  compact,
  moneyStr,
  niceMax,
  type PeriodAgg,
} from '../../lib/revenue/overview';
import { Amt, Ico, SW, useTip } from './revenue-ui';

export type ChartText = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

type Props = {
  A: PeriodAgg;
  P: PeriodAgg | null;
  mode: 'daily' | 'cumul';
  cmp: boolean;
  table: boolean;
  hl: string | null;
  isCurMonth: boolean;
  animKey: string;
  t: ChartText;
  fd: (day: number, kind?: 'd' | 'wd') => string;
  num: (n: number) => string;
  rangeLabel: string;
  pkgName: (id: string) => string;
  prevName: string;
  canPrev: boolean;
  isRtl: boolean;
  announce: (msg: string) => void;
  onMode: (m: 'daily' | 'cumul') => void;
  onCmp: () => void;
  onTable: () => void;
  onOpenReports: (day: number) => void;
  monthTitle: string;
};

const barPath = (x: number, y: number, w: number, h: number, r: number) => {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  const y0 = y + h;
  return `M${x},${y0}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y0}Z`;
};

export function RevenueChart(p: Props) {
  const { A, P, mode, cmp, hl, t } = p;
  const cur = A.cur;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 760, H: 300 });
  const [cday, setCday] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dayOpen, setDayOpen] = useState<number | null>(null);
  const { tip, showRect, hide } = useTip();

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const read = () => {
      const W = Math.round(el.clientWidth);
      const H = Math.round(el.clientHeight);
      if (W > 120)
        setSize((s) =>
          s.W === W && s.H === H ? s : { W, H: H > 100 ? H : s.H },
        );
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A new currency, month or mode resets the pinned day and the open popover.
  const [seenKey, setSeenKey] = useState(p.animKey);
  if (seenKey !== p.animKey) {
    setSeenKey(p.animKey);
    setCday(null);
    setDayOpen(null);
    hide();
  }

  const cum = mode === 'cumul';
  const { W, H } = size;
  const n = A.n;
  const el = A.el;
  const g = useMemo(() => {
    const ml = 46;
    const mr = 14;
    const mt = 30;
    const mb = 26;
    const pw = W - ml - mr;
    const ph = H - mt - mb;
    const hasRef = !cum && A.refunds > 0;
    const Pc = cum && cmp ? P : null;
    const vmax = cum
      ? Math.max(A.total, Pc ? (Pc.days[Math.min(n, Pc.n) - 1]?.run ?? 0) : 0)
      : Math.max(...A.days.map((x) => x.amt), 0);
    const rmax = hasRef ? Math.max(...A.days.map((x) => x.ref)) : 0;
    const NM = niceMax(vmax || 10000);
    const negH = hasRef
      ? Math.min(ph * 0.22, Math.max(18, (ph * rmax) / (NM.max + rmax)))
      : 0;
    const y0 = mt + ph - negH;
    const sc = (ph - negH) / NM.max;
    const bw = pw / n;
    return {
      ml,
      mr,
      mt,
      mb,
      pw,
      ph,
      hasRef,
      Pc,
      NM,
      negH,
      y0,
      sc,
      bw,
      Y: (v: number) => y0 - v * sc,
      X0: (i: number) => ml + i * bw,
      XC: (i: number) => ml + (i + 0.5) * bw,
      barW: Math.max(3, Math.min(22, bw * 0.62)),
      rmax,
    };
  }, [A, P, W, H, cum, cmp, n]);
  const { ml, mr, mt, bw, y0, negH, Y, X0, XC, barW, NM } = g;
  const todayI = p.isCurMonth ? el - 1 : -1;

  const dayAt = (clientX: number): number | null => {
    const svg = wrapRef.current?.querySelector('svg');
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    if (!r.width) return null;
    const x = ((clientX - r.left) * W) / r.width;
    const i = Math.floor((x - ml) / bw);
    return i >= 0 && i < n ? i : null;
  };

  const showDayTip = useCallback(
    (i: number) => {
      const x = A.days[i];
      const svg = wrapRef.current?.querySelector('svg');
      if (!x || !svg) return;
      const r = svg.getBoundingClientRect();
      const k = r.width / W;
      const top = i < el ? Y(cum ? x.run : x.amt) : mt;
      const rect = {
        left: r.left + XC(i) * k - 1,
        width: 2,
        top: r.top + top * k,
        bottom: r.top + top * k + 2,
      };
      const date = p.fd(x.d, 'wd');
      if (i >= el) {
        showRect(rect, { title: date, rows: [], foot: t('restMonth') });
        return;
      }
      const rows = [];
      const m = (v: number) => `${moneyStr(v)} ${cur}`;
      if (cum) {
        rows.push({ sw: SW.cur(cur), val: m(x.run), lab: t('tipRun') });
        rows.push({ val: m(x.amt), lab: t('tipCol') });
        const pd = g.Pc?.days[i];
        if (g.Pc && pd && i < g.Pc.n)
          rows.push({
            sw: SW.ghost,
            val: m(pd.run),
            lab: t('tipPrev', { m: p.prevName }),
          });
      } else {
        rows.push({ sw: SW.cur(cur), val: m(x.amt), lab: t('tipCol') });
        const hv = hl ? x.pk[hl] : undefined;
        if (hl && hv)
          rows.push({ val: m(hv), lab: t('tipPkg', { p: p.pkgName(hl) }) });
        if (x.ref) rows.push({ sw: SW.ref, val: m(-x.ref), lab: t('tipRef') });
      }
      rows.push({ val: p.num(x.n), lab: t('tipN') });
      showRect(rect, {
        title: date,
        rows,
        foot: x.n || x.ref ? undefined : t('tipNone'),
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [A, W, el, cum, hl, g, t, cur],
  );

  const xhairI = hover ?? cday;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const i = dayAt(e.clientX);
    setHover(i);
    if (i == null) hide();
    else if (dayOpen == null) showDayTip(i);
  };
  const onLeave = () => {
    setHover(null);
    hide();
  };
  const onClick = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('.dayp')) return;
    const i = dayAt(e.clientX);
    if (i == null) return;
    setCday(i);
    if (dayOpen === i) setDayOpen(null);
    else openDay(i);
  };
  const openDay = (i: number) => {
    const x = A.days[i];
    if (!x || (!x.n && !x.ref) || i >= el) return;
    hide();
    setDayOpen(i);
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as Element).closest('.dayp')) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDayOpen(null);
        wrapRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    if (e.target !== wrapRef.current) return;
    let i = cday;
    if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const fwd = e.key === 'ArrowRight';
      if (i == null) i = A.peak ? A.peak.d - 1 : 0;
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = el - 1;
      else i = fwd ? Math.min(el - 1, i + 1) : Math.max(0, i - 1);
      setCday(i);
      showDayTip(i);
      const x = A.days[i];
      if (x)
        p.announce(
          `${p.fd(x.d, 'wd')}: ${moneyStr(cum ? x.run : x.amt)} ${cur}, ${x.n === 1 ? t('dayPay1') : t('dayPays', { n: p.num(x.n) })}`,
        );
    } else if ((e.key === 'Enter' || e.key === ' ') && i != null) {
      e.preventDefault();
      openDay(i);
    } else if (e.key === 'Escape') {
      setCday(null);
      hide();
    }
  };
  // Outside click closes the popover.
  useEffect(() => {
    if (dayOpen == null) return;
    const h = (e: MouseEvent) => {
      const tg = e.target as Element;
      if (!tg.closest('.dayp') && !tg.closest('.chart-wrap svg'))
        setDayOpen(null);
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [dayOpen]);

  // ---------- header ----------
  const peak = A.peak;
  const share = peak && A.total ? Math.round((peak.amt * 100) / A.total) : 0;
  const note =
    !A.total || !peak
      ? ''
      : A.active === 1
        ? t('singleNote', { c: cur, d: p.fd(peak.d) })
        : share >= 40
          ? t('peakNote', { d: p.fd(peak.d), p: share + '%', c: cur })
          : '';
  const byNow =
    cum && cmp && P ? (P.days[Math.min(el, P.n) - 1]?.run ?? 0) : null;

  // ---------- svg ----------
  const ticks: number[] = [];
  for (let v = 0; v <= NM.max + 1; v += NM.step) ticks.push(v);
  const stepL = bw >= 30 ? 1 : bw >= 18 ? 2 : bw >= 11 ? 5 : 7;
  const xLabels: { i: number; lab: string; today: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const must = i === 0 || i === todayI;
    if (!must && (i + 1) % stepL !== 0 && i !== n - 1) continue;
    if (!must && todayI >= 0 && Math.abs(i - todayI) * bw < 26) continue;
    if (!must && i * bw < 46) continue;
    if (
      !must &&
      i !== n - 1 &&
      i < n - 1 &&
      (n - 1 - i) * bw < 22 &&
      (n - 1) % stepL !== 0
    )
      continue;
    xLabels.push({
      i,
      lab: i === 0 ? p.fd(1) : p.num(i + 1),
      today: i === todayI,
    });
  }
  const fx = X0(el);
  const showAvg = !cum && A.total > 0 && A.active > 1;
  const showPeak = !cum && peak && A.active > 1;
  const pkx =
    !cum && peak && A.active > 1
      ? XC(peak.d - 1)
      : cum && A.total
        ? X0(todayI) + bw
        : null;
  const todayX = todayI >= 0 && todayI < n - 1 ? X0(todayI) + bw : null;
  let stepD = `M${X0(0)},${Y(0)}`;
  for (let i = 0; i < el; i++)
    stepD += `V${Y(A.days[i]?.run ?? 0)}H${X0(i) + bw}`;
  let ghostD = '';
  let ghostL = 0;
  if (g.Pc) {
    ghostL = Math.min(n, g.Pc.n);
    ghostD = `M${X0(0)},${Y(0)}`;
    for (let i = 0; i < ghostL; i++)
      ghostD += `V${Y(g.Pc.days[i]?.run ?? 0)}H${X0(i) + bw}`;
  }
  const dayp = dayOpen != null ? A.days[dayOpen] : null;
  const wrapW = W;
  let popLeft = 0;
  if (dayOpen != null) {
    const k = wrapW / W;
    const cx = XC(dayOpen) * k;
    const pw = 300;
    popLeft = cx + 14;
    if (popLeft + pw > wrapW) popLeft = cx - pw - 14;
    if (popLeft < 0) popLeft = Math.max(0, Math.min(wrapW - pw, cx - pw / 2));
  }

  return (
    <>
      <div className="ch-head">
        <div className="ch-title">
          <h2 id="chTitle">
            <span className="cdot" />
            {t('chTitle')} · {cur}
          </h2>
          <div className="ch-sum">
            <div>
              <div className="k">{t('sumTotal')}</div>
              <div className="v">
                <Amt minor={A.total} cur={cur} />
              </div>
            </div>
            <div>
              <div className="k">{t('sumPeak')}</div>
              <div className="v">
                {peak ? (
                  <>
                    <Amt minor={peak.amt} cur={cur} />
                    <small>{p.fd(peak.d)}</small>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="k">{t('sumAvg')}</div>
              <div className="v">
                <Amt minor={A.avg} cur={cur} />
                <small>{t('sumAvgS', { n: p.num(el) })}</small>
              </div>
            </div>
            <div>
              <div className="k">{t('sumActive')}</div>
              <div className="v">
                {p.num(A.active)}
                <small>/ {p.num(el)}</small>
              </div>
            </div>
            {byNow != null ? (
              <div data-proposed>
                <div className="k">{t('tipPrev', { m: p.prevName })}</div>
                <div className="v">
                  <Amt minor={byNow} cur={cur} />
                </div>
              </div>
            ) : null}
          </div>
          {note ? <p className="ch-note">{note}</p> : null}
        </div>
        <div className="ch-ctl">
          {p.canPrev ? (
            <button
              type="button"
              className="cmp-tg"
              id="cmpTg"
              aria-pressed={cmp && cum}
              aria-disabled={!cum || undefined}
              title={!cum ? t('cmpOffDaily') : undefined}
              data-proposed
              onClick={p.onCmp}
            >
              <span className="sw" />
              {t('cmpShort', { m: p.prevName })}
            </button>
          ) : null}
          <ModeSeg
            mode={mode}
            onMode={p.onMode}
            t={t}
            label={t('chTitle')}
            isRtl={p.isRtl}
          />
        </div>
      </div>

      <div
        ref={wrapRef}
        className="chart-wrap"
        id="chartWrap"
        tabIndex={0}
        role="application"
        aria-roledescription="chart"
        aria-label={t('chartLbl', { c: cur, p: p.rangeLabel })}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={onClick}
        onKeyDown={onKey}
        onBlur={(e) => {
          if (
            !e.relatedTarget ||
            !(e.relatedTarget as Element).closest?.('.dayp')
          )
            hide();
        }}
      >
        <svg
          key={p.animKey}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-hidden="true"
          className="anim"
          style={{ ['--cc' as string]: `var(--cur-${cur})` }}
        >
          <defs>
            <pattern
              id="hatchF"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(135)"
            >
              <rect width="1.4" height="6" fill="var(--grid)" />
            </pattern>
            <pattern
              id="hatchR"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(135)"
            >
              <rect width="1.6" height="5" fill="var(--refund)" />
            </pattern>
          </defs>
          <g className="ax">
            {ticks.map((v) => (
              <g key={v}>
                <line
                  className={v === 0 ? 'base' : 'gl'}
                  x1={ml}
                  x2={W - mr}
                  y1={Y(v)}
                  y2={Y(v)}
                />
                <text x={ml - 8} y={Y(v) + 4} textAnchor="end">
                  {compact(v)}
                </text>
              </g>
            ))}
            {g.hasRef ? (
              <text x={ml - 8} y={y0 + negH - 2} textAnchor="end">
                −{compact(g.rmax)}
              </text>
            ) : null}
            {xLabels.map((x) => (
              <text
                key={x.i}
                x={XC(x.i)}
                y={H - 8}
                textAnchor={x.i === 0 ? 'start' : 'middle'}
                className={x.today ? 'tick-today' : ''}
                dx={x.i === 0 ? -barW / 2 : undefined}
              >
                {x.lab}
              </text>
            ))}
          </g>
          {el < n ? (
            <>
              <rect
                className="futr"
                x={fx}
                y={mt}
                width={W - mr - fx}
                height={g.ph - negH}
              />
              {W - mr - fx > 90 ? (
                <text
                  className="futr-lbl"
                  x={(fx + W - mr) / 2}
                  y={mt + 14}
                  textAnchor="middle"
                >
                  {t('restMonth')}
                </text>
              ) : null}
            </>
          ) : null}
          {!cum ? (
            <>
              <g className={`bars ${hl ? 'hl' : ''}`}>
                {A.days.map((x, i) => {
                  if (i >= el) return null;
                  if (!x.amt)
                    return (
                      <circle
                        key={i}
                        className="zero"
                        cx={XC(i)}
                        cy={y0 - 3}
                        r={2}
                      />
                    );
                  const h = Math.max(2, x.amt * g.sc);
                  const bx = XC(i) - barW / 2;
                  const hv = hl ? x.pk[hl] : undefined;
                  const ph2 = hv ? Math.max(2, hv * g.sc) : 0;
                  return (
                    <g key={i} className="bar" style={{ ['--i' as string]: i }}>
                      <path
                        className="bg"
                        d={barPath(bx, y0 - h, barW, h, 4)}
                      />
                      {hv ? (
                        <path
                          className="pk"
                          d={
                            ph2 >= h - 0.5
                              ? barPath(bx, y0 - h, barW, h, 4)
                              : `M${bx},${y0}V${y0 - ph2}H${bx + barW}V${y0}Z`
                          }
                        />
                      ) : null}
                    </g>
                  );
                })}
              </g>
              {g.hasRef
                ? A.days.map((x, i) =>
                    x.ref ? (
                      <rect
                        key={`r${i}`}
                        className="refund-b"
                        x={XC(i) - barW / 2}
                        y={y0 + 1}
                        width={barW}
                        height={Math.min(Math.max(2, x.ref * g.sc), negH - 2)}
                        rx={2}
                      />
                    ) : null,
                  )
                : null}
              {showAvg ? (
                <g className="ann">
                  <line
                    className="avg-l"
                    x1={ml}
                    x2={fx}
                    y1={Y(A.avg)}
                    y2={Y(A.avg)}
                  />
                  {(() => {
                    const room = el < n && W - mr - fx > 110;
                    return (
                      <text
                        className="avg-t"
                        x={room ? fx + 6 : fx - 4}
                        y={room ? Y(A.avg) + 4 : Y(A.avg) - 6}
                        textAnchor={room ? 'start' : 'end'}
                      >
                        {t('avgLbl', { v: compact(A.avg) })}
                      </text>
                    );
                  })()}
                </g>
              ) : null}
              {showPeak && peak ? (
                <g className="ann">
                  {(() => {
                    const px = XC(peak.d - 1);
                    const anc =
                      px < ml + 60
                        ? 'start'
                        : px > W - mr - 60
                          ? 'end'
                          : 'middle';
                    const dx =
                      anc === 'start'
                        ? -barW / 2
                        : anc === 'end'
                          ? barW / 2
                          : 0;
                    return (
                      <text
                        className="peak-t"
                        x={px + dx}
                        y={Y(peak.amt) - 8}
                        textAnchor={anc}
                      >
                        {moneyStr(peak.amt).replace(/\.00$/, '')}
                      </text>
                    );
                  })()}
                </g>
              ) : null}
            </>
          ) : (
            <>
              {g.Pc && ghostL ? (
                <>
                  <path className="ghost-l" d={ghostD} />
                  <text
                    className="ghost-t"
                    x={X0(ghostL - 1) + bw}
                    y={Y(g.Pc.days[ghostL - 1]?.run ?? 0) - 6}
                    textAnchor="end"
                  >
                    {p.prevName}
                  </text>
                </>
              ) : null}
              {A.total ? (
                <>
                  <path className="step-a" d={`${stepD}V${Y(0)}Z`} />
                  <path className="step-l" d={stepD} pathLength={1} />
                  <g className="ann">
                    <circle
                      className="end-dot"
                      cx={X0(el - 1) + bw}
                      cy={Y(A.total)}
                      r={4.5}
                    />
                    <text
                      className="end-t"
                      x={X0(el - 1) + bw - 8}
                      y={Y(A.total) - 10}
                      textAnchor="end"
                    >
                      {moneyStr(A.total).replace(/\.00$/, '')}
                    </text>
                  </g>
                </>
              ) : null}
            </>
          )}
          {todayX != null ? (
            <>
              <line
                className="today-l"
                x1={todayX}
                x2={todayX}
                y1={mt - 8}
                y2={y0 + (negH || 0)}
              />
              {pkx == null || Math.abs(pkx - todayX) > 80 ? (
                <text
                  className="futr-lbl"
                  x={todayX - 4}
                  y={mt - 12}
                  textAnchor="end"
                  style={{ fontWeight: 600, fill: 'var(--text2)' }}
                >
                  {t('today')}
                </text>
              ) : null}
            </>
          ) : null}
          <rect
            className="xhair"
            x={xhairI != null ? X0(xhairI) : 0}
            y={mt}
            width={bw}
            height={g.ph}
            visibility={xhairI != null ? 'visible' : 'hidden'}
          />
          <rect className="hitc" x={ml} y={mt} width={g.pw} height={g.ph} />
        </svg>
        {!A.total ? (
          <div className="ch-empty">
            <h3>
              {p.isCurMonth
                ? t('chEmpty', { c: cur })
                : t('chEmptyPast', { c: cur, m: p.monthTitle })}
            </h3>
            <p>{t('chEmptyS')}</p>
          </div>
        ) : null}
        {dayp ? (
          <div
            className="dayp"
            id="dayp"
            role="dialog"
            aria-label={p.fd(dayp.d, 'wd')}
            tabIndex={-1}
            dir={p.isRtl ? 'rtl' : 'ltr'}
            style={{ left: popLeft, top: 8 }}
            ref={(e) => e?.focus({ preventScroll: true })}
          >
            <div className="dh">
              <b>{p.fd(dayp.d, 'wd')}</b>
              <span className="scope">
                {dayp.n === 1
                  ? t('dayPay1')
                  : t('dayPays', { n: p.num(dayp.n) })}
              </span>
              <button
                type="button"
                className="ib x"
                aria-label={t('dayClose')}
                onClick={() => {
                  setDayOpen(null);
                  wrapRef.current?.focus({ preventScroll: true });
                }}
              >
                <Ico n="x" c="s14" />
              </button>
            </div>
            <div className="dl">
              {[...dayp.rows]
                .sort((a, b) => b.amount - a.amount)
                .map((r) => (
                  <div className="dr" key={r.id}>
                    <span className="n" dir="auto">
                      {r.client ?? '—'}
                    </span>
                    <span className="p" dir="auto">
                      {p.pkgName(r.pkg)}
                    </span>
                    <Amt minor={r.amount} cur={cur} />
                  </div>
                ))}
              {dayp.refs.map((r) => (
                <div className="dr rf" key={r.id}>
                  <span className="n" dir="auto">
                    {r.client ?? '—'}
                  </span>
                  <span className="p">
                    {t('dayRefund')} ·{' '}
                    <span dir="auto">{p.pkgName(r.pkg)}</span>
                  </span>
                  <Amt minor={-r.amount} cur={cur} />
                </div>
              ))}
            </div>
            <div className="df">
              <span>{t('tipCol')}</span>
              <Amt minor={dayp.amt} cur={cur} />
              <button
                type="button"
                className="lnk"
                onClick={() => p.onOpenReports(dayp.d)}
              >
                {t('openRep')}
              </button>
            </div>
          </div>
        ) : null}
        {tip ? <ChartTip tip={tip} /> : null}
      </div>

      <div
        className="ch-foot"
        style={{ ['--cc' as string]: `var(--cur-${cur})` }}
      >
        <span className="lg">
          <i className="lk" />
          {cum ? t('th_run') : t('lg_col')}
        </span>
        {!cum ? (
          <span className="lg">
            <i className="lk z" />
            {t('lg_zero')}
          </span>
        ) : null}
        {!cum && A.active > 1 ? (
          <span className="lg">
            <i className="lk avg" />
            {t('lg_avg')}
          </span>
        ) : null}
        {!cum && A.refunds ? (
          <span className="lg">
            <i className="lk rf" />
            {t('lg_ref')}
          </span>
        ) : null}
        {cum && cmp && P ? (
          <span className="lg" data-proposed>
            <i className="lk gh" />
            {t('lg_prev', { m: p.prevName })}
          </span>
        ) : null}
        {el < n ? (
          <span className="lg">
            <i className="lk ft" />
            {t('lg_fut')}
          </span>
        ) : null}
        <button
          type="button"
          className="btn ghost sm tbl-tg"
          id="tblTg"
          aria-expanded={p.table}
          onClick={p.onTable}
        >
          <Ico n="table" c="s14" />
          {p.table ? t('tblHide') : t('tblShow')}
        </button>
      </div>

      {p.table ? (
        <div
          className="dtable"
          tabIndex={0}
          role="region"
          aria-label={t('tblShow')}
        >
          <table>
            <caption className="sr">
              {t('chartLbl', { c: cur, p: p.rangeLabel })}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t('th_date')}</th>
                <th className="n" scope="col">
                  {t('th_col')}
                </th>
                <th className="n" scope="col">
                  {t('th_n')}
                </th>
                {A.refunds ? (
                  <th className="n" scope="col">
                    {t('th_ref')}
                  </th>
                ) : null}
                <th className="n" scope="col">
                  {t('th_run')}
                </th>
              </tr>
            </thead>
            <tbody>
              {A.days.slice(0, el).map((x) => (
                <tr key={x.d} className={x.amt ? '' : 'zr'}>
                  <td>{p.fd(x.d, 'wd')}</td>
                  <td className="n">
                    <Amt minor={x.amt} cur={cur} />
                  </td>
                  <td className="n">{p.num(x.n)}</td>
                  {A.refunds ? (
                    <td className="n">
                      {x.ref ? <Amt minor={-x.ref} cur={cur} /> : '—'}
                    </td>
                  ) : null}
                  <td className="n">
                    <Amt minor={x.run} cur={cur} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

/** Chart tooltip lives next to the wrapper so it shares its fixed positioning. */
function ChartTip({
  tip,
}: {
  tip: NonNullable<ReturnType<typeof useTip>['tip']>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    let x = tip.rect.left + tip.rect.width / 2 - tw / 2;
    let y = tip.rect.top - th - 10;
    if (y < 8) y = tip.rect.bottom + 10;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    setPos({ left: x, top: y });
  }, [tip]);
  return (
    <div
      ref={ref}
      className="tip show"
      role="tooltip"
      style={{ left: pos.left, top: pos.top }}
    >
      {tip.title ? (
        <div className="t" dir="auto">
          {tip.title}
        </div>
      ) : null}
      {tip.rows.map((r, i) => (
        <div className="r" key={i}>
          <span
            className="lk"
            style={{
              height: 8,
              width: 8,
              borderRadius: 2,
              background: 'transparent',
              ...swStyle(r.sw),
            }}
          />
          <span
            className="val tnum"
            dir="ltr"
            style={{ unicodeBidi: 'isolate' }}
          >
            {r.val}
          </span>
          <span className="lab">{r.lab}</span>
        </div>
      ))}
      {tip.foot ? (
        <div className="f" dir="auto">
          {tip.foot}
        </div>
      ) : null}
    </div>
  );
}
function swStyle(s?: string): React.CSSProperties {
  if (!s) return {};
  const o: Record<string, string> = {};
  for (const part of s.split(/;(?![^(]*\))/)) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    o[
      part
        .slice(0, i)
        .trim()
        .replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
    ] = part.slice(i + 1).trim();
  }
  return o as React.CSSProperties;
}

/** Daily / Cumulative segmented control with the sliding pill (380 ms). */
export function ModeSeg({
  mode,
  onMode,
  t,
  label,
  isRtl,
}: {
  mode: 'daily' | 'cumul';
  onMode: (m: 'daily' | 'cumul') => void;
  t: ChartText;
  label: string;
  isRtl: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState({ left: 0, width: 0, instant: true });
  useLayoutEffect(() => {
    const seg = ref.current;
    const on = seg?.querySelector<HTMLElement>('[aria-checked=true]');
    if (!on) return;
    setPill((p) => ({
      left: on.offsetLeft,
      width: on.offsetWidth,
      instant: p.width === 0,
    }));
  }, [mode, isRtl, t]);
  return (
    <div
      className="seg"
      role="radiogroup"
      aria-label={label}
      id="modeSeg"
      ref={ref}
    >
      <span
        className="seg-pill"
        style={{
          left: pill.left,
          width: pill.width,
          transition: pill.instant ? 'none' : undefined,
        }}
      />
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'daily'}
        onClick={() => onMode('daily')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            onMode(mode === 'daily' ? 'cumul' : 'daily');
          }
        }}
      >
        <Ico n="bars" c="s14" />
        {t('daily')}
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'cumul'}
        onClick={() => onMode('cumul')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            onMode(mode === 'daily' ? 'cumul' : 'daily');
          }
        }}
      >
        <Ico n="step" c="s14" />
        {t('cumul')}
      </button>
    </div>
  );
}
