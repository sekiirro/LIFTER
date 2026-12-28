'use client';

/*
 * WO Revenue Overview, rebuilt to the approved prototype (LIFTER-Revenue-Overview-Prototype.html).
 * Canvas (period-scoped collections: currency accounts, chart, packages) + a persistent Open Balances rail
 * (whole workspace, today). Navigation-only: nothing on this page writes data.
 */
import { PageHeader } from '../ds/PageHeader';
import { ChartNoAxesCombined } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { getMessages } from '../../lib/i18n';
import type { Locale } from '../../lib/design/preferences';
import {
  arCount,
  byCurrency,
  compact,
  dayNum,
  iStatus,
  monthIndex,
  moneyStr,
  openAgg,
  pct,
  periodAgg,
  shiftMonthStr,
  sortRail,
  type RailSort,
  type RevCollection,
  type RevInstallment,
  type RevRefund,
  type Status,
} from '../../lib/revenue/overview';
import { RevenueChart, type ChartText } from './RevenueChart';
import { Amt, CountAmt, Grow, Ico, SW, Tip, useTip } from './revenue-ui';
import './revenue-overview.css';

export type CommissionPanel = {
  currency: string;
  rows: {
    id: string;
    label: string;
    collected: number;
    rate: number | null;
    commission: number;
    converted: number | null;
    pending: number;
  }[];
  collected: number;
  commission: number;
  converted: number;
  pending: number;
};

export type RevenueOverviewData = {
  workspaceId: string;
  workspaceName: string | null;
  tab: 'overview' | 'commissions';
  month: string;
  today: string;
  /** Earliest month the stepper allows. */
  minMonth: string;
  currencies: string[];
  packages: Record<string, string>;
  /** null = the collections reader failed (retry); the rail keeps working. */
  collections: RevCollection[] | null;
  refunds: RevRefund[];
  prevCollections: RevCollection[] | null;
  /** null = the open-balances reader failed. */
  installments: RevInstallment[] | null;
  commissions: CommissionPanel[] | null;
  /** Set only in development when a synthetic fixture is active. */
  fixture: string | null;
};

const ST_ICO: Record<Status, string> = {
  over: 'alert',
  up: 'clock',
  nod: 'dash',
};

