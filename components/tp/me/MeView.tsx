'use client';

/*
 * Trainer My Work Redesign (/me — شغلي).
 * Modular personal performance & compensation dashboard:
 *   1. PageHeader + PO-parity Month Stepper (clamped to the 12 authorized months)
 *   2. Unified 4-tile KPI strip (My clients w/ proportional bar, Open workload, Follow-ups, Points)
 *   3. Balanced Bento row: Compensation (hero total, breakdown, Recharts 6-month history distinguishing
 *      approved vs genuine zero vs unapproved) + Check-in Follow-ups (Recharts stacked weekly chart)
 *   4. Performance Points 3×2 category grid (no horizontal divider lines) + InfoTooltip & rules
 * Strictly preserves all authorized metrics, date semantics, privacy rules (never other staff,
 * or strikes), and static formatting for financial totals. Points of a closed month go into the next salary (spec 027,
 * 2026-12-25); the amount comes from payroll, never from a sum made here.
 */
import NumberFlow from '@number-flow/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Info,
  ListTodo,
  Lock,
  Table2,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import type { MeData, PayMonth } from '../../../lib/trainer-portal/me-load';
import { adjustmentAmount } from '../../../lib/workforce/my-adjustments';
import { tpHref } from '../../../lib/trainer-portal/navigation';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { PageHeader } from '../../ds/PageHeader';
import { useShellCopy } from '../../shell/wo/hooks';
import { num } from '../../team/bits';
import { useTpPreview } from '../shell/preview';
import './me.css';

