'use client';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Failed, Go } from './bits';
import {
  known,
  minor,
  money,
  signed,
  type MonthPoints,
  type Pay,
} from './model';
import { Flow, Num, Own, useLang } from './parts';
import { day, monthYear, type Lang } from './words';

const words = (l: Lang) => (ar: string, en: string) => (l === 'ar' ? ar : en);
export const isKnown = (p: Pay) => p.status === 'ok' && p.basic !== null;
/** The amount a salary stands at: approved, or the part that is known. */
export const amountOf = (p: Pay) =>
  p.approved ? minor(p.approvedTotal) : known(p);
/** N2 (Ibrahim, 2027-01-01): authoritative payroll figure before approval, only for a closed month with a set rate. */
export const guessOf = (p: Pay, both?: boolean) =>
  both &&
  !p.approved &&
  p.pointsStatus === 'ready' &&
  typeof p.pointsExpected === 'string'
    ? minor(p.pointsExpected)
    : null;
/** Approving a salary is marking it as paid; there is no state between the two. */
export const stateOf = (p: Pay, l: Lang) => {
  const t = words(l);
  return p.approved
    ? t('اتسجّل مدفوع', 'Marked as paid')
    : t('لسه ماتعتمدش', 'Not approved yet');
};
/** What the points did to this salary, or why no amount stands there. */
/** The words where the value of the points would stand. A paid salary is not waiting for one: it was recorded without. */
export const noValue = (p: Pay, l: Lang) =>
  p.approved
    ? words(l)('مش متسجلة', 'Not recorded')
    : words(l)('لسه ماتحددتش', 'Not set yet');
export const pointsSay = (p: Pay, net: number | null, l: Lang) => {
  const t = words(l);
  if (p.pointsAmount !== null)
    return minor(p.pointsAmount)
      ? t('اتضافت للمرتب', 'Added to the salary')
      : net !== null && net < 0
        ? t('الصافي بالسالب، ماتخصمش حاجة', 'Below zero, nothing taken off')
        : t('مفيش نقط الشهر ده', 'No points this month');
  if (p.approved)
    return t('المرتب اعتمد من غيرها', 'The salary was approved without it');
  return {
    open: t('الشهر لسه شغال', 'The month is still running'),
    waiting: t(
      'مستنية كل الجيمات تقفل الشهر',
      'Waiting for every gym to close the month',
    ),
    ready: t('بتتحدد مع الاعتماد', 'Set at approval'),
    paid: t('بتتحدد مع الاعتماد', 'Set at approval'),
    no_value: t(
      'قيمة النقطة لسه ماتحددتش',
      'The value of a point is not set yet',
    ),
    elsewhere: t('محسوبة في مرتب تاني مدفوع', 'Already in another paid salary'),
  }[p.pointsStatus];
};

/** The salary: one amount, what it is made of, and the points line that opens what earned them. */
export function PayCard({
  p,
  now,
  from,
  open,
  traced,
  both,
  retry,
}: {
  p: Pay | null;
  now: string;
  from: MonthPoints | undefined;
  open: () => void;
  traced: boolean;
  /** N2, the owner decides: payroll’s own figure before approval. */
  both?: boolean;
  retry: () => Promise<void>;
}) {
  const { l, t } = useLang();
  if (!p || p.status === 'failed')
    return (
      <section className="fin-card fin-pay" data-tour="tp-my-pay" id="fin-pay">
        <h2>
          {p
            ? t(
                `مرتب ${monthYear(p.month, now, l)}`,
                `${monthYear(p.month, now, l)} salary`,
              )
            : t('مرتبك', 'Your salary')}
        </h2>
        <Failed
          what={t('مقدرناش نجيب المرتب', 'The salary could not be loaded')}
          retry={retry}
        />
      </section>
    );
  const m = monthYear(p.month, now, l);
  const title = t(`مرتب ${m}`, `${m} salary`);
  if (p.basic === null)
    return (
      <section className="fin-card fin-pay" data-tour="tp-my-pay" id="fin-pay">
        <h2>{title}</h2>
        <p className="fin-none">
          <strong>
            {t('مرتبك لسه ماتحددش', 'Your salary is not set yet')}
          </strong>
          {t(
            'هيظهر هنا أول ما الإدارة تحدده.',
            'It shows here once LIFTER sets it.',
          )}
        </p>
      </section>
    );
  const guess = guessOf(p, both);
  return (
    <section
      className="fin-card fin-pay"
      data-ok={p.approved || undefined}
      data-tour="tp-my-pay"
      id="fin-pay"
      tabIndex={-1}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <small className="fin-scope">{t('كل الجيمات', 'All gyms')}</small>
        <span className="fin-state">
          {p.approved
            ? t('اتعتمد', 'Approved')
            : t('لسه ماتعتمدش', 'Not approved yet')}
        </span>
      </header>
      <div className="fin-amount">
        <p
          className="fin-figure fin-money"
          style={
            {
              '--len': money(amountOf(p) + (guess ?? 0)).length,
            } as CSSProperties
          }
        >
          {/* Another month is another salary: its amount comes with its lines, never through the last one's. */}
          <bdi dir="ltr" key={p.month} className="fin-swap">
            <Flow
              value={(amountOf(p) + (guess ?? 0)) / 100}
              format={{ maximumFractionDigits: 2 }}
            />
            <small>{p.currency}</small>
          </bdi>
        </p>
        <p className="fin-said" key={p.month}>
          {p.markedPaidOn
            ? t(
                `اتسجّل مدفوع يوم ${day(p.markedPaidOn, l)}`,
                `Marked as paid on ${day(p.markedPaidOn, l)}`,
              )
            : p.approved
              ? stateOf(p, l)
              : guess !== null
                ? t(
                    'مرتب متوقع · لسه ما اتعمدش',
                    'Estimated salary · Not approved yet',
                  )
                : t(
                    'لحد دلوقتي، من غير قيمة النقط',
                    'So far, without the points value',
                  )}
        </p>
      </div>
      <Payslip
        p={p}
        now={now}
        from={from}
        open={open}
        traced={traced}
        both={both}
        focusKey="slip"
      />
    </section>
  );
}

