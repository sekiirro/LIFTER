'use client';
import { ChevronDown } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { Failed, Go } from './bits';
import { minor, money, type Me } from './model';
import { Num, useLang } from './parts';
import { amountOf, guessOf, isKnown, noValue, Payslip, stateOf } from './Pay';
import { day, monthName, monthYear } from './words';

const PHONE = '(max-width: 899px)';
const watch = (say: () => void) => {
  const m = matchMedia(PHONE);
  m.addEventListener('change', say);
  return () => m.removeEventListener('change', say);
};

/** Six months on one sheet: which month, how much, what changed. The chosen one is shown in full in the salary card
 *  beside it; on a phone, where that card is out of sight, its payslip opens inside the line
 *  (after the statements of Apple Wallet, pixlpin.com, and Transaction List, 21st.dev/@hari). */
export function History({
  me,
  both,
  month,
  pick,
  open,
  home,
  traced,
  failed,
  retry,
}: {
  me: Me;
  /** N2, the owner decides. */
  both?: boolean;
  month: string;
  pick: (m: string) => void;
  /** Shows what earned the points of the chosen salary. */
  open: () => void;
  home?: () => void;
  /** Which control opened the source, while it is open. */
  traced: string | null;
  failed: boolean;
  retry: () => Promise<void>;
}) {
  const { l, t } = useLang();
  const sheet = useRef<HTMLOListElement>(null);
  const phone = useSyncExternalStore(
    watch,
    () => matchMedia(PHONE).matches,
    () => false,
  );
  /* On a phone the newest month is already in full above, so its line opens when pressed, like any other. */
  const newest = me.pay.at(-1)?.month;
  const [shut, setShut] = useState(newest);
  /* On a phone the surface is as high as the month and what it opened, whatever the words need. */
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const fit = () =>
      el.style.setProperty(
        '--more',
        `${el.querySelector<HTMLElement>('[data-open] > .fin-open > div')?.scrollHeight ?? 0}px`,
      );
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [month, shut, failed, l]);
  const six = me.pay
    .slice(-6)
    .filter((p) => p.basic !== null || p.status !== 'ok')
    .reverse();
  if (!six.length && !failed) return null;
  const at = six.findIndex((p) => p.month === month);
  const currency = six.find(isKnown)?.currency ?? '';
  return (
    <section className="fin-card fin-hist" data-tour="tp-my-months">
      <header>
        <h2>
          {t('مرتباتك', 'Your salaries')} <small>{currency}</small>
        </h2>
        {home ? (
          <button
            type="button"
            className="fin-text"
            onClick={() => {
              setShut(newest);
              home();
            }}
          >
            <Go back>
              {t(
                `ارجع ل${monthName(me.pay.at(-1)!.month, l)}`,
                `Back to ${monthName(me.pay.at(-1)!.month, l)}`,
              )}
            </Go>
          </button>
        ) : null}
      </header>
      {failed ? (
        <Failed
          what={t('مقدرناش نجيب المرتبات', 'The salaries could not be loaded')}
          retry={retry}
        />
      ) : (
        <div className="fin-sheet">
          <div className="fin-cols" aria-hidden>
            <span>{t('الشهر', 'Month')}</span>
            <span>
              {t('المرتب', 'Salary')} {currency}
            </span>
            <span>{t('إضافات وخصومات', 'Adjustments')}</span>
            <span>{t('قيمة النقط', 'Points value')}</span>
            <span>{t('اتسجّل مدفوع', 'Marked as paid')}</span>
          </div>
          <ol ref={sheet} style={{ '--at': at } as CSSProperties}>
            <i
              className="fin-sheet-on"
              aria-hidden
              data-none={at < 0 || undefined}
            />
            {six.map((p, i) => {
              const on = p.month === month;
              const unfolded = on && shut !== p.month;
              const src = me.points.find((x) => x.month === p.pointsFrom);
              const guess = guessOf(p, both);
              const got =
                p.pointsAmount === null ? guess : minor(p.pointsAmount);
              const extra = minor(p.incentives) - minor(p.deductions);
              /* The year is said once, where it changes. */
              const name =
                (six[i - 1]?.month ?? me.now).slice(0, 4) ===
                p.month.slice(0, 4)
                  ? monthName(p.month, l)
                  : monthYear(p.month, me.now, l);
              const mine = !traced || traced.startsWith('src-');
              const key = `src-${p.month}`;
              return (
                <li
                  key={p.month}
                  data-on={on || undefined}
                  data-open={unfolded || undefined}
                >
                  <button
                    type="button"
                    className="fin-line-top"
                    data-key={`pay-${p.month}`}
                    aria-pressed={phone ? undefined : on}
                    aria-expanded={phone && isKnown(p) ? unfolded : undefined}
                    aria-controls={phone ? undefined : 'fin-pay'}
                    onClick={() => {
                      setShut(phone && unfolded ? p.month : undefined);
                      if (!on) pick(p.month);
                      if (p.status !== 'ok') void retry();
                    }}
                  >
                    <strong>
                      {name}
                      <ChevronDown aria-hidden />
                    </strong>
                    {!isKnown(p) ? (
                      <span className="fin-cant">
                        {t(
                          'مقدرناش نجيب الشهر ده. دوس وجرّب تاني',
                          'Could not be loaded. Press to try again',
                        )}
                      </span>
                    ) : (
                      <>
                        <b>
                          <Num>{money(amountOf(p) + (guess ?? 0))}</Num>
                          {p.approved ? null : (
                            <small>
                              {guess === null
                                ? t('لحد دلوقتي', 'so far')
                                : t('متوقع', 'expected')}
                            </small>
                          )}
                        </b>
                        <span
                          className="fin-extra"
                          data-off={extra < 0 || undefined}
                          data-zero={!p.adjustments.length || undefined}
                          data-none={!extra || undefined}
                          /* Two long amounts do not fit one narrow line: the total stays, the rest is inside. */
                          data-long={
                            `${money(amountOf(p))}${money(extra)}`.length >
                              14 || undefined
                          }
                        >
                          <i>
                            {extra < 0
                              ? t('اتخصم', 'Taken off')
                              : extra
                                ? t('اتضاف', 'Added')
                                : t('إضافات وخصومات', 'Adjustments')}
                          </i>{' '}
                          {p.adjustments.length ? (
                            <Num>
                              {extra < 0 ? '−' : extra ? '+' : ''}
                              {money(Math.abs(extra))}
                            </Num>
                          ) : (
                            t('مفيش', 'None')
                          )}
                        </span>
                        <span
                          className="fin-got"
                          data-state={
                            got === null || guess !== null
                              ? 'wait'
                              : got
                                ? 'in'
                                : 'zero'
                          }
                        >
                          {got === null && p.approved ? (
                            t('من غير قيمة نقط', 'No points value')
                          ) : got === null ? (
                            <>
                              <i>{t('قيمة النقط', 'Points value')}</i>{' '}
                              {noValue(p, l)}
                            </>
                          ) : (
                            <>
                              <i>{t('قيمة النقط', 'Points value')}</i>{' '}
                              <Num>{got ? `+${money(got)}` : '0'}</Num>
                            </>
                          )}
                        </span>
                        <span className="fin-when">
                          {p.approved && p.markedPaidOn ? (
                            <>
                              <i>{stateOf(p, l)}</i> {day(p.markedPaidOn, l)}
                            </>
                          ) : (
                            stateOf(p, l)
                          )}
                        </span>
                      </>
                    )}
                  </button>
                  {isKnown(p) && src ? (
                    <button
                      type="button"
                      className="fin-text fin-src"
                      data-key={`${key}-w`}
                      tabIndex={on ? 0 : -1}
                      aria-hidden={!on || undefined}
                      onClick={open}
                    >
                      {traced && mine ? (
                        <span className="fin-go">
                          {t('اقفل التفاصيل', 'Close the detail')}
                        </span>
                      ) : (
                        <Go>{t('تفاصيل النقط', 'Points detail')}</Go>
                      )}
                    </button>
                  ) : null}
                  {isKnown(p) ? (
                    <div className="fin-open" inert={!unfolded}>
                      <div>
                        <Payslip
                          p={p}
                          now={me.now}
                          from={src}
                          open={open}
                          traced={!!traced && mine}
                          both={both}
                          focusKey={key}
                        />
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