const COPY = {
  en: {
    title: 'My work',
    subtitle: 'Your clients, pay, and performance — visible only to you.',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    thisMonth: 'This month',
    myClients: 'My clients',
    noClients: 'No clients assigned yet.',
    clientsUnavailable: 'Client count unavailable.',
    open: 'Open workload',
    overdue: 'overdue',
    plansShort: 'plans',
    checkinsShort: 'check-ins',
    foodShort: 'food',
    goPriorities: 'Go to Priorities',
    followTitle: 'Check-in follow-ups',
    weeklyBreakdown: 'Weekly breakdown',
    submitted: 'Sent',
    done: 'Followed up',
    onTime: 'On time',
    lateOther: 'After 24h',
    openNow: 'waiting for you now',
    openNowTitle: 'Waiting now',
    openUnavailable: 'Open work unavailable.',
    followUnavailable: 'Follow-ups didn’t load for this month.',
    noFollowups: 'No check-ins were sent this month yet.',
    week: 'W{n}',
    weekLong: 'Week {n}',
    pay: 'Compensation',
    basic: 'Basic salary',
    notSet: 'Not set yet',
    approved: 'Approved',
    approvedTotal: 'Approved total',
    pending: 'Pending approval',
    pendingHint: 'The approved total appears once this month is finalized.',
    payError: 'Pay for this month didn’t load.',
    history: 'Last 6 months',
    historyPending: 'Not approved yet',
    historyZero: 'Approved · 0',
    payNote:
      'Basic salary is set once for you, not per workspace. If your points have a value, a closed month’s points are added to the next month’s salary.',
    points: 'Performance points',
    pointsUnavailable: 'Points for this month didn’t load.',
    pointsTotal: 'Total',
    pointsSoFar: 'In progress',
    pointsFinal: 'Final',
    pointsInfo:
      'Points reflect eligible new clients and delivery timeliness. Once a month closes, points above zero can add to the next salary. Points below zero never lower the basic salary.',
    cat: {
      earned: 'New clients',
      transformationFeedback: 'Transformation feedback',
      planDelay: 'Late initial plans',
      checkinDelay: 'Late follow-ups',
      refundReversal: 'Refund reversals',
      poAdjustment: 'Owner adjustments',
    },
    incentives: 'Incentives',
    pointsPay: 'Points incentive',
    deductions: 'Deductions',
    none: 'None',
    reasons: 'Why your salary changed',
    reasonsError: 'The reasons didn’t load. Refresh the page to try again.',
    noReason: 'No reason was written',
    pointsHow: 'How points work',
    rulePlus: '+1 for each eligible new client, once.',
    rulePlan: '−1 when initial plans are delivered after their deadline.',
    ruleFollow: '−0.5 when a check-in follow-up is late.',
    ruleClient: 'Nothing counts against you when the client is late.',
    ruleNone: 'Renewals and ordinary plan edits don’t add points.',
    showTable: 'Show as table',
    hideTable: 'Hide table',
    monthCol: 'Month',
    valueCol: 'Amount',
    statusCol: 'Status',
    weekCol: 'Week',
  },
  ar: {
    title: 'شغلي',
    subtitle: 'عملاءك ومرتبك وأداؤك — إنت بس اللي بتشوف ده.',
    prevMonth: 'الشهر اللي فات',
    nextMonth: 'الشهر الجاي',
    thisMonth: 'الشهر ده',
    myClients: 'عملائي',
    noClients: 'مفيش عملاء متسجلين باسمك لسه.',
    clientsUnavailable: 'عدد العملاء مش متاح.',
    open: 'المهام المفتوحة',
    overdue: 'متأخر',
    plansShort: 'خطط',
    checkinsShort: 'متابعات',
    foodShort: 'بدائل',
    goPriorities: 'روح للأولويات',
    followTitle: 'متابعات الشهر',
    weeklyBreakdown: 'التوزيع الأسبوعي',
    submitted: 'اتبعتت',
    done: 'اتراجعت',
    onTime: 'في ميعادها',
    lateOther: 'بعد 24 س',
    openNow: 'مستنياك دلوقتي',
    openNowTitle: 'مستنياك دلوقتي',
    openUnavailable: 'المهام المفتوحة مش متاحة.',
    followUnavailable: 'المتابعات ماتحمّلتش للشهر ده.',
    noFollowups: 'مفيش متابعات اتبعتت الشهر ده لسه.',
    week: 'أ{n}',
    weekLong: 'أسبوع {n}',
    pay: 'المرتب',
    basic: 'المرتب الأساسي',
    notSet: 'لسه ماتحددش',
    approved: 'اتعتمد',
    approvedTotal: 'الإجمالي المعتمد',
    pending: 'لسه ماتعتمدش',
    pendingHint: 'الإجمالي المعتمد هيظهر لما الشهر يتقفل ويتعتمد.',
    payError: 'مرتب الشهر ده ماتحمّلش.',
    history: 'آخر 6 شهور',
    historyPending: 'لسه ماتعتمدش',
    historyZero: 'معتمد · 0',
    payNote:
      'المرتب الأساسي بيتحدد ليك مرة واحدة، مش لكل جيم. لو نقطك ليها قيمة، نقط الشهر بعد ما يتقفل بتتضاف لمرتب الشهر اللي بعده.',
    points: 'نقط الأداء',
    pointsUnavailable: 'نقط الشهر ده ماتحمّلتش.',
    pointsTotal: 'الإجمالي',
    pointsSoFar: 'لحد دلوقتي',
    pointsFinal: 'نهائي',
    pointsInfo:
      'النقط بتعكس العملاء الجداد المستحقين والالتزام بالمواعيد. لما الشهر يتقفل، النقط اللي فوق الصفر ممكن تزوّد المرتب اللي بعده. النقط اللي تحت الصفر عمرها ما بتقلل المرتب الأساسي.',
    cat: {
      earned: 'عملاء جداد',
      transformationFeedback: 'تقييم التحوّل',
      planDelay: 'خطط أولى متأخرة',
      checkinDelay: 'متابعات متأخرة',
      refundReversal: 'استرداد فلوس',
      poAdjustment: 'تعديلات صاحب الجيم',
    },
    incentives: 'الحوافز',
    pointsPay: 'حافز النقط',
    deductions: 'الخصومات',
    none: 'مفيش',
    reasons: 'مرتبك اتغيّر ليه',
    reasonsError: 'الأسباب ماحمّلتش. حدّث الصفحة وجرّب تاني.',
    noReason: 'مفيش سبب مكتوب',
    pointsHow: 'النقط بتتحسب إزاي',
    rulePlus: '+1 لكل عميل جديد مستحق، مرة واحدة.',
    rulePlan: '−1 لما الخطط الأولى تتسلّم بعد ميعادها.',
    ruleFollow: '−0.5 لما متابعة تتأخر.',
    ruleClient: 'مفيش حاجة بتتحسب عليك لما العميل يتأخر.',
    ruleNone: 'التجديدات وتعديلات الخطة العادية مابتزودش نقط.',
    showTable: 'اعرض كجدول',
    hideTable: 'اخفي الجدول',
    monthCol: 'الشهر',
    valueCol: 'المبلغ',
    statusCol: 'الحالة',
    weekCol: 'الأسبوع',
  },
} as const;
type C = (typeof COPY)['en'] | (typeof COPY)['ar'];