/** How one month adds up: what is fixed, what was added or taken off, and as its last line the points and the way to
 *  them. The same block stands in the salary card and, on a phone, inside the chosen month. */
export function Payslip({
  p,
  now,
  from,
  open,
  traced,
  both,
  focusKey,
}: {
  p: Pay;
  now: string;
  from: MonthPoints | undefined;
  open: () => void;
  traced: boolean;
  both?: boolean;
  focusKey: string;
}) {
  const { l, t } = useLang();
  const guess = guessOf(p, both);
  const got = p.pointsAmount === null ? guess : minor(p.pointsAmount);
  const src = p.pointsFrom ? monthYear(p.pointsFrom, now, l) : null;
  const why = pointsSay(p, from?.net ?? null, l);
  const value = (
    <b
      data-state={got === null || guess !== null ? 'wait' : got ? 'in' : 'zero'}
    >
      {got === null ? noValue(p, l) : <Num>{got ? `+${money(got)}` : '0'}</Num>}
    </b>
  );
  const slip = useRef<HTMLDivElement>(null);
  /* Its paper grows and shrinks with the lines; the first time it is simply there. */
  useLayoutEffect(() => {
    const el = slip.current!;
    const fit = () => el.style.setProperty('--h', `${el.offsetHeight}px`);
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    const id = requestAnimationFrame(() => el.setAttribute('data-ready', ''));
    return () => {
      o.disconnect();
      cancelAnimationFrame(id);
    };
  }, [p]);
  return (
    <div className="fin-payslip" data-traced={traced || undefined} ref={slip}>
      <i aria-hidden />
      <ul className="fin-lines">
        <li key={`${p.month}b`}>
          <span>{t('الأساسي', 'Basic')}</span>
          <b>
            <Num>{money(minor(p.basic))}</Num>
          </b>
        </li>
        {p.adjustments.map((a, i) => {
          const v = Number(a.amountMinor);
          return (
            <li key={`${p.month}${i}`} data-off={v < 0 || undefined}>
              <span>
                {a.reason ? (
                  <Own>{a.reason}</Own>
                ) : (
                  <>
                    {v < 0 ? t('خصم', 'Taken off') : t('إضافة', 'Added')}{' '}
                    {day(a.on, l)}
                  </>
                )}
              </span>
              <b>
                <Num>
                  {v < 0 ? '−' : '+'}
                  {money(Math.abs(v))}
                </Num>
              </b>
            </li>
          );
        })}
      </ul>
      {from && src ? (
        <button
          type="button"
          className="fin-last"
          data-key={focusKey}
          aria-pressed={traced}
          onClick={open}
        >
          <span>
            {t(`نقط ${src}`, `${src} points`)}{' '}
            <em>
              <Num>{signed(from.net)}</Num>
            </em>
          </span>
          {value}
          <small>{why}</small>
          {traced ? (
            <span className="fin-go">
              {t('اقفل التفاصيل', 'Close the detail')}
            </span>
          ) : (
            <Go>{t('تفاصيل النقط', 'Points detail')}</Go>
          )}
        </button>
      ) : (
        <p className="fin-last">
          <span>
            {src ? t(`نقط ${src}`, `${src} points`) : t('النقط', 'Points')}
          </span>
          {value}
          <small>
            {src
              ? why
              : t(
                  'الشهر اللي جت منه مش متسجل',
                  'The month they came from is not recorded',
                )}
          </small>
        </p>
      )}
    </div>
  );
}