export function RevenueOverview({
  data,
  locale,
}: {
  data: RevenueOverviewData;
  locale: Locale;
}) {
  const { locale: active } = useLocaleMessages(locale);
  const m = getMessages(active);
  const isRtl = active === 'ar';
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const t = useCallback<ChartText>(
    (key, vars) => {
      const raw = (m as Record<string, string>)[`s100.rv.${key}`] ?? key;
      let s = raw;
      if (vars)
        for (const k of Object.keys(vars))
          s = s.split(`{${k}}`).join(String(vars[k]));
      return isRtl && vars ? arCount(s) : s;
    },
    [m, isRtl],
  );

  const today = data.today;
  const month = data.month;
  const isCur = month === today.slice(0, 7);
  const collator = useMemo(
    () =>
      new Intl.Collator(isRtl ? 'ar' : 'en', {
        sensitivity: 'base',
        numeric: true,
      }),
    [isRtl],
  );
  const dloc = isRtl ? 'ar-EG-u-nu-latn' : 'en-US';
  const dfmt = useMemo(() => {
    const mk = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(dloc, { timeZone: 'UTC', ...o });
    return {
      d: mk({ month: 'short', day: 'numeric' }),
      dy: mk({ month: 'short', day: 'numeric', year: 'numeric' }),
      wd: mk({ weekday: 'short', month: 'short', day: 'numeric' }),
      my: mk({ month: 'long', year: 'numeric' }),
      ms: mk({ month: 'short' }),
    };
  }, [dloc]);
  const num = useCallback(
    (n: number) => new Intl.NumberFormat('en-US').format(n),
    [],
  );
  const msOf = (iso: string) => Date.parse(`${iso}T10:00:00Z`);
  const fdIso = (iso: string, kind?: 'd' | 'wd') =>
    dfmt[kind ?? (iso.slice(0, 4) === today.slice(0, 4) ? 'd' : 'dy')].format(
      msOf(iso),
    );
  const dayIso = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
  const fd = (d: number, kind?: 'd' | 'wd') => fdIso(dayIso(d), kind);
  const monthName = (mo: string, kind: 'my' | 'ms' = 'my') =>
    dfmt[kind].format(msOf(`${mo}-01`));
  const pkgName = useCallback(
    (id: string) => data.packages[id] ?? id,
    [data.packages],
  );

  // ---------- state ----------
  const [tab, setTab] = useState<'overview' | 'commissions'>(data.tab);
  const [focusSel, setFocus] = useState<string | null>(null);
  const [mode, setMode] = useState<'daily' | 'cumul'>('daily');
  const [cmp, setCmp] = useState(false);
  const [table, setTable] = useState(false);
  const [pkgSel, setPkgSel] = useState<string | null>(null);
  const [pkgHov, setPkgHov] = useState<string | null>(null);
  const [pkAll, setPkAll] = useState(false);
  const [rst, setRst] = useState<'all' | Status>('all');
  const [rcur, setRcur] = useState('all');
  const [rsort, setRsort] = useState<RailSort>('due');
  const [ropen, setRopen] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showToast = (s: string) => {
    setToast(s);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(null), 2800);
  };
  const announce = useCallback((s: string) => {
    setLive('');
    setTimeout(() => setLive(s), 30);
  }, []);
  const tipApi = useTip();

  const cols = data.collections;
  const curs = data.currencies;
  const aggFor = useCallback(
    (
      cur: string,
      mo = month,
      rows: RevCollection[] | null = cols,
      refs: RevRefund[] = data.refunds,
    ) =>
      periodAgg(
        rows ?? [],
        mo === month ? refs : [],
        cur,
        mo,
        today,
        pkgName,
        collator,
      ),
    [month, cols, data.refunds, today, pkgName, collator],
  );
  const aggs = useMemo(
    () => new Map(curs.map((c) => [c, aggFor(c)])),
    [curs, aggFor],
  );

  // Focused currency: the user's pick if it still exists, else the first currency with collections.
  const focus =
    focusSel && curs.includes(focusSel)
      ? focusSel
      : (curs.find((c) => (aggs.get(c)?.total ?? 0) > 0) ?? curs[0] ?? null);
  // Period or currency change clears the package selection.
  const [scope, setScope] = useState(`${month}|${focus}`);
  if (scope !== `${month}|${focus}`) {
    setScope(`${month}|${focus}`);
    setPkgSel(null);
    setPkgHov(null);
    setPkAll(false);
  }

  const A = focus ? (aggs.get(focus) ?? null) : null;
  const prevMonth = shiftMonthStr(month, -1);
  const Pagg =
    focus && data.prevCollections
      ? aggFor(focus, prevMonth, data.prevCollections, [])
      : null;
  const canPrev = monthIndex(month) > monthIndex(data.minMonth);
  const canNext = monthIndex(month) < monthIndex(today.slice(0, 7));
  const openList = useMemo(() => data.installments ?? [], [data.installments]);
  const railCurs = useMemo(
    () =>
      [...new Set([...curs, ...openList.map((i) => i.currency)])].sort(
        byCurrency,
      ),
    [curs, openList],
  );

  const setMonth = (mo: string) => {
    if (
      monthIndex(mo) > monthIndex(today.slice(0, 7)) ||
      monthIndex(mo) < monthIndex(data.minMonth)
    )
      return;
    const q = new URLSearchParams({ workspace: data.workspaceId, month: mo });
    if (data.fixture) q.set('fixture', data.fixture);
    startTransition(() =>
      router.push(`${pathname}?${q.toString()}`, { scroll: false }),
    );
    announce(`${t('perPick')}: ${mo}`);
  };

  const label = (() => {
    const last = isCur
      ? Number(today.slice(8, 10))
      : new Date(
          Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0),
        ).getUTCDate();
    const a = msOf(`${month}-01`);
    // Built by hand: Intl formatRange differs between the Node and browser ICU builds (hydration mismatch).
    const ms = dfmt.ms.format(a);
    const rng = isRtl ? `1–${last} ${ms}` : `${ms} 1 – ${last}`;
    const main = isCur
      ? t('thisMonth')
      : month === shiftMonthStr(today.slice(0, 7), -1)
        ? t('lastMonth')
        : monthName(month);
    return { main, rng };
  })();

  const chartKey = `${data.workspaceId}|${month}|${focus}|${mode}|${cmp}|${cols === null}`;
  const hl = pkgHov ?? pkgSel;

  if (
    !curs.length &&
    (data.installments ?? []).length === 0 &&
    cols &&
    cols.length === 0 &&
    data.commissions !== null &&
    Object.keys(data.packages).length === 0
  ) {
    return (
      <main className="rvx" data-rvx>
        <div
          className="wsempty"
          style={{
            gridColumn: '1/-1',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            textAlign: 'center',
            padding: '96px 24px',
          }}
        >
          <span
            className="ill"
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'var(--field)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--text2)',
            }}
          >
            <Ico n="chart" />
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('wsEmpty')}</h2>
          <p style={{ color: 'var(--text2)', maxWidth: 420, fontSize: 13.5 }}>
            {data.workspaceName ? `${data.workspaceName} · ` : ''}
            {t('wsEmptyS').replace(/^.*? has no packages/, 'No packages')}
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <Link
              className="btn primary sm"
              href={`/packages?workspace=${data.workspaceId}`}
            >
              <Ico n="box" c="s14" />
              {t('goPkg')}
            </Link>
            <Link
              className="btn ghost sm"
              href={`/registration-links?workspace=${data.workspaceId}`}
            >
              <Ico n="link" c="s14" />
              {t('goLinks')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div
      className={`rvx ${data.fixture ? 'mark-proposed' : ''}`}
      data-rvx
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <main className="main">
        <PageHeader
          className="head"
          icon={<ChartNoAxesCombined />}
          titleId="h1"
          title={t('rv_sum')}
          subtitle={
            <div className="crumb">
              <Link href={`/revenue?workspace=${data.workspaceId}`}>
                {t('crumb')}
              </Link>
              <Ico n="chev" c="s12 flip" />
            </div>
          }
          actions={
            <div className="head-mid">
              <nav
                className="revnav"
                aria-label={t('crumb')}
                style={{
                  display: 'inline-flex',
                  gap: 2,
                  padding: 2,
                  borderRadius: 10,
                  background: 'var(--seg-bg)',
                }}
              >
                <Link
                  href={`/revenue?workspace=${data.workspaceId}`}
                  aria-current="page"
                >
                  {t('rv_sum')}
                </Link>
                <Link href={`/payments?workspace=${data.workspaceId}`}>
                  {t('rv_pay')}
                </Link>
                <Link href={`/reports?workspace=${data.workspaceId}`}>
                  {t('rv_rep')}
                </Link>
              </nav>
            </div>
          }
        />

        <div className="subh">
          <Tabs tab={tab} onTab={setTab} t={t} />
          {tab === 'overview' || true ? (
            <Period
              t={t}
              label={label}
              month={month}
              today={today}
              minMonth={data.minMonth}
              canPrev={canPrev}
              canNext={canNext}
              onMonth={setMonth}
              monthName={monthName}
              isRtl={isRtl}
              onCustom={() => showToast(t('customToast'))}
              tipApi={tipApi}
            />
          ) : null}
        </div>

        {tab === 'overview' ? (
          <>
            <div
              className={`canvas ${pending ? 'busy' : ''}`}
              id="canvas"
              role="tabpanel"
              aria-labelledby="tab-ov"
            >
              <section
                className={`panel accounts ${curs.length === 1 ? 'one' : ''} ${curs.length > 2 ? 'many' : ''}`}
                aria-labelledby="accTitle"
                style={{ ['--n' as string]: Math.max(1, curs.length) }}
              >
                <h2 className="sr" id="accTitle">
                  {t('accTitle')}
                </h2>
                {curs.map((c) => (
                  <Account
                    key={c}
                    cur={c}
                    A={aggs.get(c)!}
                    open={openAgg(openList, c, today)}
                    on={focus === c}
                    err={cols === null}
                    t={t}
                    num={num}
                    onFocus={() => {
                      if (focus === c) return;
                      setFocus(c);
                      announce(`${t('chTitle')} · ${c}`);
                    }}
                    tipApi={tipApi}
                    today={today}
                    fdToday={fdIso(today)}
                    openFailed={data.installments === null}
                  />
                ))}
              </section>

              <section
                className="panel chartc"
                id="chartc"
                aria-labelledby="chTitle"
                style={{
                  ['--cc' as string]: focus ? `var(--cur-${focus})` : undefined,
                }}
              >
                {cols === null ? (
                  <div
                    className="err"
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '16px 20px',
                      fontSize: 13,
                    }}
                  >
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'var(--over-soft)',
                        display: 'grid',
                        placeItems: 'center',
                        color: 'var(--over-ink)',
                        flex: 'none',
                      }}
                    >
                      <Ico n="alert" />
                    </span>
                    <span>{t('errCol')}</span>
                    <button
                      type="button"
                      className="btn sm"
                      style={{ marginInlineStart: 'auto' }}
                      onClick={() => startTransition(() => router.refresh())}
                    >
                      <Ico n="retry" c="s14" />
                      {t('retry')}
                    </button>
                  </div>
                ) : A && focus ? (
                  <RevenueChart
                    A={A}
                    P={Pagg}
                    mode={mode}
                    cmp={cmp}
                    table={table}
                    hl={hl}
                    isCurMonth={isCur}
                    animKey={chartKey}
                    t={t}
                    fd={fd}
                    num={num}
                    rangeLabel={label.rng}
                    pkgName={pkgName}
                    prevName={monthName(prevMonth, 'ms')}
                    canPrev={canPrev && data.prevCollections !== null}
                    isRtl={isRtl}
                    announce={announce}
                    onMode={(v) => setMode(v)}
                    onCmp={() =>
                      mode === 'cumul'
                        ? setCmp((v) => !v)
                        : showToast(t('cmpOffDaily'))
                    }
                    onTable={() => setTable((v) => !v)}
                    onOpenReports={() =>
                      router.push(
                        `/reports?workspace=${data.workspaceId}&month=${month}`,
                      )
                    }
                    monthTitle={monthName(month)}
                  />
                ) : null}
              </section>

              {cols !== null && A && focus ? (
                <Packages
                  A={A}
                  cur={focus}
                  t={t}
                  num={num}
                  pkgName={pkgName}
                  sel={pkgSel}
                  all={pkAll}
                  onSel={(id) => {
                    setPkgSel((v) => (v === id ? null : id));
                    setPkgHov(null);
                    announce(
                      pkgSel === id
                        ? t('clear')
                        : t('pkSel', { p: pkgName(id) }),
                    );
                  }}
                  onClear={() => {
                    setPkgSel(null);
                    setPkgHov(null);
                  }}
                  onAll={() => setPkAll((v) => !v)}
                  onHover={setPkgHov}
                  tipApi={tipApi}
                />
              ) : null}
            </div>

            <Rail
              data={data}
              list={openList}
              railCurs={railCurs}
              t={t}
              num={num}
              today={today}
              rst={rst}
              rcur={rcur}
              rsort={rsort}
              ropen={ropen}
              setRst={(v) => {
                setRst(v);
                setRopen(null);
              }}
              setRcur={(v) => {
                setRcur(v);
                setRopen(null);
              }}
              setRsort={(v) => {
                setRsort(v);
                setRopen(null);
              }}
              setRopen={setRopen}
              pkgName={pkgName}
              fdIso={fdIso}
              collator={collator}
              isRtl={isRtl}
              tipApi={tipApi}
              onRetry={() => startTransition(() => router.refresh())}
            />
          </>
        ) : (
          <div
            className="comm"
            style={{ gridColumn: '1/-1' }}
            id="alt"
            role="tabpanel"
            aria-labelledby="tab-cm"
          >
            <Commissions data={data} t={t} num={num} label={label} />
          </div>
        )}
      </main>
      <Tip tip={tipApi.tip} />
      <div
        className={`toast ${toast ? 'show' : ''}`}
        role="status"
        aria-live="polite"
      >
        {toast}
      </div>
      <div className="sr" aria-live="polite">
        {live}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ tabs */
