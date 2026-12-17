'use client';

/*
 * My work (T10-1, Decision D): one calm personal page, three questions.
 *   Workload  "What am I carrying?"     my clients by status, open responsibilities, follow-ups this month
 *   Pay       "What am I paid?"         own basic salary, approval state, six-month approved totals
 *   Points    "How is it measured?"     own totals by approved category (TP-BG-09) + how points work
 * Never: other staff, strike counts, reasons, adjustment records, points → money conversion.
 */
import {
  CalendarCheck2,
  ChevronDown,
  Info,
  Lock,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useShellCopy } from '../../shell/wo/hooks';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import { bucketOf } from '../../../lib/trainer-portal/model';
import type { MeData, PayMonth } from '../../../lib/trainer-portal/me-load';
import { tpHref } from '../../../lib/trainer-portal/navigation';
import { useTpPreview } from '../shell/preview';
import '../today/today.css';
import './me.css';

const COPY = {
  en: {
    title: 'My work',
    subtitle:
      'Your clients, your pay and how your work is measured — only you see this.',
    monthLabel: 'Month',
    workload: 'Workload',
    myClients: 'My clients',
    noClients: 'No clients are assigned to you in this workspace.',
    open: 'Open now',
    openOverdue: 'overdue',
    openPlans: 'Plans to deliver',
    openFollowups: 'Check-ins to review',
    openFood: 'Food requests',
    goPriorities: 'Go to Priorities',
    followTitle: 'Check-in follow-ups this month',
    submitted: 'Sent by your clients',
    done: 'Followed up',
    onTime: 'On time',
    stillOpen: 'Still open',
    followUnavailable: 'Follow-ups didn’t load.',
    week: 'Week {n}',
    weekTip: 'Week {n}: {d} followed up, {o} on time',
    noFollowups: 'No check-ins were sent this month yet.',
    pay: 'Pay',
    basic: 'Basic salary',
    notSet: 'Not set for this month yet',
    approved: 'Approved',
    approvedTotal: 'Approved total',
    pending: 'Not approved yet',
    pendingHint: 'The total appears once the month is approved.',
    payError: 'Pay for this month didn’t load.',
    history: 'Last 6 months',
    historyTip: '{m}: {v}',
    historyPending: '{m}: not approved yet',
    payNote:
      'Salary is set once for you, not per workspace. Points never turn into money automatically.',
    points: 'Points',
    pointsUnavailable: 'Your points for this month didn’t load.',
    pointsTotal: 'Total this month',
    pointsSoFar: 'So far — the month isn’t closed yet',
    pointsFinal: 'Final for this month',
    cat: {
      earned: 'New clients',
      transformationFeedback: 'Transformation feedback',
      planDelay: 'Late initial plans',
      checkinDelay: 'Late follow-ups',
      refundReversal: 'Refund reversals',
      poAdjustment: 'Owner adjustments',
    },
    incentives: 'Incentives',
    deductions: 'Deductions',
    none: 'None',
    pointsHow: 'How points work',
    rulePlus: '+1 for each eligible new client, once.',
    rulePlan: '−1 when initial plans are delivered after their deadline.',
    ruleFollow: '−0.5 when a check-in follow-up is late.',
    ruleClient: 'Nothing is counted against you when the client is late.',
    ruleNone: 'Renewals and ordinary plan edits don’t add points.',
    table: 'Show as table',
    monthCol: 'Month',
    valueCol: 'Amount',
    weekCol: 'Week',
  },
  ar: {
    title: 'شغلي',
    subtitle: 'عملاءك، مرتبك، وإزاي شغلك بيتقاس — إنت بس اللي بتشوف ده.',
    monthLabel: 'الشهر',
    workload: 'الشغل',
    myClients: 'عملائي',
    noClients: 'مفيش عملاء متسجلين باسمك في الجيم ده.',
    open: 'مفتوح دلوقتي',
    openOverdue: 'متأخر',
    openPlans: 'خطط لازم تتسلّم',
    openFollowups: 'متابعات تتراجع',
    openFood: 'طلبات بدائل',
    goPriorities: 'روح للأولويات',
    followTitle: 'متابعات الشهر ده',
    submitted: 'بعتها عملاءك',
    done: 'اتتابعت',
    onTime: 'في ميعادها',
    stillOpen: 'لسه مفتوحة',
    followUnavailable: 'المتابعات ماتحمّلتش.',
    week: 'أسبوع {n}',
    weekTip: 'أسبوع {n}: {d} اتتابعت، {o} في ميعادها',
    noFollowups: 'لسه مفيش متابعات اتبعتت الشهر ده.',
    pay: 'المرتب',
    basic: 'المرتب الأساسي',
    notSet: 'لسه ماتحددش للشهر ده',
    approved: 'اتعتمد',
    approvedTotal: 'الإجمالي المعتمد',
    pending: 'لسه ماتعتمدش',
    pendingHint: 'الإجمالي هيظهر لما الشهر يتعتمد.',
    payError: 'مرتب الشهر ده ماتحمّلش.',
    history: 'آخر 6 شهور',
    historyTip: '{m}: {v}',
    historyPending: '{m}: لسه ماتعتمدش',
    payNote:
      'المرتب بيتحدد ليك مرة واحدة، مش لكل جيم. النقط عمرها ما بتتحول لفلوس لوحدها.',
    points: 'النقط',
    pointsUnavailable: 'نقط الشهر ده ماتحمّلتش.',
    pointsTotal: 'إجمالي الشهر',
    pointsSoFar: 'لحد دلوقتي — الشهر لسه ماتقفلش',
    pointsFinal: 'نهائي للشهر ده',
    cat: {
      earned: 'عملاء جداد',
      transformationFeedback: 'تقييم التحوّل',
      planDelay: 'خطط أولى متأخرة',
      checkinDelay: 'متابعات متأخرة',
      refundReversal: 'استرداد فلوس',
      poAdjustment: 'تعديلات صاحب الجيم',
    },
    incentives: 'الحوافز',
    deductions: 'الخصومات',
    none: 'مفيش',
    pointsHow: 'النقط بتتحسب إزاي',
    rulePlus: '+1 لكل عميل جديد مستحق، مرة واحدة.',
    rulePlan: '−1 لما الخطط الأولى تتسلّم بعد ميعادها.',
    ruleFollow: '−0.5 لما متابعة تتأخر.',
    ruleClient: 'مفيش حاجة بتتحسب عليك لما العميل يتأخر.',
    ruleNone: 'التجديدات وتعديلات الخطة العادية مابتزودش نقط.',
    table: 'اعرض كجدول',
    monthCol: 'الشهر',
    valueCol: 'المبلغ',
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

/** Points are scale-2 decimal strings: show "+6", "−0.5", "0" without float maths. */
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
      maximumFractionDigits: 0,
    }).format(Number(v));

  const months = Array.from({ length: 12 }, (_, i) => {
    const [y, m] = data.currentMonth.split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1 - i, 1)).toISOString().slice(0, 10);
  });
  const setMonth = (m: string) => {
    const q = new URLSearchParams(window.location.search);
    if (m === data.currentMonth) q.delete('month');
    else q.set('month', m.slice(0, 7));
    router.push(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false });
  };

  const mineItems = (data.today?.items ?? []).filter(
    (i) => i.mine && i.kind !== 'awaiting',
  );
  const now = data.now;
  const overdue = mineItems.filter(
    (i) => bucketOf(i, now) === 'overdue',
  ).length;
  const byKind = (k: string) => mineItems.filter((i) => i.kind === k).length;
  const load = data.today?.load ?? null;
  const pay = data.pay[0];

  return (
    <div className="tp-me" dir={dir} data-tour="tp-my-workload">
      <header className="tp-me-head">
        <div className="grid gap-1">
          <h1 className="tp-page-title" data-tour="tp-title">
            {c.title}
          </h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {c.subtitle}
          </p>
        </div>
        <label className="tp-me-month">
          <span className="sr-only">{c.monthLabel}</span>
          <select value={data.month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden />
        </label>
      </header>

      {/* Workload */}
      <section className="tp-me-section" aria-labelledby="tp-me-work">
        <h2 id="tp-me-work" className="tp-me-h2">
          <Users size={18} aria-hidden />
          {c.workload}
        </h2>
        <div className="tp-me-grid">
          <article className="tp-card tp-me-card">
            <h3 className="tp-card-title">{c.myClients}</h3>
            {!load || load.total === 0 ? (
              <p className="m-0 text-subheadline text-label-secondary">
                {c.noClients}
              </p>
            ) : (
              <>
                <p className="tp-me-big">{load.total}</p>
                <dl className="tp-me-split">
                  {(
                    [
                      ['active', t.loadActive],
                      ['expiring', t.loadExpiring],
                      ['frozen', t.loadFrozen],
                      ['waiting', t.loadWaiting],
                      ['expired', t.loadExpired],
                    ] as const
                  ).map(([key, label]) =>
                    load[key] ? (
                      <div key={key}>
                        <dt>{label}</dt>
                        <dd>{load[key]}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              </>
            )}
          </article>

          <article className="tp-card tp-me-card">
            <h3 className="tp-card-title">{c.open}</h3>
            <p className="tp-me-big">
              {mineItems.length}
              {overdue ? (
                <span className="tp-me-flag">
                  {overdue} {c.openOverdue}
                </span>
              ) : null}
            </p>
            <dl className="tp-me-split">
              <div>
                <dt>{c.openPlans}</dt>
                <dd>{byKind('plan')}</dd>
              </div>
              <div>
                <dt>{c.openFollowups}</dt>
                <dd>{byKind('followup')}</dd>
              </div>
              <div>
                <dt>{c.openFood}</dt>
                <dd>{byKind('food')}</dd>
              </div>
            </dl>
            <Link
              className="tp-me-link"
              href={tpHref('priorities', workspaceId, preview)}
            >
              {c.goPriorities}
            </Link>
          </article>

          <article className="tp-card tp-me-card tp-me-wide">
            <h3 className="tp-card-title">
              <CalendarCheck2 size={16} aria-hidden />
              {c.followTitle}
            </h3>
            {data.followups.status !== 'ok' ? (
              <p className="m-0 text-subheadline text-label-secondary">
                {c.followUnavailable}
              </p>
            ) : data.followups.submitted === 0 ? (
              <p className="m-0 text-subheadline text-label-secondary">
                {c.noFollowups}
              </p>
            ) : (
              <FollowupChart c={c} f={data.followups} />
            )}
          </article>
        </div>
      </section>

      {/* Pay */}
      <section
        className="tp-me-section"
        aria-labelledby="tp-me-pay"
        data-tour="tp-my-pay"
      >
        <h2 id="tp-me-pay" className="tp-me-h2">
          <Wallet size={18} aria-hidden />
          {c.pay}
        </h2>
        <div className="tp-me-grid">
          <article className="tp-card tp-me-card">
            <h3 className="tp-card-title">{monthName(data.month)}</h3>
            {!pay || pay.status !== 'ok' ? (
              <p className="m-0 text-subheadline text-label-secondary">
                {c.payError}
              </p>
            ) : (
              <dl className="tp-me-pay">
                <div>
                  <dt>{c.basic}</dt>
                  <dd className="tp-me-money">
                    {pay.basic ? (
                      money(pay.basic, pay.currency)
                    ) : (
                      <span className="tp-muted">{c.notSet}</span>
                    )}
                  </dd>
                </div>
                {data.extras.status === 'ok' ? (
                  <>
                    <div>
                      <dt>{c.incentives}</dt>
                      <dd className="tp-me-money tp-me-money-sm">
                        {data.extras.incentives &&
                        Number(data.extras.incentives) !== 0 ? (
                          money(data.extras.incentives, data.extras.currency)
                        ) : (
                          <span className="tp-muted">{c.none}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{c.deductions}</dt>
                      <dd className="tp-me-money tp-me-money-sm">
                        {data.extras.deductions &&
                        Number(data.extras.deductions) !== 0 ? (
                          money(data.extras.deductions, data.extras.currency)
                        ) : (
                          <span className="tp-muted">{c.none}</span>
                        )}
                      </dd>
                    </div>
                  </>
                ) : null}
                <div>
                  <dt>{c.approvedTotal}</dt>
                  <dd>
                    {pay.approved && pay.approvedTotal ? (
                      <>
                        <span className="tp-me-money">
                          {money(pay.approvedTotal, pay.currency)}
                        </span>
                        <span className="tp-pill" data-tone="good">
                          {c.approved}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="tp-pill">{c.pending}</span>
                        <span className="tp-muted block pt-1">
                          {c.pendingHint}
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </article>
          <article className="tp-card tp-me-card">
            <h3 className="tp-card-title">{c.history}</h3>
            <PayChart
              c={c}
              pay={data.pay}
              monthName={monthName}
              money={money}
            />
            <p className="tp-me-note">
              <Info size={14} aria-hidden />
              {c.payNote}
            </p>
          </article>
        </div>
      </section>

      {/* Points */}
      <section className="tp-me-section" aria-labelledby="tp-me-points">
        <h2 id="tp-me-points" className="tp-me-h2">
          <Lock size={18} aria-hidden />
          {c.points}
        </h2>
        <div className="tp-me-grid">
          <article className="tp-card tp-me-card">
            {data.points.status === 'ok' ? (
              <>
                <h3 className="tp-card-title">{monthName(data.month)}</h3>
                <div className="tp-me-points-total">
                  <span className="tp-me-points-value" dir="ltr">
                    {signed(data.points.data.total)}
                  </span>
                  <span className="text-footnote text-label-secondary">
                    {c.pointsTotal} ·{' '}
                    {data.points.data.closed ? c.pointsFinal : c.pointsSoFar}
                  </span>
                </div>
                <dl className="tp-me-points">
                  {POINT_ORDER.map((key) => {
                    const value =
                      data.points.status === 'ok'
                        ? data.points.data.categories[key]
                        : '0.00';
                    return (
                      <div
                        key={key}
                        data-zero={Number(value) === 0 || undefined}
                      >
                        <dt>{c.cat[key]}</dt>
                        <dd dir="ltr">{signed(value)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </>
            ) : (
              <p className="m-0 text-subheadline text-label-secondary">
                {c.pointsUnavailable}
              </p>
            )}
          </article>
          <article className="tp-card tp-me-card">
            <h3 className="tp-card-title">{c.pointsHow}</h3>
            <ul className="tp-me-rules">
              <li data-sign="plus">{c.rulePlus}</li>
              <li data-sign="minus">{c.rulePlan}</li>
              <li data-sign="minus">{c.ruleFollow}</li>
              <li data-sign="zero">{c.ruleClient}</li>
              <li data-sign="zero">{c.ruleNone}</li>
            </ul>
          </article>
        </div>
      </section>
    </div>
  );
}

function FollowupChart({
  c,
  f,
}: {
  c: C;
  f: Extract<MeData['followups'], { status: 'ok' }>;
}) {
  const max = Math.max(1, ...f.weeks.map((w) => w.done));
  const weeks = f.weeks.filter((w, i) => i < 4 || w.done > 0);
  return (
    <div className="grid gap-4">
      <dl className="tp-me-split tp-me-split-4">
        <div>
          <dt>{c.submitted}</dt>
          <dd>{f.submitted}</dd>
        </div>
        <div>
          <dt>{c.done}</dt>
          <dd>{f.done}</dd>
        </div>
        <div>
          <dt>{c.onTime}</dt>
          <dd>{f.onTime}</dd>
        </div>
        <div>
          <dt>{c.stillOpen}</dt>
          <dd>{f.open}</dd>
        </div>
      </dl>
      <div className="tp-me-bars" role="img" aria-label={c.followTitle}>
        {weeks.map((w, i) => {
          const tip = c.weekTip
            .replace('{n}', String(i + 1))
            .replace('{d}', String(w.done))
            .replace('{o}', String(w.onTime));
          return (
            <div
              key={w.start}
              className="tp-me-bar-col"
              tabIndex={0}
              aria-label={tip}
              data-tip={tip}
            >
              <span className="tp-me-bar-val">{w.done || ''}</span>
              <span
                className="tp-me-bar"
                style={{ blockSize: `${(w.done / max) * 100}%` }}
                data-empty={!w.done || undefined}
              />
              <span className="tp-me-bar-label">
                {c.week.replace('{n}', String(i + 1))}
              </span>
            </div>
          );
        })}
      </div>
      <details className="tp-me-table">
        <summary>{c.table}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{c.weekCol}</th>
              <th scope="col">{c.done}</th>
              <th scope="col">{c.onTime}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={w.start}>
                <th scope="row">{c.week.replace('{n}', String(i + 1))}</th>
                <td>{w.done}</td>
                <td>{w.onTime}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function PayChart({
  c,
  pay,
  monthName,
  money,
}: {
  c: C;
  pay: PayMonth[];
  monthName: (m: string, style?: 'long' | 'short') => string;
  money: (v: string, currency: string | null) => string;
}) {
  const ordered = [...pay].reverse();
  const values = ordered.map((p) =>
    p.approved && p.approvedTotal ? Number(p.approvedTotal) : 0,
  );
  const max = Math.max(1, ...values);
  return (
    <div className="grid gap-3">
      <div className="tp-me-bars" role="img" aria-label={c.history}>
        {ordered.map((p, i) => {
          const approved = p.approved && p.approvedTotal;
          const tip = approved
            ? c.historyTip
                .replace('{m}', monthName(p.month))
                .replace('{v}', money(p.approvedTotal!, p.currency))
            : c.historyPending.replace('{m}', monthName(p.month));
          return (
            <div
              key={p.month}
              className="tp-me-bar-col"
              tabIndex={0}
              aria-label={tip}
              data-tip={tip}
            >
              <span className="tp-me-bar-val">
                {approved ? money(p.approvedTotal!, null) : ''}
              </span>
              <span
                className="tp-me-bar"
                data-pending={!approved || undefined}
                style={{
                  blockSize: approved ? `${(values[i]! / max) * 100}%` : '100%',
                }}
              />
              <span className="tp-me-bar-label">
                {monthName(p.month, 'short')}
              </span>
            </div>
          );
        })}
      </div>
      <details className="tp-me-table">
        <summary>{c.table}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{c.monthCol}</th>
              <th scope="col">{c.valueCol}</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((p) => (
              <tr key={p.month}>
                <th scope="row">{monthName(p.month)}</th>
                <td>
                  {p.approved && p.approvedTotal
                    ? money(p.approvedTotal, p.currency)
                    : c.pending}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