const POINT_ORDER = [
  'earned',
  'transformationFeedback',
  'planDelay',
  'checkinDelay',
  'refundReversal',
  'poAdjustment',
] as const;

const LOAD_PARTS = [
  { key: 'active', labelKey: 'loadActive' },
  { key: 'expiring', labelKey: 'loadExpiring' },
  { key: 'waiting', labelKey: 'loadWaiting' },
  { key: 'frozen', labelKey: 'loadFrozen' },
  { key: 'expired', labelKey: 'loadExpired' },
] as const;

/** Points are scale-2 decimal strings: show "+6", "−0.5", "0" without float math. */
function signed(value: string): string {
  const negative = value.startsWith('-');
  const abs = (negative ? value.slice(1) : value).replace(/\.?0+$/, '') || '0';
  if (abs === '0') return '0';
  return `${negative ? '−' : '+'}${abs}`;
}

export function MeView({
  data,
  workspaceId,
}: {
  data: MeData;
  workspaceId: string;
}) {
  const { locale, dir } = useShellCopy();
  const ar = locale === 'ar';
  const c = COPY[ar ? 'ar' : 'en'];
  const t = tpCopy(locale);
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/me';
  const reduce = useReducedMotion() ?? false;
  const tag = ar ? 'ar-EG-u-nu-latn' : 'en-GB';

  const monthName = (m: string, style: 'long' | 'short' = 'long') =>
    new Intl.DateTimeFormat(tag, {
      month: style,
      year: style === 'long' ? 'numeric' : undefined,
      timeZone: 'UTC',
    }).format(new Date(`${m}T00:00:00Z`));

  const money = (v: string, currency: string | null) =>
    new Intl.NumberFormat(tag, {
      style: currency ? 'currency' : 'decimal',
      currency: currency ?? undefined,
      maximumFractionDigits: 2,
      minimumFractionDigits: Number(v) % 1 === 0 ? 0 : 2,
    }).format(Number(v));

  /** The sign belongs to the number: in Arabic both stay together, left to right, with the currency after them. */
  const withSign = (sign: string, amount: string) =>
    locale === 'ar'
      ? amount.replace(/\d[\d,.]*/, (v) => `\u2066${sign}${v}\u2069`)
      : sign + amount;
  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const [y, m] = data.currentMonth.split('-').map(Number);
        return new Date(Date.UTC(y!, m! - 1 - i, 1)).toISOString().slice(0, 10);
      }),
    [data.currentMonth],
  );
  const monthIdx = months.indexOf(data.month);
  const canPrev = monthIdx >= 0 && monthIdx < months.length - 1;
  const canNext = monthIdx > 0;
  const isCurrentMonth = data.month === data.currentMonth;

  const setMonth = (m: string) => {
    const q = new URLSearchParams(
      typeof window !== 'undefined' ? window.location.search : '',
    );
    if (m === data.currentMonth) q.delete('month');
    else q.set('month', m.slice(0, 7));
    router.push(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false });
  };

  const load = data.mine?.clients ?? null;
  const open = data.mine?.open ?? null;
  const pay = data.pay[0];
  const hasApprovedTotal = Boolean(pay?.approved && pay?.approvedTotal);
  const heroPayLabel = hasApprovedTotal ? c.approvedTotal : c.basic;
  const heroPayValue =
    pay?.status === 'ok'
      ? hasApprovedTotal
        ? money(pay.approvedTotal!, pay.currency)
        : pay.basic
          ? money(pay.basic, pay.currency)
          : null
      : null;

  return (
    <main className="tp-mw" dir={dir} data-tour="tp-my-workload">
      <PageHeader
        icon={<Gauge />}
        title={c.title}
        titleTestId="tp-title"
        subtitle={`${c.subtitle} · ${monthName(data.month)}`}
        actions={
          <div className="tp-mw-head-actions">
            {!isCurrentMonth ? (
              <button
                type="button"
                className="tp-mw-now-btn"
                onClick={() => setMonth(data.currentMonth)}
              >
                {c.thisMonth}
              </button>
            ) : null}
            <div
              className="tp-mw-month"
              role="group"
              aria-label={monthName(data.month)}
            >
              <button
                type="button"
                className="tp-mw-month-btn"
                aria-label={c.prevMonth}
                disabled={!canPrev}
                onClick={() => canPrev && setMonth(months[monthIdx + 1]!)}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="tp-mw-flip"
                />
              </button>
              <span className="tp-mw-month-label">{monthName(data.month)}</span>
              <button
                type="button"
                className="tp-mw-month-btn"
                aria-label={c.nextMonth}
                disabled={!canNext}
                onClick={() => canNext && setMonth(months[monthIdx - 1]!)}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="tp-mw-flip"
                />
              </button>
            </div>
          </div>
        }
      />

      {/* Row 1: 4-tile KPI Strip */}
      <section className="tp-mw-kpis" aria-label={c.title}>
        {/* KPI 1: My clients */}
        <article className="tp-mw-kpi">
          <div className="tp-mw-kpi-top">
            <span className="tp-mw-kpi-label">
              <Users size={15} aria-hidden="true" />
              {c.myClients}
            </span>
          </div>
          {!load ? (
            <p className="tp-mw-card-sub">{c.clientsUnavailable}</p>
          ) : (
            <>
              <div className="tp-mw-kpi-val-row">
                <span className="tp-mw-kpi-val">
                  {reduce ? (
                    num(load.total, locale)
                  ) : (
                    <NumberFlow value={load.total} />
                  )}
                </span>
              </div>
              {load.total > 0 ? (
                <>
                  <div className="tp-mw-bar-track" aria-hidden="true">
                    {LOAD_PARTS.filter((p) => load[p.key] > 0).map((p) => (
                      <span
                        key={p.key}
                        className="tp-mw-bar-seg"
                        data-part={p.key}
                        style={{ flexGrow: load[p.key] }}
                      />
                    ))}
                  </div>
                  <div className="tp-mw-kpi-meta">
                    {LOAD_PARTS.filter((p) => load[p.key] > 0).map((p) => (
                      <span
                        key={p.key}
                        className="tp-mw-legend-dot"
                        data-part={p.key}
                      >
                        {t[p.labelKey]} <b>{num(load[p.key], locale)}</b>
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="tp-mw-card-sub">{c.noClients}</p>
              )}
            </>
          )}
        </article>

        {/* KPI 2: Open workload */}
        <article className="tp-mw-kpi">
          <div className="tp-mw-kpi-top">
            <span className="tp-mw-kpi-label">
              <ListTodo size={15} aria-hidden="true" />
              {c.open}
            </span>
            {open && open.overdue > 0 ? (
              <span className="tp-mw-pill" data-tone="bad">
                {num(open.overdue, locale)} {c.overdue}
              </span>
            ) : null}
          </div>
          {open ? (
            <div className="tp-mw-kpi-val-row">
              <span className="tp-mw-kpi-val">
                {reduce ? (
                  num(open.plan + open.followup + open.food, locale)
                ) : (
                  <NumberFlow value={open.plan + open.followup + open.food} />
                )}
              </span>
            </div>
          ) : (
            <p className="tp-mw-card-sub">{c.openUnavailable}</p>
          )}
          <div className="tp-mw-kpi-meta">
            {open ? (
              <>
                <span>
                  <b>{num(open.plan, locale)}</b> {c.plansShort}
                </span>
                <span>
                  <b>{num(open.followup, locale)}</b> {c.checkinsShort}
                </span>
                <span>
                  <b>{num(open.food, locale)}</b> {c.foodShort}
                </span>
              </>
            ) : null}
            <Link
              className="tp-mw-link"
              href={tpHref('priorities', workspaceId, preview)}
            >
              {c.goPriorities}
              <ArrowRight size={12} aria-hidden="true" className="tp-mw-flip" />
            </Link>
          </div>
        </article>

        {/* KPI 3: Month follow-ups */}
        <article className="tp-mw-kpi">
          <div className="tp-mw-kpi-top">
            <span className="tp-mw-kpi-label">
              <CalendarCheck2 size={15} aria-hidden="true" />
              {c.followTitle}
            </span>
          </div>
          {data.followups.status !== 'ok' ? (
            <p className="tp-mw-card-sub">{c.followUnavailable}</p>
          ) : (
            <>
              <div className="tp-mw-kpi-val-row">
                <span className="tp-mw-kpi-val">
                  {reduce ? (
                    num(data.followups.done, locale)
                  ) : (
                    <NumberFlow value={data.followups.done} />
                  )}
                </span>
                <span className="tp-mw-kpi-of">
                  / {num(data.followups.submitted, locale)}
                </span>
              </div>
              <div className="tp-mw-kpi-meta">
                <span>
                  <b>{num(data.followups.onTime, locale)}</b> {c.onTime}
                </span>
              </div>
              {/* A fact of its own: by whose coach I am now, not by who was when it was sent, so it is no part of the sum above. */}
              {open ? (
                <div className="tp-mw-kpi-meta tp-mw-kpi-apart">
                  <span>
                    <b>{num(open.followup, locale)}</b> {c.openNow}
                  </span>
                </div>
              ) : null}
            </>
          )}
        </article>

        {/* KPI 4: Points this month */}
        <article className="tp-mw-kpi">
          <div className="tp-mw-kpi-top">
            <span className="tp-mw-kpi-label">
              <Lock size={15} aria-hidden="true" />
              {c.points}
            </span>
            {data.points.status === 'ok' ? (
              <span
                className="tp-mw-pill"
                data-tone={data.points.data.closed ? 'good' : 'info'}
              >
                {data.points.data.closed ? c.pointsFinal : c.pointsSoFar}
              </span>
            ) : null}
          </div>
          {data.points.status !== 'ok' ? (
            <p className="tp-mw-card-sub">{c.pointsUnavailable}</p>
          ) : (
            <>
              <div className="tp-mw-kpi-val-row">
                <span className="tp-mw-kpi-val" dir="ltr">
                  {signed(data.points.data.total)}
                </span>
              </div>
              <div className="tp-mw-kpi-meta">
                <span>{monthName(data.month)}</span>
              </div>
            </>
          )}
        </article>
      </section>

      {/* Row 2: Compensation & Check-in Follow-ups Bento */}
      <section className="tp-mw-bento">
        {/* Compensation Card */}
        <article
          className="tp-mw-card"
          aria-labelledby="tp-mw-pay-title"
          data-tour="tp-my-pay"
        >
          <header className="tp-mw-card-head">
            <h2 id="tp-mw-pay-title" className="tp-mw-card-title">
              <Wallet size={15} aria-hidden="true" />
              {c.pay} · {monthName(data.month)}
            </h2>
            {pay?.status === 'ok' ? (
              <span
                className="tp-mw-pill"
                data-tone={
                  pay.approved ? 'good' : pay.basic ? 'warn' : undefined
                }
              >
                {pay.approved ? c.approved : pay.basic ? c.pending : c.notSet}
              </span>
            ) : null}
          </header>

          {!pay || pay.status !== 'ok' ? (
            <div className="tp-mw-empty">{c.payError}</div>
          ) : (
            <>
              <div className="tp-mw-hero-money">
                <span className="tp-mw-hero-money-label">{heroPayLabel}</span>
                <span className="tp-mw-hero-money-val">
                  {heroPayValue ? (
                    <bdi dir="ltr">{heroPayValue}</bdi>
                  ) : (
                    <span className="tp-mw-card-sub">{c.notSet}</span>
                  )}
                </span>
                {!hasApprovedTotal ? (
                  <span className="tp-mw-card-sub">{c.pendingHint}</span>
                ) : null}
              </div>

              <dl className="tp-mw-fin-grid m-0">
                <div className="tp-mw-fin-cell">
                  <dt>{c.basic}</dt>
                  <dd data-tone={!pay.basic ? 'muted' : undefined}>
                    {pay.basic ? (
                      <bdi dir="ltr">{money(pay.basic, pay.currency)}</bdi>
                    ) : (
                      c.notSet
                    )}
                  </dd>
                </div>
                <div className="tp-mw-fin-cell">
                  <dt>{c.incentives}</dt>
                  <dd
                    data-tone={
                      data.extras.status === 'ok' &&
                      data.extras.incentives &&
                      Number(data.extras.incentives) > 0
                        ? 'good'
                        : 'muted'
                    }
                  >
                    {data.extras.status === 'ok' &&
                    data.extras.incentives &&
                    Number(data.extras.incentives) !== 0 ? (
                      <bdi dir="ltr">
                        {money(data.extras.incentives, data.extras.currency)}
                      </bdi>
                    ) : (
                      c.none
                    )}
                  </dd>
                </div>
                {data.extras.status === 'ok' &&
                data.extras.points &&
                Number(data.extras.points) > 0 ? (
                  <div className="tp-mw-fin-cell">
                    <dt>{c.pointsPay}</dt>
                    <dd data-tone="good">
                      <bdi dir="ltr">
                        {money(data.extras.points, data.extras.currency)}
                      </bdi>
                    </dd>
                  </div>
                ) : null}
                <div className="tp-mw-fin-cell">
                  <dt>{c.deductions}</dt>
                  <dd
                    data-tone={
                      data.extras.status === 'ok' &&
                      data.extras.deductions &&
                      Number(data.extras.deductions) > 0
                        ? 'warn'
                        : 'muted'
                    }
                  >
                    {data.extras.status === 'ok' &&
                    data.extras.deductions &&
                    Number(data.extras.deductions) !== 0 ? (
                      <bdi dir="ltr">
                        {money(data.extras.deductions, data.extras.currency)}
                      </bdi>
                    ) : (
                      c.none
                    )}
                  </dd>
                </div>
              </dl>

              {data.reasons === null ? (
                <p className="tp-mw-card-sub m-0" role="status">
                  {c.reasonsError}
                </p>
              ) : data.reasons.length ? (
                <section className="tp-mw-why">
                  <h3>{c.reasons}</h3>
                  <ul>
                    {data.reasons.map((r, i) => (
                      <li key={`${r.on}${i}`}>
                        <span dir="auto">{r.reason ?? c.noReason}</span>
                        <bdi>
                          {withSign(
                            r.amountMinor.startsWith('-') ? '−' : '+',
                            money(adjustmentAmount(r.amountMinor), r.currency),
                          )}
                        </bdi>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <PayHistoryChart
                c={c}
                pay={data.pay}
                monthName={monthName}
                money={money}
                reduce={reduce}
              />
            </>
          )}

          <p className="tp-mw-note">
            <Info size={14} aria-hidden="true" />
            <span>{c.payNote}</span>
          </p>
        </article>

        {/* Check-in Follow-ups Card */}
        <article className="tp-mw-card" aria-labelledby="tp-mw-ci-title">
          <header className="tp-mw-card-head">
            <h2 id="tp-mw-ci-title" className="tp-mw-card-title">
              <CalendarCheck2 size={15} aria-hidden="true" />
              {c.followTitle}
            </h2>
            {data.followups.status === 'ok' && data.followups.submitted > 0 ? (
              <span className="tp-mw-pill" data-tone="info">
                {num(data.followups.done, locale)} /{' '}
                {num(data.followups.submitted, locale)}
              </span>
            ) : null}
          </header>

          {data.followups.status !== 'ok' ? (
            <div className="tp-mw-empty">{c.followUnavailable}</div>
          ) : data.followups.submitted === 0 ? (
            <div className="tp-mw-empty">
              <CalendarCheck2 size={22} aria-hidden="true" />
              <span>{c.noFollowups}</span>
            </div>
          ) : (
            <FollowupAnalytics
              c={c}
              f={data.followups}
              open={open?.followup ?? null}
              locale={locale}
              reduce={reduce}
            />
          )}
        </article>
      </section>

      {/* Row 3: Performance Points & Policy */}
      <section className="tp-mw-points-row">
        <article className="tp-mw-card" aria-labelledby="tp-mw-pts-title">
          <header className="tp-mw-card-head">
            <div className="flex items-center gap-1.5">
              <h2 id="tp-mw-pts-title" className="tp-mw-card-title">
                <Lock size={15} aria-hidden="true" />
                {c.points}
              </h2>
              <InfoTooltip label={c.points} text={c.pointsInfo} />
            </div>
            {data.points.status === 'ok' ? (
              <span
                className="tp-mw-pill"
                data-tone={data.points.data.closed ? 'good' : 'info'}
              >
                {data.points.data.closed ? c.pointsFinal : c.pointsSoFar}
              </span>
            ) : null}
          </header>

          {data.points.status !== 'ok' ? (
            <div className="tp-mw-empty">{c.pointsUnavailable}</div>
          ) : (
            <>
              <div className="tp-mw-pts-head">
                <span className="tp-mw-pts-total" dir="ltr">
                  {signed(data.points.data.total)}
                </span>
                <span className="tp-mw-card-sub">
                  {c.pointsTotal} · {monthName(data.month)}
                </span>
              </div>
              <dl className="tp-mw-pts-grid">
                {POINT_ORDER.map((key) => {
                  const value =
                    data.points.status === 'ok'
                      ? data.points.data.categories[key]
                      : '0.00';
                  const numeric = Number(value);
                  const sign =
                    numeric > 0 ? 'plus' : numeric < 0 ? 'minus' : 'zero';
                  return (
                    <div
                      key={key}
                      className="tp-mw-pt-cell"
                      data-sign={sign}
                      data-zero={numeric === 0 || undefined}
                    >
                      <dt>{c.cat[key]}</dt>
                      <dd dir="ltr">{signed(value)}</dd>
                    </div>
                  );
                })}
              </dl>
            </>
          )}
        </article>

        <article className="tp-mw-card" aria-labelledby="tp-mw-rules-title">
          <header className="tp-mw-card-head">
            <h2 id="tp-mw-rules-title" className="tp-mw-card-title">
              {c.pointsHow}
            </h2>
          </header>
          <ul className="tp-mw-rules">
            <li data-sign="plus">{c.rulePlus}</li>
            <li data-sign="minus">{c.rulePlan}</li>
            <li data-sign="minus">{c.ruleFollow}</li>
            <li>{c.ruleClient}</li>
            <li>{c.ruleNone}</li>
          </ul>
        </article>
      </section>
    </main>
  );
}

function PayHistoryChart({
  c,
  pay,
  monthName,
  money,
  reduce,
}: {
  c: C;
  pay: PayMonth[];
  monthName: (m: string, style?: 'long' | 'short') => string;
  money: (v: string, currency: string | null) => string;
  reduce: boolean;
}) {
  const [showTable, setShowTable] = useState(false);
  const ordered = useMemo(() => [...pay].reverse(), [pay]);
  const chartData = useMemo(
    () =>
      ordered.map((p) => {
        const isApproved = Boolean(p.approved && p.approvedTotal !== null);
        const amount = isApproved ? Number(p.approvedTotal) : null;
        return {
          month: p.month,
          label: monthName(p.month, 'short'),
          fullLabel: monthName(p.month, 'long'),
          approved: isApproved,
          value: amount,
          formatted: isApproved
            ? money(p.approvedTotal!, p.currency)
            : c.historyPending,
        };
      }),
    [ordered, monthName, money, c.historyPending],
  );
  const hasAnyApproved = chartData.some(
    (d) => d.approved && d.value !== null && d.value > 0,
  );
  const currency = pay.find((p) => p.currency)?.currency ?? null;

  return (
    <div className="grid gap-2.5">
      <div className="tp-mw-chart-head">
        <span className="tp-mw-card-title">{c.history}</span>
        <ul className="tp-mw-chart-legend" aria-hidden="true">
          <li>
            <span className="tp-mw-swatch" data-tone="pay" />
            {c.approved}
          </li>
          <li>
            <span className="tp-mw-swatch" data-tone="pending" />
            {c.historyPending}
          </li>
        </ul>
      </div>

      <div className="tp-mw-chart-box" role="img" aria-label={c.history}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            barCategoryGap="28%"
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--separator)"
              strokeOpacity={0.5}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--label-2)', fontSize: 12 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={48}
              domain={[0, hasAnyApproved ? 'auto' : 1]}
              tick={{ fill: 'var(--label-2)', fontSize: 12 }}
              tickFormatter={(v: number) =>
                hasAnyApproved
                  ? v >= 1000
                    ? `${Math.round(v / 100) / 10}k`
                    : String(v)
                  : v === 0
                    ? '0'
                    : ''
              }
            />
            <Tooltip
              cursor={{ fill: 'var(--fill-4)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]?.payload as (typeof chartData)[number];
                return (
                  <div className="tp-mw-tooltip">
                    <b>{row.fullLabel}</b>
                    <span dir="ltr">{row.formatted}</span>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="value"
              radius={[6, 6, 0, 0]}
              maxBarSize={44}
              isAnimationActive={!reduce}
              animationDuration={300}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.month}
                  fill={entry.approved ? 'var(--tint)' : 'var(--fill-2)'}
                  fillOpacity={entry.approved ? 1 : 0.45}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <button
        type="button"
        className="tp-mw-toggle"
        aria-expanded={showTable}
        onClick={() => setShowTable((v) => !v)}
      >
        <Table2 size={14} aria-hidden="true" />
        {showTable ? c.hideTable : c.showTable}
        <ChevronDown
          size={14}
          aria-hidden="true"
          style={{
            transform: showTable ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: reduce ? 'none' : 'transform 160ms ease',
          }}
        />
      </button>

      <AnimatePresence initial={false}>
        {showTable ? (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduce ? 0 : 0.16 }}
            className="tp-mw-table-wrap"
          >
            <table className="tp-mw-table">
              <thead>
                <tr>
                  <th scope="col">{c.monthCol}</th>
                  <th scope="col">{c.statusCol}</th>
                  <th scope="col">{c.valueCol}</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((p) => {
                  const approved = Boolean(
                    p.approved && p.approvedTotal !== null,
                  );
                  return (
                    <tr key={p.month}>
                      <th scope="row">{monthName(p.month)}</th>
                      <td>
                        {approved ? c.approved : p.basic ? c.pending : c.notSet}
                      </td>
                      <td dir="ltr">
                        {approved
                          ? money(p.approvedTotal!, p.currency ?? currency)
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function FollowupAnalytics({
  c,
  f,
  open,
  locale,
  reduce,
}: {
  c: C;
  f: Extract<MeData['followups'], { status: 'ok' }>;
  /** Waiting with my clients now, whatever month is shown. */
  open: number | null;
  locale: 'en' | 'ar';
  reduce: boolean;
}) {
  const [showTable, setShowTable] = useState(false);
  const weeks = useMemo(
    () =>
      f.weeks
        .filter((w, i) => i < 4 || w.done > 0)
        .map((w, i) => ({
          label: c.week.replace('{n}', num(i + 1, locale)),
          fullLabel: c.weekLong.replace('{n}', num(i + 1, locale)),
          done: w.done,
          onTime: w.onTime,
          late: Math.max(0, w.done - w.onTime),
        })),
    [f.weeks, c.week, c.weekLong, locale],
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <dl className="tp-mw-stat-row m-0">
        <div className="tp-mw-stat-cell">
          <dt>{c.submitted}</dt>
          <dd>{num(f.submitted, locale)}</dd>
        </div>
        <div className="tp-mw-stat-cell">
          <dt>{c.done}</dt>
          <dd>{num(f.done, locale)}</dd>
        </div>
        <div className="tp-mw-stat-cell">
          <dt>{c.onTime}</dt>
          <dd>{num(f.onTime, locale)}</dd>
        </div>
        {open === null ? null : (
          <div className="tp-mw-stat-cell">
            <dt>{c.openNowTitle}</dt>
            <dd>{num(open, locale)}</dd>
          </div>
        )}
      </dl>

      <div className="tp-mw-chart-head">
        <span className="tp-mw-card-sub">{c.weeklyBreakdown}</span>
        <ul className="tp-mw-chart-legend" aria-hidden="true">
          <li>
            <span className="tp-mw-swatch" />
            {c.onTime}
          </li>
          <li>
            <span className="tp-mw-swatch" data-tone="late" />
            {c.lateOther}
          </li>
        </ul>
      </div>

      <div
        className="tp-mw-chart-box tp-mw-chart-fill"
        role="img"
        aria-label={c.followTitle}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={weeks}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            barCategoryGap="36%"
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--separator)"
              strokeOpacity={0.5}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--label-2)', fontSize: 12 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={28}
              tick={{ fill: 'var(--label-2)', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'var(--fill-4)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]?.payload as (typeof weeks)[number];
                return (
                  <div className="tp-mw-tooltip">
                    <b>{row.fullLabel}</b>
                    <span>
                      {c.done}: {num(row.done, locale)}
                    </span>
                    <span>
                      {c.onTime}: {num(row.onTime, locale)}
                    </span>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="onTime"
              stackId="ci"
              fill="var(--sys-green)"
              radius={[4, 4, 0, 0]}
              maxBarSize={42}
              isAnimationActive={!reduce}
              animationDuration={300}
            />
            <Bar
              dataKey="late"
              stackId="ci"
              fill="var(--sys-orange)"
              radius={[4, 4, 0, 0]}
              maxBarSize={42}
              isAnimationActive={!reduce}
              animationDuration={300}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <button
        type="button"
        className="tp-mw-toggle"
        aria-expanded={showTable}
        onClick={() => setShowTable((v) => !v)}
      >
        <Table2 size={14} aria-hidden="true" />
        {showTable ? c.hideTable : c.showTable}
        <ChevronDown
          size={14}
          aria-hidden="true"
          style={{
            transform: showTable ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: reduce ? 'none' : 'transform 160ms ease',
          }}
        />
      </button>

      <AnimatePresence initial={false}>
        {showTable ? (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduce ? 0 : 0.16 }}
            className="tp-mw-table-wrap"
          >
            <table className="tp-mw-table">
              <thead>
                <tr>
                  <th scope="col">{c.weekCol}</th>
                  <th scope="col">{c.done}</th>
                  <th scope="col">{c.onTime}</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.fullLabel}>
                    <th scope="row">{w.fullLabel}</th>
                    <td>{num(w.done, locale)}</td>
                    <td>{num(w.onTime, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