function Tabs({
  tab,
  onTab,
  t,
}: {
  tab: 'overview' | 'commissions';
  onTab: (v: 'overview' | 'commissions') => void;
  t: ChartText;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState({ left: 0, width: 0, instant: true });
  useLayoutEffect(() => {
    const on = ref.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (on)
      setInk((p) => ({
        left: on.offsetLeft,
        width: on.offsetWidth,
        instant: p.width === 0,
      }));
  }, [tab, t]);
  const tabs: { id: 'overview' | 'commissions'; k: string; dom: string }[] = [
    { id: 'overview', k: 'tab_ov', dom: 'ov' },
    { id: 'commissions', k: 'tab_cm', dom: 'cm' },
  ];
  return (
    <div className="tabs" role="tablist" ref={ref} aria-label={t('title')}>
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          id={`tab-${x.dom}`}
          aria-selected={tab === x.id}
          tabIndex={tab === x.id ? 0 : -1}
          onClick={() => onTab(x.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              onTab(tab === 'overview' ? 'commissions' : 'overview');
              requestAnimationFrame(() =>
                ref.current
                  ?.querySelector<HTMLElement>('[aria-selected=true]')
                  ?.focus(),
              );
            }
          }}
        >
          {t(x.k)}
        </button>
      ))}
      <span
        className="ink"
        aria-hidden="true"
        style={{
          left: ink.left,
          width: ink.width,
          transition: ink.instant ? 'none' : undefined,
        }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- period */
function Period({
  t,
  label,
  month,
  today,
  minMonth,
  canPrev,
  canNext,
  onMonth,
  monthName,
  isRtl,
  onCustom,
  tipApi,
}: {
  t: ChartText;
  label: { main: string; rng: string };
  month: string;
  today: string;
  minMonth: string;
  canPrev: boolean;
  canNext: boolean;
  onMonth: (m: string) => void;
  monthName: (mo: string, kind?: 'my' | 'ms') => string;
  isRtl: boolean;
  onCustom: () => void;
  tipApi: ReturnType<typeof useTip>;
}) {
  const [open, setOpen] = useState(false);
  const [ppY, setPpY] = useState(Number(month.slice(0, 4)));
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const curMonth = today.slice(0, 7);
  const thisYear = Number(curMonth.slice(0, 4));
  const minYear = Number(minMonth.slice(0, 4));
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (
        !(e.target as Element).closest('.ppop') &&
        !(e.target as Element).closest('#perBtn')
      )
        setOpen(false);
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('click', h);
    document.addEventListener('keydown', k);
    popRef.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
    return () => {
      document.removeEventListener('click', h);
      document.removeEventListener('keydown', k);
    };
  }, [open]);
  const pick = (mo: string) => {
    setOpen(false);
    onMonth(mo);
    btnRef.current?.focus();
  };
  const ck = (
    <span className="ck">
      <Ico n="check" c="s14" />
    </span>
  );
  return (
    <div className="period" id="period">
      <span
        className="scope"
        tabIndex={0}
        onPointerEnter={(e) =>
          tipApi.show(e.currentTarget, {
            title: t('perScope'),
            rows: [],
            foot: t('scopeTip'),
          })
        }
        onPointerLeave={tipApi.hide}
        onFocus={(e) =>
          tipApi.show(e.currentTarget, {
            title: t('perScope'),
            rows: [],
            foot: t('scopeTip'),
          })
        }
        onBlur={tipApi.hide}
      >
        <Ico n="info" c="s14" />
        <span>{t('perScope')}</span>
      </span>
      <div className="rel">
        <div className="per-pick" role="group" aria-label={t('perPick')}>
          <button
            type="button"
            className="ib"
            id="perPrev"
            aria-label={t('perPrev')}
            disabled={!canPrev}
            onClick={() => onMonth(shiftMonthStr(month, -1))}
          >
            <Ico n="chevl" c="s14 flip" />
          </button>
          <button
            type="button"
            className="per-btn"
            id="perBtn"
            ref={btnRef}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              setPpY(Number(month.slice(0, 4)));
              setOpen((v) => !v);
            }}
          >
            <Ico n="cal" c="s14" />
            <span>{label.main}</span>
            <span className="rng">{label.rng}</span>
          </button>
          <button
            type="button"
            className="ib"
            id="perNext"
            aria-label={t('perNext')}
            disabled={!canNext}
            onClick={() => onMonth(shiftMonthStr(month, 1))}
          >
            <Ico n="chev" c="s14 flip" />
          </button>
        </div>
        {open ? (
          <div
            className="pop ppop"
            id="perPop"
            role="dialog"
            aria-label={t('perPick')}
            ref={popRef}
          >
            <button
              type="button"
              aria-pressed={month === curMonth}
              onClick={() => pick(curMonth)}
            >
              <span>{t('thisMonth')}</span>
              <small style={{ color: 'var(--text2)', marginInlineStart: 6 }}>
                {t('partialPeriod')}
              </small>
              {ck}
            </button>
            <button
              type="button"
              aria-pressed={month === shiftMonthStr(curMonth, -1)}
              onClick={() => pick(shiftMonthStr(curMonth, -1))}
            >
              <span>{t('lastMonth')}</span>
              {ck}
            </button>
            <hr />
            <div className="yr">
              <button
                type="button"
                className="ib"
                aria-label={String(ppY - 1)}
                disabled={ppY - 1 < minYear}
                onClick={() => setPpY((y) => y - 1)}
              >
                <Ico n="chevl" c="s14 flip" />
              </button>
              <span>{ppY}</span>
              <button
                type="button"
                className="ib"
                aria-label={String(ppY + 1)}
                disabled={ppY + 1 > thisYear}
                onClick={() => setPpY((y) => y + 1)}
              >
                <Ico n="chev" c="s14 flip" />
              </button>
            </div>
            <div className="mo" role="group" aria-label={String(ppY)}>
              {Array.from({ length: 12 }, (_, i) => {
                const mo = `${ppY}-${String(i + 1).padStart(2, '0')}`;
                const dis =
                  monthIndex(mo) > monthIndex(curMonth) ||
                  monthIndex(mo) < monthIndex(minMonth);
                return (
                  <button
                    key={mo}
                    type="button"
                    aria-pressed={mo === month}
                    disabled={dis}
                    title={dis ? t('workspaceStart') : undefined}
                    onClick={() => pick(mo)}
                  >
                    {monthName(mo, 'ms')}
                  </button>
                );
              })}
            </div>
            <hr />
            <button
              type="button"
              data-proposed
              onClick={() => {
                setOpen(false);
                onCustom();
                btnRef.current?.focus();
              }}
            >
              <Ico n="cal" c="s14" />
              <span>{t('custom')}</span>
              <span className="tagp">{isRtl ? 'مقترح' : 'Proposed'}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- account */
function Account({
  cur,
  A,
  open,
  on,
  err,
  t,
  num,
  onFocus,
  tipApi,
  today,
  fdToday,
  openFailed,
}: {
  cur: string;
  A: ReturnType<typeof periodAgg>;
  open: ReturnType<typeof openAgg>;
  on: boolean;
  err: boolean;
  t: ChartText;
  num: (n: number) => string;
  onFocus: () => void;
  tipApi: ReturnType<typeof useTip>;
  today: string;
  fdToday: string;
  openFailed: boolean;
}) {
  void today;
  const tot = open.total || 1;
  const mx = Math.max(1, ...A.days.map((x) => x.amt));
  const sbarTip = (e: { currentTarget: Element }) =>
    tipApi.show(e.currentTarget, {
      title: `${t('openBal')} · ${cur}`,
      rows: [
        {
          sw: SW.over,
          val: `${moneyStr(open.over)} ${cur}`,
          lab: `${t('overdue')} · ${num(open.cOver)}`,
        },
        {
          sw: SW.up,
          val: `${moneyStr(open.up)} ${cur}`,
          lab: `${t('upcoming')} · ${num(open.cUp)}`,
        },
        {
          sw: SW.nod,
          val: `${moneyStr(open.nod)} ${cur}`,
          lab: `${t('nodue')} · ${num(open.cNod)}`,
        },
      ],
      foot: t('railScope', { d: fdToday }),
    });
  const legend: [string, string, number, number][] = [
    ['over', 'overdue', open.over, open.cOver],
    ['up', 'upcoming', open.up, open.cUp],
    ['nod', 'nodue', open.nod, open.cNod],
  ];
  return (
    <div
      className="acct"
      role="button"
      tabIndex={0}
      data-cur={cur}
      style={{ ['--cc' as string]: `var(--cur-${cur})` }}
      aria-pressed={on}
      aria-label={t('focusHint', { c: cur })}
      onClick={onFocus}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onFocus();
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const all = [
            ...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
              '.acct[data-cur]',
            ) ?? []),
          ];
          const i = all.indexOf(e.currentTarget);
          const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
          const fwd = (e.key === 'ArrowRight') !== rtl;
          all[(i + (fwd ? 1 : -1) + all.length) % all.length]?.focus();
        }
      }}
    >
      <div className="top">
        <span className="cdot" />
        <span className="ccode">{cur}</span>
        <span className="cname">
          {t(`cur_${cur}`) === `cur_${cur}` ? cur : t(`cur_${cur}`)}
        </span>
        <span className="focus-tag">{t('inCharts')}</span>
      </div>
      <div className="colp">
        {err ? (
          <>
            <div className="lbl">{t('collected')}</div>
            <div className="big none">—</div>
            <div className="meta">{t('errCol')}</div>
          </>
        ) : (
          <>
            <div className="lbl">
              {t('collected')} <span className="sc">· {t('gross')}</span>
            </div>
            <div className={`big ${A.total ? '' : 'none'}`}>
              {A.total ? <CountAmt v={A.total} cur={cur} /> : t('noCol')}
            </div>
            <div className="meta">
              {A.total ? (
                <>
                  <span>
                    {A.count === 1 ? t('pay1') : t('pays', { n: num(A.count) })}
                  </span>
                  <span className="sep" />
                  <span>
                    {A.active === 1
                      ? t('day1')
                      : t('days', { n: num(A.active) })}
                  </span>
                </>
              ) : (
                <span>{t('noColS', { c: cur })}</span>
              )}
            </div>
            <svg
              className="spark"
              viewBox={`0 0 ${A.n * 5} 26`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {A.days.map((x, i) => {
                const fut = i >= A.el;
                const h = fut
                  ? 0
                  : x.amt
                    ? Math.max(3, Math.round((x.amt / mx) * 24))
                    : 2;
                return (
                  <rect
                    key={i}
                    className={fut ? 'f' : x.amt ? '' : 'z'}
                    x={i * 5}
                    y={26 - h}
                    width={3.4}
                    height={h}
                    rx={1}
                  />
                );
              })}
            </svg>
            {A.refunds ? (
              <div className="net">
                <span>
                  {t('refunds')}{' '}
                  <b>
                    <Amt minor={-A.refunds} cur={cur} />
                  </b>
                </span>
                <span data-proposed>
                  {t('net')}{' '}
                  <b>
                    <Amt minor={A.net} cur={cur} />
                  </b>
                </span>
              </div>
            ) : null}
          </>
        )}
      </div>
      <div className="open">
        <div className="lbl">
          {t('openBal')} <span className="sc">· {t('today')}</span>
        </div>
        {openFailed ? (
          <>
            <div className="mid none">—</div>
            <div className="meta">{t('errInst')}</div>
          </>
        ) : (
          <>
            <div className={`mid ${open.n ? '' : 'none'}`}>
              {open.n ? <Amt minor={open.total} cur={cur} /> : t('noOpen')}
            </div>
            <div className="meta">
              {open.n
                ? open.n === 1
                  ? t('inst1')
                  : t('inst', { n: num(open.n) })
                : t('noOpenS', { c: cur })}
            </div>
            {open.n ? (
              <>
                <div
                  className="sbar"
                  tabIndex={0}
                  onPointerEnter={sbarTip}
                  onPointerLeave={tipApi.hide}
                  onFocus={sbarTip}
                  onBlur={tipApi.hide}
                >
                  <Grow className="s-over" prop="f" to={open.over / tot} />
                  <Grow className="s-up" prop="f" to={open.up / tot} />
                  <Grow className="s-nod" prop="f" to={open.nod / tot} />
                </div>
                <div className="slegend">
                  {legend
                    .filter((x) => x[3])
                    .map(([k, l, v]) => (
                      <span key={k}>
                        <i className={`key ${k}`} />
                        {t(l)}
                        <Amt minor={v} cur={cur} />
                      </span>
                    ))}
                </div>
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- packages */
function Packages({
  A,
  cur,
  t,
  num,
  pkgName,
  sel,
  all,
  onSel,
  onClear,
  onAll,
  onHover,
  tipApi,
}: {
  A: ReturnType<typeof periodAgg>;
  cur: string;
  t: ChartText;
  num: (n: number) => string;
  pkgName: (id: string) => string;
  sel: string | null;
  all: boolean;
  onSel: (id: string) => void;
  onClear: () => void;
  onAll: () => void;
  onHover: (id: string | null) => void;
  tipApi: ReturnType<typeof useTip>;
}) {
  const TOP = 6;
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia('(min-width:1100px)');
    const f = () => setWide(q.matches);
    f();
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  const head = (
    <div className="pk-head">
      <h2 id="pkTitle">
        <span
          className="cdot"
          style={{ ['--cc' as string]: `var(--cur-${cur})` }}
        />
        {t('pkTitle')} · {cur}
      </h2>
      {A.total ? (
        <span className="den">
          {t('pkDen', { v: `${moneyStr(A.total)} ${cur}` })}
        </span>
      ) : null}
      {sel ? (
        <span className="hint">
          {t('pkSel', { p: pkgName(sel) })}{' '}
          <button type="button" className="lnk" onClick={onClear}>
            {t('clear')}
          </button>
        </span>
      ) : A.pks.length > 1 ? (
        <span className="hint">{t('pkHint')}</span>
      ) : null}
    </div>
  );
  if (!A.pks.length)
    return (
      <section
        className="panel pkgs"
        id="pkgs"
        aria-labelledby="pkTitle"
        style={{ ['--cc' as string]: `var(--cur-${cur})` }}
      >
        {head}
        <p className="pk-empty">{t('pkNone', { c: cur })}</p>
      </section>
    );
  const show = all ? A.pks : A.pks.slice(0, TOP);
  const rest = all ? [] : A.pks.slice(TOP);
  const restAmt = rest.reduce((s, p) => s + p.amt, 0);
  const pc = show.length > 3 && wide ? 2 : 1;
  const nmTip = (e: { currentTarget: HTMLElement }) => {
    const tx =
      e.currentTarget.querySelector<HTMLElement>('.cut') ?? e.currentTarget;
    if (tx.scrollWidth <= tx.clientWidth + 1) return;
    tipApi.show(e.currentTarget, { title: tx.textContent ?? '', rows: [] });
  };
  return (
    <section
      className="panel pkgs"
      id="pkgs"
      aria-labelledby="pkTitle"
      style={{ ['--cc' as string]: `var(--cur-${cur})` }}
      onPointerLeave={() => onHover(null)}
    >
      {head}
      <div className={`comp ${sel ? 'dim' : ''}`} aria-hidden="true">
        {show.map((p) => (
          <Grow
            key={p.id}
            prop="f"
            to={p.amt / A.total}
            className={sel === p.id ? 'on' : ''}
            onPointerEnter={(e: React.PointerEvent) => {
              onHover(p.id);
              tipApi.show(e.currentTarget, {
                title: pkgName(p.id),
                rows: [
                  {
                    sw: SW.cur(cur),
                    val: `${moneyStr(p.amt)} ${cur}`,
                    lab: pct(p.amt, A.total),
                  },
                  { val: num(p.n), lab: t('tipN') },
                ],
              });
            }}
            onPointerLeave={tipApi.hide}
            onClick={() => onSel(p.id)}
          />
        ))}
        {rest.length ? (
          <Grow prop="f" to={restAmt / A.total} className="oth" />
        ) : null}
      </div>
      <div
        className={`plist ${sel ? 'dim' : ''}`}
        style={{ ['--pc' as string]: pc }}
      >
        {show.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className="prow"
            aria-pressed={sel === p.id}
            onClick={() => onSel(p.id)}
            onPointerEnter={(e) => {
              onHover(p.id);
              nmTip(e);
            }}
            onPointerLeave={tipApi.hide}
          >
            <span className="rk">{i + 1}</span>
            <span className="nm">
              <b className="cut" dir="auto">
                {pkgName(p.id)}
              </b>
              <small>
                {p.n === 1 ? t('pay1') : t('pays', { n: num(p.n) })}
              </small>
            </span>
            <span className="pb">
              <Grow prop="w" to={(p.amt * 100) / A.total} />
            </span>
            <Amt minor={p.amt} cur={cur} />
            <span className="sh">{pct(p.amt, A.total)}</span>
          </button>
        ))}
      </div>
      {rest.length ? (
        <div className="pk-more">
          <button type="button" className="btn ghost sm" onClick={onAll}>
            <Ico n="down" c="s14" />
            {t('other', { n: num(rest.length) })} · {moneyStr(restAmt)} {cur} ·{' '}
            {pct(restAmt, A.total)}
          </button>
        </div>
      ) : all && A.pks.length > TOP ? (
        <div className="pk-more">
          <button type="button" className="btn ghost sm" onClick={onAll}>
            <Ico n="up" c="s14" />
            {t('showLess')}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ rail */
function Rail({
  data,
  list,
  railCurs,
  t,
  num,
  today,
  rst,
  rcur,
  rsort,
  ropen,
  setRst,
  setRcur,
  setRsort,
  setRopen,
  pkgName,
  fdIso,
  collator,
  isRtl,
  tipApi,
  onRetry,
}: {
  data: RevenueOverviewData;
  list: RevInstallment[];
  railCurs: string[];
  t: ChartText;
  num: (n: number) => string;
  today: string;
  rst: 'all' | Status;
  rcur: string;
  rsort: RailSort;
  ropen: string | null;
  setRst: (v: 'all' | Status) => void;
  setRcur: (v: string) => void;
  setRsort: (v: RailSort) => void;
  setRopen: (v: string | null) => void;
  pkgName: (id: string) => string;
  fdIso: (iso: string, kind?: 'd' | 'wd') => string;
  collator: Intl.Collator;
  isRtl: boolean;
  tipApi: ReturnType<typeof useTip>;
  onRetry: () => void;
}) {
  const curVal = rcur !== 'all' && !railCurs.includes(rcur) ? 'all' : rcur;
  const base = list.filter((i) => curVal === 'all' || i.currency === curVal);
  const cntOf = (s: 'all' | Status) =>
    s === 'all'
      ? base.length
      : base.filter((i) => iStatus(i, today) === s).length;
  const filtered = sortRail(
    base.filter((i) => rst === 'all' || iStatus(i, today) === rst),
    rsort,
    collator,
  );
  const ST: ('all' | Status)[] = ['all', 'over', 'up', 'nod'];
  const dueTxt = (i: RevInstallment) => {
    if (i.due == null) return t('noDue');
    const d = dayNum(i.due) - dayNum(today);
    if (d < 0) return d === -1 ? t('lateBy1') : t('lateBy', { n: num(-d) });
    if (d === 0) return t('dueToday');
    if (d === 1) return t('dueIn1');
    return d <= 30 ? t('dueIn', { n: num(d) }) : fdIso(i.due);
  };
  const grpSums = (L: RevInstallment[]) => {
    const by = new Map<string, number>();
    for (const i of L)
      by.set(i.currency, (by.get(i.currency) ?? 0) + i.remaining);
    return [...by]
      .sort(([a], [b]) => byCurrency(a, b))
      .map(([c, v]) => <Amt key={c} minor={v} cur={c} />);
  };
  const segRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState({ left: 0, width: 0, instant: true });
  useLayoutEffect(() => {
    const on = segRef.current?.querySelector<HTMLElement>(
      '[aria-checked=true]',
    );
    if (on)
      setPill((p) => ({
        left: on.offsetLeft,
        width: on.offsetWidth,
        instant: p.width === 0,
      }));
  }, [rst, t, list.length, curVal]);
  const scopeTip = (e: { currentTarget: Element }) =>
    tipApi.show(e.currentTarget, {
      title: t('railTitle'),
      rows: [],
      foot: t('railTip'),
    });

  const head = (
    <div className="r-head">
      <h2 id="railTitle">{t('railTitle')}</h2>
      <span
        className="scope"
        tabIndex={0}
        onPointerEnter={scopeTip}
        onPointerLeave={tipApi.hide}
        onFocus={scopeTip}
        onBlur={tipApi.hide}
      >
        <Ico n="info" c="s14" />
        {t('railScope', { d: fdIso(today) })}
      </span>
      {data.installments !== null ? (
        <div className="r-tot">
          {railCurs.map((c) => {
            const O = openAgg(list, c, today);
            const tot = O.total || 1;
            return (
              <button
                key={c}
                type="button"
                className="r-cur"
                aria-pressed={curVal === c}
                style={{ ['--cc' as string]: `var(--cur-${c})` }}
                onClick={() => setRcur(curVal === c ? 'all' : c)}
              >
                <span className="cdot" />
                {O.n ? (
                  <Amt minor={O.total} cur={c} />
                ) : (
                  <span className="amt" style={{ color: 'var(--text3)' }}>
                    0.00<span className="c">{c}</span>
                  </span>
                )}
                <span className="n">
                  {O.n === 1 ? t('inst1') : t('inst', { n: num(O.n) })}
                </span>
                {O.n ? (
                  <span className="sbar" aria-hidden="true">
                    <Grow className="s-over" prop="f" to={O.over / tot} />
                    <Grow className="s-up" prop="f" to={O.up / tot} />
                    <Grow className="s-nod" prop="f" to={O.nod / tot} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  if (data.installments === null)
    return (
      <aside className="rail panel" id="rail" aria-labelledby="railTitle">
        {head}
        <div
          className="err"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '16px',
            fontSize: 13,
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--over-soft)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--over-ink)',
              flex: 'none',
            }}
          >
            <Ico n="alert" />
          </span>
          <span>{t('errInst')}</span>
          <button
            type="button"
            className="btn sm"
            style={{ marginInlineStart: 'auto' }}
            onClick={onRetry}
          >
            <Ico n="retry" c="s14" />
            {t('retry')}
          </button>
        </div>
      </aside>
    );
  if (!list.length)
    return (
      <aside className="rail panel" id="rail" aria-labelledby="railTitle">
        {head}
        <div className="r-empty">
          <span className="ill">
            <Ico n="checkc" />
          </span>
          <h3>{t('rEmpty')}</h3>
          <p>{t('rEmptyS')}</p>
        </div>
        <div className="r-foot">
          <Link
            className="btn ghost sm"
            href={`/payments?workspace=${data.workspaceId}`}
          >
            <Ico n="ext" c="s14" />
            {t('rv_pay')}
          </Link>
        </div>
      </aside>
    );

  const showing = t('showing', {
    a: num(filtered.length),
    b: num(list.length),
  });
  return (
    <aside className="rail panel" id="rail" aria-labelledby="railTitle">
      {head}
      <div className="r-ctl">
        <div
          className="seg"
          role="radiogroup"
          aria-label={t('railTitle')}
          ref={segRef}
        >
          <span
            className="seg-pill"
            style={{
              left: pill.left,
              width: pill.width,
              transition: pill.instant ? 'none' : undefined,
            }}
          />
          {ST.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={rst === s}
              tabIndex={rst === s ? 0 : -1}
              onClick={() => setRst(s)}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))
                  return;
                e.preventDefault();
                const i = ST.indexOf(rst);
                const fwd = (e.key === 'ArrowRight') !== isRtl;
                const ni =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? 3
                      : (i + (fwd ? 1 : -1) + 4) % 4;
                setRst(ST[ni] ?? 'all');
                requestAnimationFrame(() =>
                  segRef.current
                    ?.querySelector<HTMLElement>('[aria-checked=true]')
                    ?.focus(),
                );
              }}
            >
              <span className="l">{t(`st_${s}`)}</span>
              <span
                className="tnum"
                style={{ color: 'var(--text3)', fontWeight: 600 }}
              >
                {num(cntOf(s))}
              </span>
            </button>
          ))}
        </div>
        {railCurs.length > 1 ? (
          <div className="cchips" role="group" aria-label={t('railAll')}>
            <button
              type="button"
              className="cchip"
              aria-pressed={curVal === 'all'}
              onClick={() => setRcur('all')}
            >
              {t('railAll')}
            </button>
            {railCurs.map((c) => (
              <button
                key={c}
                type="button"
                className="cchip"
                aria-pressed={curVal === c}
                style={{ ['--cc' as string]: `var(--cur-${c})` }}
                onClick={() => setRcur(curVal === c ? 'all' : c)}
              >
                <span className="cdot" />
                {c}
              </button>
            ))}
          </div>
        ) : null}
        <div className="row2">
          <span className="cnt">{showing}</span>
          <label className="sel-wrap">
            <span className="sr">{t('sortBy')}</span>
            <select
              id="rSort"
              value={rsort}
              onChange={(e) => setRsort(e.target.value as RailSort)}
            >
              {(['due', 'amt', 'name'] as RailSort[]).map((s) => (
                <option key={s} value={s}>
                  {t(`so_${s}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="r-list" id="rList">
        {!filtered.length ? (
          <div className="r-empty">
            <span className="ill">
              <Ico n="inbox" />
            </span>
            <h3>{t('rNone')}</h3>
            <p>
              {rst !== 'all' && curVal !== 'all'
                ? t('rNoneS', {
                    s: isRtl ? t(`st_${rst}`) : t(`st_${rst}`).toLowerCase(),
                    c: curVal,
                  })
                : t('rNoneAny')}
            </p>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                setRst('all');
                setRcur('all');
              }}
            >
              {t('clearF')}
            </button>
          </div>
        ) : (
          (['over', 'up', 'nod'] as Status[]).map((g) => {
            const L = filtered.filter((i) => iStatus(i, today) === g);
            if (!L.length) return null;
            return (
              <div key={g}>
                <div className={`grp ${g}`} role="heading" aria-level={3}>
                  <Ico n={ST_ICO[g]} c="s14" />
                  <span>{t(`grp_${g}`)}</span>
                  <span className="gn">{num(L.length)}</span>
                  <span className="gs">{grpSums(L)}</span>
                </div>
                {L.map((i) => (
                  <Row
                    key={i.id}
                    i={i}
                    st={g}
                    open={ropen === i.id}
                    onToggle={() => setRopen(ropen === i.id ? null : i.id)}
                    t={t}
                    num={num}
                    pkgName={pkgName}
                    dueTxt={dueTxt(i)}
                    fdIso={fdIso}
                    tipApi={tipApi}
                    wsId={data.workspaceId}
                  />
                ))}
              </div>
            );
          })
        )}
      </div>
      <div className="r-foot">
        <span>{showing}</span>
        <Link
          className="btn ghost sm"
          href={`/payments?workspace=${data.workspaceId}`}
        >
          <Ico n="ext" c="s14" />
          {t('rv_pay')}
        </Link>
      </div>
    </aside>
  );
}

function Row({
  i,
  st,
  open,
  onToggle,
  t,
  num,
  pkgName,
  dueTxt,
  fdIso,
  tipApi,
  wsId,
}: {
  i: RevInstallment;
  st: Status;
  open: boolean;
  onToggle: () => void;
  t: ChartText;
  num: (n: number) => string;
  pkgName: (id: string) => string;
  dueTxt: string;
  fdIso: (iso: string, kind?: 'd' | 'wd') => string;
  tipApi: ReturnType<typeof useTip>;
  wsId: string;
}) {
  const detRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = detRef.current;
    if (!d) return;
    if (open) d.removeAttribute('inert');
    else d.setAttribute('inert', '');
  }, [open]);
  const name = i.client ?? '—';
  const left = i.plan - i.planPaid;
  return (
    <div className={`irow ${open ? 'open' : ''}`} data-row={i.id}>
      <button
        type="button"
        className="ibtn"
        aria-expanded={open}
        aria-controls={`det-${i.id}`}
        onClick={onToggle}
        onPointerEnter={(e) => {
          const tx = e.currentTarget.querySelector<HTMLElement>('.nm');
          if (tx && tx.scrollWidth > tx.clientWidth + 1)
            tipApi.show(e.currentTarget, { title: name, rows: [] });
        }}
        onPointerLeave={tipApi.hide}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const all = [
            ...(e.currentTarget
              .closest('#rList')
              ?.querySelectorAll<HTMLElement>('.ibtn') ?? []),
          ];
          const k = all.indexOf(e.currentTarget);
          all[
            Math.max(
              0,
              Math.min(all.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)),
            )
          ]?.focus();
        }}
      >
        <span className={`si ${st}`}>
          <Ico n={ST_ICO[st]} c="s14" />
        </span>
        <span className="nm cut" dir="auto">
          {name}
        </span>
        <span className="pm">
          <span dir="auto">{pkgName(i.pkg)}</span> ·{' '}
          {t('instOf', { a: num(i.seq), b: num(i.count) })}
        </span>
        <Amt minor={i.remaining} cur={i.currency} />
        <span className={`du ${st === 'over' ? 'over' : ''}`}>{dueTxt}</span>
      </button>
      <div className="idet" id={`det-${i.id}`} ref={detRef} inert>
        <div>
          <div className="in">
            {i.count > 1 ? (
              <div className="sched" aria-hidden="true">
                {Array.from({ length: i.count }, (_, k) => {
                  const s = k + 1;
                  const paid = s < i.seq;
                  const me = s === i.seq;
                  return (
                    <div
                      key={s}
                      className={`st ${paid ? 'paid' : ''} ${me ? `me ${st}` : ''}`}
                    >
                      <span className="d">
                        {paid ? <Ico n="check" /> : null}
                      </span>
                      <span>{s}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div className="ikv">
              <span className="k">{t('d_pkg')}</span>
              <span className="v" dir="auto">
                {pkgName(i.pkg)}
              </span>
              <span className="k">{t('d_due')}</span>
              <span className="v">
                {i.due == null ? (
                  <>
                    {t('d_notSet')}
                    <br />
                    <small style={{ color: 'var(--text2)', fontWeight: 500 }}>
                      {i.why === 'first' ? t('d_why1') : t('d_whyA')}
                    </small>
                  </>
                ) : (
                  fdIso(i.due, 'wd')
                )}
              </span>
              <span className="k">{t('d_plan')}</span>
              <span className="v">
                <Amt minor={i.plan} cur={i.currency} />
              </span>
              <span className="k">{t('d_paid')}</span>
              <span className="v">
                <Amt minor={i.planPaid} cur={i.currency} />
              </span>
              <span className="k">{t('d_left')}</span>
              <span className="v">
                <Amt minor={left} cur={i.currency} />
              </span>
            </div>
            <div className="iact">
              <Link
                className="btn sm"
                href={`/payments/${i.subscriptionId}?workspace=${wsId}&client=${i.clientId}`}
              >
                <Ico n="ext" c="s14" />
                {t('openPay')}
              </Link>
              <Link
                className="btn ghost sm"
                href={`/clients/${i.clientId}?workspace=${wsId}`}
              >
                <Ico n="person" c="s14" />
                {t('openClient')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- commissions */
function Commissions({
  data,
  t,
  num,
  label,
}: {
  data: RevenueOverviewData;
  t: ChartText;
  num: (n: number) => string;
  label: { main: string; rng: string };
}) {
  const panels = data.commissions;
  return (
    <>
      <p className="note-line">
        <Ico n="shield" c="s14" />
        <span>{t('cmIntro')}</span>
        <span
          style={{
            marginInlineStart: 'auto',
            fontWeight: 600,
            color: 'var(--text)',
          }}
        >
          {label.main} · {label.rng}
        </span>
      </p>
      {panels === null ? (
        <div
          className="panel err"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '16px 20px',
            fontSize: 13,
          }}
        >
          <span>{t('errCol')}</span>
        </div>
      ) : (
        <div className="cgrid">
          {panels.map((C) => (
            <div
              className="panel"
              key={C.currency}
              style={{ ['--cc' as string]: `var(--cur-${C.currency})` }}
            >
              <h3>
                <span className="cdot" />
                {C.currency}{' '}
                <span
                  style={{
                    color: 'var(--text2)',
                    fontWeight: 500,
                    fontSize: 12.5,
                  }}
                >
                  {t(`cur_${C.currency}`) === `cur_${C.currency}`
                    ? ''
                    : t(`cur_${C.currency}`)}
                </span>
              </h3>
              {!C.rows.length ? (
                <p className="pk-empty" style={{ padding: '8px 12px 16px' }}>
                  {t('cmNone')}
                </p>
              ) : (
                <>
                  <div
                    className="ctwrap"
                    role="region"
                    tabIndex={0}
                    aria-label={`${t('tab_cm')} ${C.currency}`}
                  >
                    <table className="ctable">
                      <thead>
                        <tr>
                          <th scope="col">{t('cm_pkg')}</th>
                          <th className="n" scope="col">
                            {t('cm_col')}
                          </th>
                          <th className="n" scope="col">
                            {t('cm_rate')}
                          </th>
                          <th className="n" scope="col">
                            {t('cm_amt')}
                          </th>
                          <th className="n" scope="col">
                            {t('cm_conv')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {C.rows.map((r) => (
                          <tr key={r.id}>
                            <td dir="auto">{r.label}</td>
                            <td className="n">
                              <Amt minor={r.collected} cur={C.currency} />
                            </td>
                            <td className="n tnum">
                              {r.rate == null ? '—' : `${r.rate}%`}
                            </td>
                            <td className="n">
                              <Amt minor={r.commission} cur={C.currency} />
                            </td>
                            <td className="n">
                              {r.converted == null ? (
                                '—'
                              ) : (
                                <Amt minor={r.converted} cur="EGP" />
                              )}
                              {r.pending ? (
                                <>
                                  <br />
                                  <span className="pend">
                                    <Ico n="hour" c="s12" />
                                    {t('pendN', { n: num(r.pending) })}
                                  </span>
                                </>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>{t('cmTotal')}</td>
                          <td className="n">
                            <Amt minor={C.collected} cur={C.currency} />
                          </td>
                          <td />
                          <td className="n">
                            <Amt minor={C.commission} cur={C.currency} />
                          </td>
                          <td className="n">
                            <Amt minor={C.converted} cur="EGP" />
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  {C.pending ? (
                    <p className="note-line" style={{ padding: '8px 12px' }}>
                      <Ico n="hour" c="s14" />
                      {t('cmPartial', { n: num(C.pending) })}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export { compact };
