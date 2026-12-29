'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here; these hold what is heavy to draw */
/** What they bought, as a stretch of days. The surface's light is the state it is in; older terms stand on one track of time. */
import {
  ArrowUp,
  ArrowUpRight,
  CalendarClock,
  Check,
  Clock,
  Snowflake,
  Undo2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  add,
  at,
  between,
  currentTerm,
  iceNow,
  isLate,
  lastEnd,
  usableDays,
  type Client,
  type Offer,
  type Term,
} from './model';
import type { Done } from './port';
import { froze, renewed, thawed } from './proof';
import { Act, Ask, firstName, useFile, useSay } from './kit';
import { shown, useReach } from './reach';
import { useLife, useQuery } from './Record';
import { agreedLine, DowngradeAsk, stateLine } from './Downgrade';
import { airOf, skyAt } from './Sky';
import { DAY, day, isImeKey, Roll, useDrag, useKeys, useWide } from './vis';

export function Subscription({ c }: { c: Client }) {
  const { t, n, date, unit, ar, why } = useSay(),
    { port, act, doubt } = useFile(),
    { today: TODAY } = c,
    q = useQuery(),
    words = useLife();
  const now = currentTerm(c),
    life = c.life,
    ice = iceNow(c),
    end = lastEnd(c),
    who = firstName(c),
    never = ['refunded', 'rejected', 'other'].includes(life);
  const [ask, setAsk] = useState<null | 'renew' | 'smaller' | 'stop' | 'undo'>(
      null,
    ),
    [cool, setCool] = useState<number | null>(null),
    /* How many there were when the page opened: one more is a renewal that was just recorded here. */
    /* The newest subscription when the page opened. Older ones can come in later without being news. */
    [had] = useState(c.terms[c.terms.length - 1]?.id),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState<Extract<Done, { ok: false }> | null>(null);
  const asked = q.get('ask'),
    wants = asked === 'renew' || asked === 'smaller' ? asked : null;
  useEffect(() => {
    if (wants) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a link asked for the dialog once
      setAsk(wants);
      q.set({ ask: null }, 'replace');
    }
  }, [wants, q]);
  const pay = q.get('pay'),
    wanted =
      q.get('term') ??
      c.terms.find((x) => x.payments.some((p) => p.id === pay))?.id ??
      null;
  const open = c.terms.find((x) => x.id === wanted) ?? now;
  const freezeBtn = useRef<HTMLButtonElement>(null),
    cools = useRef<HTMLDivElement>(null),
    root = useRef<HTMLDivElement>(null);
  useReach(cools, cool === null ? null : (failed ?? true));
  /* Back from Payments or a package: the keyboard returns to the link that was followed. */
  useEffect(() => {
    if (
      !wanted ||
      (document.activeElement && document.activeElement !== document.body)
    )
      return;
    const x =
      root.current?.querySelector<HTMLElement>('[data-hit] a') ??
      root.current?.querySelector<HTMLElement>('.jr-term[aria-pressed=true]');
    x?.scrollIntoView({ block: 'nearest' });
    x?.focus({ preventScroll: true });
  }, [wanted]);
  const shut =
    c.closed || life === 'refunded' || life === 'rejected'
      ? t('This subscription is closed.', 'الاشتراك ده مقفول.')
      : c.sub && !c.sub.known
        ? t(
            'How it stands could not be read. Reload the page.',
            'مقدرناش نقرا وضعه. حدّث الصفحة.',
          )
        : null;
  const wait = doubt
    ? t(
        'First check what the last press recorded.',
        'الأول اتأكد آخر ضغطة سجّلت إيه.',
      )
    : null;
  const noFreeze =
    shut || wait
      ? (shut ?? wait)
      : !now || life === 'pending_approval'
        ? t('After the registration is approved.', 'بعد الموافقة على التسجيل.')
        : !now.start
          ? t('After the term starts.', 'بعد ما الاشتراك يبدأ.')
          : life === 'expired'
            ? t('The term has ended.', 'الاشتراك خلص.')
            : now.start > TODAY
              ? t('After the term starts.', 'بعد ما الاشتراك يبدأ.')
              : null;
  const noRenew =
    shut || wait
      ? (shut ?? wait)
      : !now || life === 'pending_approval'
        ? t('After the registration is approved.', 'بعد الموافقة على التسجيل.')
        : !now.start
          ? t('After the term starts.', 'بعد ما الاشتراك يبدأ.')
          : ice
            ? t('End the freeze first.', 'وقّف التجميد الأول.')
            : !c.sub?.offers.length
              ? t(
                  'No package is on sale in this workspace.',
                  'مفيش باقات معروضة في المساحة دي.',
                )
              : null;
  const planned = c.sub?.next ?? null,
    less = !!port.less,
    owes = c.terms.some((x) => x.payments.some((p) => !p.paid));
  const noUpgrade =
    shut ??
    wait ??
    (!now || life === 'pending_approval'
      ? t('After the registration is approved.', 'بعد الموافقة على التسجيل.')
      : !now.start || now.start > TODAY
        ? t('After the term starts.', 'بعد ما الاشتراك يبدأ.')
        : ice
          ? t('End the freeze first.', 'وقّف التجميد الأول.')
          : !end || end <= TODAY
            ? t(
                'The term has ended. Renew it on a bigger package.',
                'الاشتراك خلص. جدده على باقة أكبر.',
              )
            : owes
              ? t(
                  'After the open payment is received.',
                  'بعد ما الدفعة المفتوحة توصل.',
                )
              : null);
  const noSmaller = shut
    ? shut
    : !now || life === 'pending_approval'
      ? t('After the registration is approved.', 'بعد الموافقة على التسجيل.')
      : !now.start || now.start > TODAY
        ? t('After the term starts.', 'بعد ما الاشتراك يبدأ.')
        : !end || end <= TODAY
          ? t(
              'The term has ended. Renew it on a smaller package.',
              'الاشتراك خلص. جدده على باقة أصغر.',
            )
          : null;
  useKeys({
    KeyR: noRenew ? undefined : () => setAsk('renew'),
    KeyF:
      noFreeze || ice
        ? undefined
        : () => setCool((v) => (v === null ? 7 : null)),
  });
  /* Somebody froze it meanwhile, or our own freeze went through: there is nothing left to choose here. */
  if (ice && cool !== null) {
    setCool(null);
    setFailed(null);
  }
  if (!now) return null;
  const newest = c.terms[c.terms.length - 1]?.id,
    fresh = newest !== had;
  const left = end ? between(TODAY, end) : null,
    usable = usableDays(c);
  /* A freeze stopped on its first day still counts as one. An undone one gives nothing, and never ends a day that has begun. */
  const used = ice ? Math.max(1, between(ice.on, TODAY)) : 0,
    ifStopped = ice && end ? add(end, used - ice.held) : null,
    ifUndone =
      ice && end ? [add(end, -ice.held), add(TODAY, 1)].sort().pop()! : null;
  const held = now.freezes.reduce((s, f) => s + f.held, 0);
  const freeze = async () => {
    if (busy) return;
    setBusy(true);
    if (!failed?.again) setFailed(null);
    /* After an answer that never came, this button only looks. */
    const done = await (failed?.again?.() ??
      act(() => port.freeze(cool!), froze(cool!)));
    setBusy(false);
    if (done.ok) {
      setCool(null);
      setTimeout(
        () => document.querySelector<HTMLElement>('[data-undo]')?.focus(),
        60,
      );
    } else setFailed(done);
  };
  return (
    <div className="sb2" ref={root}>
      <section
        className="sky pass"
        data-air={cool !== null ? 'frozen' : airOf(c)}
        aria-labelledby="sb-now"
        style={skyAt(c, now) as CSSProperties}
      >
        <i className="sky-sun" aria-hidden />
        <i className="sky-far" aria-hidden />
        {fresh && <i className="dawn" key={newest} aria-hidden />}
        <div className="pass-top">
          <div className="pass-n">
            {now.start && left !== null && left > 0 && now.start <= TODAY ? (
              <b>
                <Roll text={n(usableDays(c)!)} />
              </b>
            ) : (
              <b>
                {n(
                  now.start && now.start <= TODAY && left !== null
                    ? Math.abs(left)
                    : now.pack.days,
                )}
              </b>
            )}
            <div>
              <h2 id="sb-now">
                {!now.start && never
                  ? t('days, never started', 'يوم، ما بدأوش')
                  : !now.start || now.start > TODAY
                    ? t('days, not started', 'يوم، لسه ما بدأوش')
                    : left! <= 0
                      ? t('days since it ended', 'يوم من ساعة ما خلص')
                      : ice
                        ? t(
                            usable === 1
                              ? 'day left when it returns'
                              : 'days left when it returns',
                            'يوم فاضل لما يرجع',
                          )
                        : cool !== null
                          ? t(
                              usable === 1
                                ? 'day left, and it is not lost'
                                : 'days left, none of them lost',
                              'يوم فاضل، مفيش يوم هيضيع',
                            )
                          : left === 1
                            ? t('day left, today', 'يوم، النهارده')
                            : t(
                                'days left',
                                ar && left! % 100 >= 3 && left! % 100 <= 10
                                  ? 'أيام فاضلة'
                                  : 'يوم فاضل',
                              )}
              </h2>
              <p>
                {!now.start
                  ? life === 'pending_approval'
                    ? t(
                        'The registration is not approved yet.',
                        'التسجيل لسه ما اتوافقش عليه.',
                      )
                    : never
                      ? life === 'refunded'
                        ? t(
                            'Refunded before the first day.',
                            'الفلوس رجعت قبل أول يوم.',
                          )
                        : t(
                            'It was closed before the first day.',
                            'اتقفل قبل أول يوم.',
                          )
                      : t(
                          `They begin when ${who} has both first plans.`,
                          `بيبدأوا لما أول خطتين يوصلوا لـ ${who}.`,
                        )
                  : now.start > TODAY
                    ? t(
                        `The first day is ${date(now.start, 'long')}.`,
                        `أول يوم ${date(now.start, 'long')}.`,
                      )
                    : cool !== null
                      ? t(
                          `Back on ${date(add(TODAY, cool))}. The last day moves to ${date(add(end!, cool - 1), 'long')}.`,
                          `يرجع ${date(add(TODAY, cool))}. آخر يوم هيبقى ${date(add(end!, cool - 1), 'long')}.`,
                        )
                      : ice
                        ? t(
                            `Frozen until ${date(add(ice.on, ice.held))}. The last day is ${date(add(end!, -1), 'long')}.`,
                            `متجمد لحد ${date(add(ice.on, ice.held))}. آخر يوم ${date(add(end!, -1), 'long')}.`,
                          )
                        : left! <= 0
                          ? t(
                              `${who} can still sign in, but the plans are closed.`,
                              `${who} لسه يقدر يدخل، بس الخطط مقفولة.`,
                            )
                          : c.terms.some((x) => x.start && x.start > TODAY)
                            ? t(
                                `${unit(between(TODAY, now.end!), 'day')} now, then ${unit(
                                  c.terms
                                    .filter((x) => x.start && x.start > TODAY)
                                    .reduce(
                                      (s, x) => s + between(x.start!, x.end!),
                                      0,
                                    ),
                                  'day',
                                )} renewed. The last day is ${date(add(end!, -1), 'long')}.`,
                                `${unit(between(TODAY, now.end!), 'day')} دلوقتي، وبعدهم ${unit(
                                  c.terms
                                    .filter((x) => x.start && x.start > TODAY)
                                    .reduce(
                                      (s, x) => s + between(x.start!, x.end!),
                                      0,
                                    ),
                                  'day',
                                )} تجديد. آخر يوم ${date(add(end!, -1), 'long')}.`,
                              )
                            : t(
                                `The last day is ${date(add(end!, -1), 'long')}.`,
                                `آخر يوم ${date(add(end!, -1), 'long')}.`,
                              )}
              </p>
              {held > 0 &&
                now.contract &&
                now.end &&
                now.contract !== now.end && (
                  <p className="pass-ice">
                    <Snowflake size={14} aria-hidden />
                    {t(
                      `${unit(held, 'day')} frozen: without them, ${now === c.terms[c.terms.length - 1] ? 'the last day' : 'this package'} would ${now === c.terms[c.terms.length - 1] ? 'be' : 'end'} ${date(add(now.contract, -1), 'long')}`,
                      `${unit(held, 'day')} تجميد: من غيرهم ${now === c.terms[c.terms.length - 1] ? 'آخر يوم كان هيبقى' : 'الباقة دي كانت هتخلص'} ${date(add(now.contract, -1), 'long')}`,
                    )}
                  </p>
                )}
            </div>
          </div>
          <div className="pass-id">
            <span className="pass-state" data-life={life}>
              {words[life]}
            </span>
            <b>
              <bdi>{now.pack.name}</bdi>
            </b>
          </div>
        </div>
        {now.start ? (
          <Ribbon
            c={c}
            x={now}
            cool={cool}
            setCool={failed?.again ? () => {} : setCool}
            leave={() => {
              setCool(null);
              requestAnimationFrame(() => freezeBtn.current?.focus());
            }}
            hit={pay}
          />
        ) : (
          <div className="pass-wait" aria-hidden>
            {Array.from(
              { length: Math.min(52, Math.ceil(now.pack.days / 7)) },
              (_, i) => (
                <i key={i} />
              ),
            )}
          </div>
        )}
        <div className="pass-acts">
          {/* What was offered before is gone at once: two sets of buttons on one place can't be read. */}
          {cool !== null ? (
            <div key="cool" className="pass-cool" ref={cools}>
              <div className="cool-step">
                <button
                  type="button"
                  aria-label={t('One day less', 'يوم أقل')}
                  disabled={cool === 1 || !!failed?.again}
                  onClick={() => setCool(cool - 1)}
                >
                  −
                </button>
                <output aria-live="polite">{unit(cool, 'day')}</output>
                <button
                  type="button"
                  aria-label={t('One day more', 'يوم أكتر')}
                  disabled={cool === 30 || !!failed?.again}
                  onClick={() => setCool(cool + 1)}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="sky-go"
                disabled={busy}
                onClick={() => void freeze()}
              >
                {!failed?.again && <Snowflake size={17} aria-hidden />}
                {failed?.again
                  ? busy
                    ? t('Checking', 'بنتأكد')
                    : t('Check what was recorded', 'اتأكد اتسجّل إيه')
                  : busy
                    ? t('Freezing', 'بنجمّد')
                    : t(
                        `Freeze ${unit(cool, 'day')}`,
                        `جمّد ${unit(cool, 'day')}`,
                      )}
              </button>
              <button
                type="button"
                className="sky-soft"
                onClick={() => {
                  setCool(null);
                  setFailed(null);
                  requestAnimationFrame(() => freezeBtn.current?.focus());
                }}
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <small role={failed ? 'alert' : undefined}>
                {failed
                  ? why(failed.why)
                  : t(
                      'Plans are closed while frozen, and no check-in is due.',
                      'الخطط بتتقفل وقت التجميد، ومفيش متابعات مطلوبة.',
                    )}
              </small>
            </div>
          ) : (
            <motion.div
              key="acts"
              className="pass-do"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <span>
                <button
                  type="button"
                  className="sky-go"
                  disabled={!!noRenew}
                  aria-describedby="sb-r"
                  onClick={() => setAsk('renew')}
                >
                  {t('Record a renewal', 'سجّل تجديد')}
                </button>
                {noRenew && !wait && <small id="sb-r">{noRenew}</small>}
              </span>
              {ice ? (
                <>
                  <span>
                    <button
                      type="button"
                      className="sky-soft"
                      onClick={() => setAsk('stop')}
                    >
                      {t('End the freeze today', 'وقّف التجميد النهارده')}
                    </button>
                  </span>
                  <span>
                    <button
                      type="button"
                      className="sky-soft"
                      data-undo
                      onClick={() => setAsk('undo')}
                    >
                      <Undo2 size={16} aria-hidden />
                      {t('Undo the freeze', 'الغي التجميد')}
                    </button>
                  </span>
                </>
              ) : (
                <span>
                  <button
                    ref={freezeBtn}
                    type="button"
                    className="sky-soft"
                    disabled={!!noFreeze}
                    aria-describedby="sb-f"
                    onClick={() => setCool(7)}
                  >
                    <Snowflake size={16} aria-hidden />
                    {t('Freeze', 'جمّد')}
                  </button>
                  {noFreeze && !wait && <small id="sb-f">{noFreeze}</small>}
                </span>
              )}
              {port.upgrade && (
                <span>
                  <button
                    type="button"
                    className="sky-soft"
                    disabled={!!noUpgrade}
                    aria-describedby="sb-u"
                    onClick={port.upgrade}
                  >
                    <ArrowUp size={16} aria-hidden />
                    {t('Upgrade', 'رقّي الباقة')}
                  </button>
                  {noUpgrade && !wait && <small id="sb-u">{noUpgrade}</small>}
                </span>
              )}
              {!less ? (
                planned && (
                  <p className="pass-plan">
                    <CalendarClock size={16} aria-hidden />
                    <span>
                      {agreedLine(planned, { t, date })}{' '}
                      {t('LIFTER arranged it.', 'LIFTER هي اللي رتبتها.')}
                    </span>
                  </p>
                )
              ) : (
                <span>
                  <button
                    type="button"
                    className="sky-soft"
                    disabled={!!noSmaller}
                    aria-describedby="sb-s"
                    onClick={() => setAsk('smaller')}
                  >
                    {t('Smaller package', 'باقة أصغر')}
                  </button>
                  {noSmaller ? (
                    <small id="sb-s">{noSmaller}</small>
                  ) : planned ? (
                    <small id="sb-s">{agreedLine(planned, { t, date })}</small>
                  ) : null}
                </span>
              )}
            </motion.div>
          )}
        </div>
      </section>
      {(c.terms.length > 1 || c.past.terms > 0) && (
        <Journey
          c={
            cool === null
              ? c
              : {
                  ...c,
                  terms: c.terms.map((x) =>
                    x.id === now.id
                      ? {
                          ...x,
                          end: add(x.end!, cool),
                          freezes: [
                            ...x.freezes,
                            {
                              id: 'cool',
                              on: TODAY,
                              days: cool,
                              held: cool,
                              stopped: null,
                              removed: false,
                            },
                          ],
                        }
                      : x.start && x.start > TODAY
                        ? {
                            ...x,
                            start: add(x.start, cool),
                            end: add(x.end!, cool),
                          }
                        : x,
                  ),
                }
          }
          open={open!}
          pick={(id) => q.set({ term: id, pay: null }, 'replace')}
        />
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={open!.id}
          className="in2"
          data-from={c.terms.length > 1 || c.past.terms > 0 ? '' : undefined}
          aria-label={open!.pack.name}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6, transition: { duration: 0.1 } }}
          transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
        >
          <Inside c={c} x={open!} pay={pay} now={open === now} />
        </motion.section>
      </AnimatePresence>
      {ask === 'renew' && (!noRenew || !!doubt) && (
        <RenewAsk c={c} close={() => setAsk(null)} />
      )}
      {less && ask === 'smaller' && !noSmaller && (
        <DowngradeAsk c={c} close={() => setAsk(null)} />
      )}
      {ice && (
        <Ask
          open={ask === 'stop'}
          close={() => setAsk(null)}
          title={t('End the freeze today?', 'توقّف التجميد النهارده؟')}
          who={c}
        >
          <p>
            {t(
              `${unit(used, 'day')} stay frozen. The last day becomes ${date(add(ifStopped!, -1), 'long')}.`,
              `هيتحسب ${unit(used, 'day')} تجميد، وآخر يوم يبقى ${date(add(ifStopped!, -1), 'long')}.`,
            )}
          </p>
          <Act
            label={t('End it today', 'وقّفه النهارده')}
            busyLabel={t('Saving', 'بنحفظ')}
            close={() => setAsk(null)}
            go={() =>
              act(() => port.stopFreeze(ice.id), thawed(ice.id, 'stop'))
            }
          />
        </Ask>
      )}
      {ice && (
        <Ask
          open={ask === 'undo'}
          close={() => setAsk(null)}
          title={t('Undo the freeze?', 'تلغي التجميد؟')}
          who={c}
        >
          <p>
            {t(
              `As if it never happened: no days are added, and the last day goes back to ${date(add(ifUndone!, -1), 'long')}.`,
              `كأنه ما حصلش: مفيش أيام هتتضاف، وآخر يوم يرجع ${date(add(ifUndone!, -1), 'long')}.`,
            )}
          </p>
          <Act
            bad
            label={t('Undo the freeze', 'الغي التجميد')}
            busyLabel={t('Saving', 'بنحفظ')}
            close={() => setAsk(null)}
            go={() =>
              act(() => port.undoFreeze(ice.id), thawed(ice.id, 'undo'))
            }
          />
        </Ask>
      )}
    </div>
  );
}
/** The days themselves. Lived days are lit, days ahead are glass, a freeze is ice at its true length and pushes the end away. */
function Ribbon({
  c,
  x,
  cool,
  setCool,
  leave,
  hit,
}: {
  c: Client;
  x: Term;
  cool: number | null;
  setCool: (d: number) => void;
  leave: () => void;
  hit: string | null;
}) {
  const { t, date, money, lang, unit } = useSay(),
    { today: TODAY } = c,
    [box, W] = useWide<HTMLDivElement>(1200),
    end = add(x.end!, cool ?? 0),
    start = x.start!,
    span = Math.max(1, between(start, end)),
    X = (d: string) =>
      (Math.max(0, Math.min(span, between(start, d))) / span) * 100,
    over = end <= TODAY,
    here = over ? 100 : X(TODAY),
    coins = x.payments.filter((p) => p.paid ?? p.due),
    spot = (p: (typeof coins)[number]) => X((p.paid ?? p.due)!);
  const ices = [
    ...x.freezes
      .filter((f) => f.held > 0)
      .map((f) => ({ id: f.id, on: f.on, len: f.held, live: false })),
    ...(cool ? [{ id: 'cool', on: TODAY, len: cool, live: true }] : []),
  ];
  const months = useMemo(() => {
    const out: string[] = [];
    for (let d = at(start) + DAY * 6; d < at(end) - DAY * 6; d += DAY) {
      const k = day(d);
      if (k.endsWith('-01')) out.push(k);
    }
    const e = Math.ceil(out.length / (W < 560 ? 3 : 12));
    return out.filter((_, i) => i % e === 0);
  }, [start, end, W]);
  const month = (d: string) =>
    new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(at(d)));
  const pull = useRef(false);
  const onMove = (e: React.PointerEvent) => {
    if (!pull.current || !box.current) return;
    const r = box.current.getBoundingClientRect(),
      px = r.width / span;
    setCool(
      Math.max(
        1,
        Math.min(
          30,
          Math.round((e.clientX - r.left) / px) - between(start, TODAY),
        ),
      ),
    );
  };
  return (
    <div className="rb" dir="ltr" ref={box}>
      <div className="rb-pays">
        {coins.map((p, i) => {
          const a = spot(p),
            late = isLate(c, p);
          return (
            <span
              key={p.id}
              data-paid={!!p.paid || undefined}
              data-late={late || undefined}
              data-hit={p.id === hit || undefined}
              data-side={a < 12 ? 'start' : a > 84 ? 'end' : undefined}
              style={{ left: `${a}%`, '--i': i } as CSSProperties}
            >
              <i aria-hidden>
                {p.paid ? <Check size={12} /> : <Clock size={12} />}
              </i>
              {/* Two sums that would lie on each other: the later one speaks, and the list below has both. */}
              {(!coins[i + 1] ||
                ((spot(coins[i + 1]!) - a) / 100) * W > 104) && (
                <bdi>{money(p.minor, x.cur)}</bdi>
              )}
            </span>
          );
        })}
      </div>
      <div
        className="rb-bar"
        /* A picture while it is only looked at. With the handle in it, a group that holds a slider. */
        role={cool === null ? 'img' : 'group'}
        aria-label={t(
          `${date(start, 'long')} to ${date(add(end, -1), 'long')}`,
          `من ${date(start, 'long')} لـ ${date(add(end, -1), 'long')}`,
        )}
      >
        <span className="rb-days" style={{ '--n': span } as CSSProperties} />
        <span
          className="rb-lit"
          style={{ width: `${here}%` }}
          data-over={over || undefined}
        />
        {ices.map((f) => (
          <span
            key={f.id}
            className="rb-ice"
            data-live={f.live || undefined}
            style={{ left: `${X(f.on)}%`, width: `${(f.len / span) * 100}%` }}
          >
            <Snowflake size={16} aria-hidden />
          </span>
        ))}
        {!over && <span className="rb-now" style={{ left: `${here}%` }} />}
        {cool !== null && (
          <span
            className="rb-pull"
            data-edge={X(add(TODAY, cool)) > 88 || undefined}
            role="slider"
            tabIndex={0}
            ref={(e) => {
              if (e && !e.dataset.on) {
                e.dataset.on = '';
                e.focus({ preventScroll: true });
              }
            }}
            aria-label={t('Days to freeze', 'أيام التجميد')}
            aria-valuemin={1}
            aria-valuemax={30}
            aria-valuenow={cool}
            aria-valuetext={unit(cool, 'day')}
            onKeyDown={(e) => {
              if (
                e.defaultPrevented ||
                isImeKey(e.nativeEvent) ||
                e.metaKey ||
                e.ctrlKey ||
                e.altKey ||
                e.shiftKey
              )
                return;
              const d =
                e.key === 'ArrowRight' || e.key === 'ArrowUp'
                  ? 1
                  : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                    ? -1
                    : e.key === 'PageUp'
                      ? 7
                      : e.key === 'PageDown'
                        ? -7
                        : 0;
              if (d) {
                e.preventDefault();
                setCool(Math.max(1, Math.min(30, cool + d)));
              }
              if (e.key === 'Escape' && !e.repeat) {
                e.preventDefault();
                e.stopPropagation();
                leave();
              }
            }}
            style={{ left: `${X(add(TODAY, cool))}%` }}
            onPointerDown={(e) => {
              pull.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={onMove}
            onPointerUp={() => {
              pull.current = false;
            }}
          >
            <b>
              <bdi dir={lang === 'ar' ? 'rtl' : 'ltr'}>{unit(cool, 'day')}</bdi>
            </b>
            <i />
          </span>
        )}
      </div>
      <div className="rb-ends">
        <span dir="auto">{date(start, 'long')}</span>
        {months.map((d) => {
          const a = X(d);
          return a > 13 && a < 87 && Math.abs(a - here) > 5 ? (
            <small key={d} dir="auto" style={{ left: `${a}%` }}>
              {month(d)}
            </small>
          ) : null;
        })}
        {!over && here > (W < 560 ? 38 : 13) && here < (W < 560 ? 62 : 87) && (
          <small data-now style={{ left: `${here}%` }}>
            {t('Today', 'النهارده')}
          </small>
        )}
        <span dir="auto">{date(add(end, -1), 'long')}</span>
      </div>
    </div>
  );
}
/** Every term where it stood and as long as it lasted. The empty stretches are the time they were away. */
function Journey({
  c,
  open,
  pick,
}: {
  c: Client;
  open: Term;
  pick: (id: string) => void;
}) {
  const { t, date, unit, money, n } = useSay(),
    { past, olderTerms } = useFile(),
    { today: TODAY } = c,
    strip = useRef<HTMLDivElement>(null),
    [box, W] = useWide<HTMLDivElement>(1300);
  useDrag(strip);
  const list = c.terms.filter((x) => x.start && x.end! > x.start),
    a = list[0]!.start!,
    z = [list[list.length - 1]!.end!, add(TODAY, 1)].sort().pop()!,
    days = between(a, z),
    per = Math.max((W - 8) / days, W < 640 ? 1.5 : 1.7),
    wide = days * per;
  const here = between(a, TODAY) * per,
    many = c.past.count,
    since = c.past.since ?? a;
  /* Older ones come in on the left. What was in view stays where it was. */
  const before = useRef(a);
  useLayoutEffect(() => {
    if (strip.current && a < before.current)
      strip.current.scrollLeft += between(a, before.current) * per;
    before.current = a;
  }, [a, per]);
  const shownFor = useRef('');
  useEffect(() => {
    /* The same subscription in a longer strip: nobody asked to go anywhere. */
    const same = shownFor.current === `${open.id}${W}`;
    shownFor.current = `${open.id}${W}`;
    if (same) return;
    const el = strip.current,
      o = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && o)
      el.scrollTo({
        left: o.offsetLeft + o.offsetWidth / 2 - el.clientWidth / 2,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  }, [open.id, wide, W]);
  /* The unfolded term below points at its place on the track. */
  const point = () => {
    const el = strip.current,
      o = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && o)
      el.closest<HTMLElement>('.sb2')?.style.setProperty(
        '--at',
        `${Math.round(Math.max(44, Math.min(el.clientWidth - 44, o.offsetLeft + o.offsetWidth / 2 - el.scrollLeft)))}px`,
      );
  };
  useEffect(point, [open.id, wide]);
  const years: string[] = [];
  for (let y = Number(a.slice(0, 4)) + 1; `${y}-01-01` < z; y++)
    years.push(`${y}-01-01`);
  const key = (e: React.KeyboardEvent, i: number) => {
    if (
      e.defaultPrevented ||
      isImeKey(e.nativeEvent) ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey
    )
      return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0,
      x = list[i + d];
    if (d && x) {
      e.preventDefault();
      pick(x.id);
      requestAnimationFrame(() =>
        strip.current
          ?.querySelectorAll<HTMLElement>('.jr-term')
          [i + d]?.focus({ preventScroll: true }),
      );
    }
  };
  return (
    <section className="jr" aria-labelledby="jr" ref={box}>
      <div className="jr-head">
        <h3 id="jr">
          {t('The whole journey', 'الرحلة كلها')}{' '}
          <small>
            {t(
              `${n(many)} subscriptions since ${date(since, 'long')}`,
              `${many === 2 ? 'اشتراكين' : `${n(many)} ${many <= 10 ? 'اشتراكات' : 'اشتراك'}`} من ${date(since, 'long')}`,
            )}
          </small>
        </h3>
        {c.past.terms > 0 && (
          <span>
            {past.terms === 'failed' && (
              <small role="alert">
                {t('They could not be read.', 'مقدرناش نقراهم.')}
              </small>
            )}
            <button
              type="button"
              className="cx-soft"
              disabled={past.terms === 'busy'}
              onClick={() => void olderTerms()}
            >
              {past.terms === 'busy'
                ? t('Opening', 'بنفتح')
                : past.terms === 'failed'
                  ? t('Try again', 'جرّب تاني')
                  : t(
                      `Earlier ones (${n(c.past.terms)})`,
                      `اللي قبلهم (${n(c.past.terms)})`,
                    )}
            </button>
          </span>
        )}
      </div>
      <div className="jr-strip" ref={strip} dir="ltr" onScroll={point}>
        <div style={{ inlineSize: wide }}>
          {years.map((y) => (
            <span
              key={y}
              className="jr-year"
              data-z={between(y, z) * per < 60 || undefined}
              style={{ left: between(a, y) * per }}
            >
              {y.slice(0, 4)}
            </span>
          ))}
          {list.map((x, i) => {
            const e = x.end!,
              l = between(a, x.start!) * per,
              w = between(x.start!, e) * per,
              prev = i ? list[i - 1]!.end! : null,
              gap = prev ? between(prev, x.start!) : 0,
              st = e <= TODAY ? 'past' : x.start! > TODAY ? 'ahead' : 'now',
              part = Math.max(
                0,
                Math.min(1, between(x.start!, TODAY) / between(x.start!, e)),
              );
            return (
              <span key={x.id}>
                {gap > 3 && (
                  <span
                    className="jr-gap"
                    style={{ left: between(a, prev!) * per, width: gap * per }}
                  >
                    {gap * per > 74 && (
                      <small dir="auto">
                        {t(
                          `${unit(Math.round(gap / 7), 'week')} away`,
                          `${unit(Math.round(gap / 7), 'week')} غياب`,
                        )}
                      </small>
                    )}
                  </span>
                )}
                <button
                  type="button"
                  className="jr-term"
                  data-st={st}
                  data-tier={x.pack.tier}
                  aria-pressed={x.id === open.id}
                  onClick={() => pick(x.id)}
                  onKeyDown={(k) => key(k, i)}
                  style={
                    {
                      left: l,
                      width: Math.max(28, w - 4),
                      '--part': part,
                      '--i': i,
                    } as CSSProperties
                  }
                >
                  <span className="sr-only">
                    {w > 96 ? '' : `${x.pack.name}, ${money(x.minor, x.cur)}, `}
                    {date(x.start!, 'long')} – {date(add(e, -1), 'long')}:{' '}
                  </span>
                  {x.freezes
                    .filter((f) => f.held)
                    .map((f) => (
                      <i
                        key={f.id}
                        className="jr-ice"
                        style={{
                          left: between(x.start!, f.on) * per,
                          width: Math.max(4, f.held * per),
                        }}
                      />
                    ))}
                  {w > 96 && (
                    <span dir="auto">
                      <b>
                        <bdi>{x.pack.name}</bdi>
                      </b>
                      <small>{money(x.minor, x.cur)}</small>
                    </span>
                  )}
                  <span className="jr-pays" aria-hidden>
                    {x.payments.map((p) => (
                      <u key={p.id} data-paid={!!p.paid || undefined} />
                    ))}
                  </span>
                </button>
              </span>
            );
          })}
          <span className="jr-now" style={{ left: here }}>
            <small dir="auto">{t('Today', 'النهارده')}</small>
          </span>
        </div>
      </div>
    </section>
  );
}
/** The chosen term, unfolded: what was bought on the left, and everything dated that happened to it, in order. */
function Inside({
  c,
  x,
  pay,
  now,
}: {
  c: Client;
  x: Term;
  pay: string | null;
  now: boolean;
}) {
  const { t, n, date, unit, money } = useSay(),
    { today: TODAY } = c,
    how = {
      first: t('First subscription', 'أول اشتراك'),
      renewal: t('Renewal', 'تجديد'),
      upgrade: t('Upgrade', 'ترقية'),
    },
    got = x.payments
      .filter((p) => p.paid)
      .reduce((s, p) => s + p.minor - p.back, 0),
    all = x.payments.reduce((s, p) => s + p.minor, 0),
    e = x.end;
  const lines: { id: string; on: string; k: string; node: ReactNode }[] = [
    ...(x.start
      ? [
          {
            id: 'start',
            on: x.start,
            k: 'edge',
            node: <b>{t('First day', 'أول يوم')}</b>,
          },
        ]
      : []),
    ...x.was.map((w, i) => ({
      id: `was${i}`,
      on: w.on,
      k: 'edge',
      node: (
        <span>
          <b>
            {w.smaller
              ? t('Moved to a smaller package', 'اتنقل لباقة أصغر')
              : t('Upgraded', 'اترقّى')}
          </b>
          <small>
            {t('from', 'من')} <bdi>{w.name}</bdi>
          </small>
        </span>
      ),
    })),
    ...x.payments.map((p) => {
      const late = isLate(c, p);
      return {
        id: p.id,
        on: p.paid ?? p.due ?? '',
        k: p.paid ? 'paid' : late ? 'late' : 'due',
        node: (
          <>
            <span>
              <b>
                {p.upgrade
                  ? t('The difference', 'فرق الترقية')
                  : p.of > 1
                    ? t(
                        `Payment ${n(p.n)} of ${n(p.of)}`,
                        `الدفعة ${n(p.n)} من ${n(p.of)}`,
                      )
                    : t('Payment', 'الدفعة')}
              </b>
              <small>
                {p.back > 0
                  ? t(
                      `${money(p.back, x.cur)} given back`,
                      `رجع منها ${money(p.back, x.cur)}`,
                    )
                  : p.paid
                    ? t('received', 'وصلت')
                    : !c.approved
                      ? t('after approval', 'بعد الموافقة')
                      : late
                        ? t('overdue', 'متأخرة')
                        : !p.due
                          ? t('counted from the first day', 'بتتحسب من أول يوم')
                          : t('due', 'ميعادها')}
              </small>
            </span>
            <Out
              c={c}
              to="payments"
              term={x}
              pay={p}
              label={
                p.of > 1
                  ? t(
                      `Payment ${p.n} in Payments`,
                      `الدفعة ${p.n} في المدفوعات`,
                    )
                  : t('This payment in Payments', 'الدفعة دي في المدفوعات')
              }
            >
              {t('In Payments', 'في المدفوعات')}
            </Out>
            <em>
              <bdi dir="ltr">{money(p.minor, x.cur)}</bdi>
            </em>
          </>
        ),
      };
    }),
    ...x.freezes.map((f) => ({
      id: f.id,
      on: f.on,
      k: f.removed ? 'off' : 'ice',
      node: (
        <span>
          <b>
            {t(
              `Frozen ${unit(f.removed ? f.days : f.held, 'day')}`,
              `تجميد ${unit(f.removed ? f.days : f.held, 'day')}`,
            )}
          </b>
          <small>
            {f.removed
              ? t('undone', 'اتلغى')
              : f.stopped
                ? t(
                    `ended early, ${n(f.days)} planned`,
                    `وقف بدري، كان ${n(f.days)}`,
                  )
                : t(
                    `the last day moved by ${unit(f.held, 'day')}`,
                    `آخر يوم اتأخر ${unit(f.held, 'day')}`,
                  )}
          </small>
        </span>
      ),
    })),
    ...(e
      ? [
          {
            id: 'end',
            on: add(e, -1),
            k: e <= TODAY ? 'edge' : 'ahead',
            node: <b>{t('Last day', 'آخر يوم')}</b>,
          },
        ]
      : []),
    ...(c.refund && x === currentTerm(c)
      ? [
          {
            id: 'refund',
            on: c.refund.on,
            k: 'late',
            node: (
              <>
                <span>
                  <b>{t('Money given back', 'الفلوس رجعت')}</b>
                  <small>
                    {/* A part of the money goes back and the plan goes on. */}
                    {c.closed || c.life === 'refunded'
                      ? t('the subscription closed', 'الاشتراك اتقفل')
                      : t('the plan goes on', 'الاشتراك مكمّل')}
                  </small>
                </span>
                <em>
                  <bdi dir="ltr">{money(c.refund.minor, c.refund.cur)}</bdi>
                </em>
              </>
            ),
          },
        ]
      : []),
  ].sort((p, q) =>
    p.id === 'end'
      ? 1
      : q.id === 'end'
        ? -1
        : (p.on || '9').localeCompare(q.on || '9'),
  );
  return (
    <>
      <header data-tier={x.pack.tier}>
        <small>
          {how[x.how]}
          {now ? ` · ${t('current', 'الحالي')}` : ''}
        </small>
        <h3>
          <bdi>{x.pack.name}</bdi>
        </h3>
        <p>
          <b>{unit(x.pack.days, 'day')}</b>
          <b>
            <bdi dir="ltr">{money(x.minor, x.cur)}</bdi>
          </b>
        </p>
        <small>
          {x.was.at(-1)?.smaller
            ? t('Price on the day they moved to it', 'السعر يوم ما اتنقلها')
            : t('Price on the day it was bought', 'السعر يوم ما اتشترت')}
        </small>
        <Out c={c} to="packages" term={x}>
          {t('Open the package', 'افتح الباقة')}
        </Out>
      </header>
      <div>
        <ol>
          {lines.map((l) => (
            <li key={l.id} data-k={l.k} data-hit={l.id === pay || undefined}>
              <time dateTime={l.on || undefined}>
                {l.on ? date(l.on, 'long') : t('no day yet', 'لسه من غير يوم')}
              </time>
              <i aria-hidden>
                {l.k === 'paid' ? (
                  <Check size={14} />
                ) : l.k === 'late' || l.k === 'due' ? (
                  <Clock size={13} />
                ) : l.k === 'ice' || l.k === 'off' ? (
                  <Snowflake size={13} />
                ) : null}
              </i>
              {l.node}
            </li>
          ))}
        </ol>
        <p className="in2-sum">
          <span>{t('Received', 'اللي وصل')}</span>
          <span className="in2-fill" aria-hidden>
            <i style={{ inlineSize: `${(got / Math.max(1, all)) * 100}%` }} />
          </span>
          <b>
            <bdi dir="ltr">{money(got, x.cur)}</bdi>
          </b>
          <small>
            {t(`of ${money(all, x.cur)}`, `من ${money(all, x.cur)}`)}
          </small>
        </p>
      </div>
    </>
  );
}
/** Straight to that payment, or that package. Coming back finds this subscription open, with the keyboard on the link that was followed. */
function Out({
  c,
  to,
  term,
  pay,
  children,
  label,
}: {
  c: Client;
  to: 'payments' | 'packages';
  term: Term;
  pay?: Term['payments'][number];
  children: ReactNode;
  label?: string;
}) {
  const q = useQuery(),
    there = new URLSearchParams({ workspace: c.ws });
  if (!pay) there.set('p', term.pack.id);
  else {
    /* Payments keeps what was received in the month it was recorded. */
    const month = pay.paid ? (pay.booked ?? pay.paid).slice(0, 7) : null;
    if (month && month !== c.today.slice(0, 7)) there.set('month', month);
    if (!pay.upgrade) there.set('open', pay.id);
  }
  return (
    <Link
      className="sb-out"
      aria-label={label}
      href={`/${to}?${there}`}
      onClick={() => q.set({ term: term.id, pay: pay?.id ?? null }, 'replace')}
    >
      {children}
      <ArrowUpRight size={14} aria-hidden className="cx-flip" />
    </Link>
  );
}
function RenewAsk({ c, close }: { c: Client; close: () => void }) {
  const { t, date, unit, money } = useSay(),
    { port, act, tell, doubt } = useFile(),
    last = c.terms[c.terms.length - 1]!,
    offers = c.sub!.offers,
    same = offers.find((x) => x.id === last.pack.id),
    planned = c.sub!.next,
    agreed =
      planned &&
      !planned.on &&
      (planned.state === 'ready' || planned.state === 'price')
        ? offers.find((x) => x.id === planned.offer)
        : undefined;
  /* What was agreed for this renewal, what they have now, then the rest in the order they are sold. */
  const list = [
      ...new Set([agreed, same, ...offers].filter((x): x is Offer => !!x)),
    ],
    [pick, setPick] = useState(list[0]!.id),
    [got, setGot] = useState(false),
    [asked, setAsked] = useState(false),
    box = useRef<HTMLInputElement>(null);
  const p = list.find((x) => x.id === pick) ?? list[0]!,
    end = lastEnd(c),
    start = end && end > c.today ? end : c.today;
  return (
    <Ask open close={close} title={t('Record a renewal', 'سجّل تجديد')} who={c}>
      <div
        className="cd-pick"
        role="radiogroup"
        aria-label={t('Package', 'الباقة')}
      >
        {list.map((x) => (
          <label key={x.id} data-on={p.id === x.id || undefined}>
            <input
              type="radio"
              name="renew"
              checked={p.id === x.id}
              disabled={!!doubt}
              onChange={() => {
                setPick(x.id);
                setGot(false);
              }}
            />
            <span>
              <b>
                <bdi>{x.name}</bdi>
              </b>
              <small>
                {unit(x.days, 'day')}
                {x === agreed
                  ? t(', agreed for this renewal', '، المتفق عليها للتجديد ده')
                  : x === same
                    ? t(', same as now', '، زي الحالية')
                    : ''}
              </small>
            </span>
            <em className="rn-m">
              <bdi dir="ltr">{money(x.minor, x.cur)}</bdi>
            </em>
          </label>
        ))}
      </div>
      {planned && !(agreed && planned.state === 'ready') && (
        <p className="cd-note">
          {agreedLine(planned, { t, date })}{' '}
          {planned.on
            ? t(
                'A renewal takes its place, and cancels it.',
                'التجديد هياخد مكانه ويلغيه.',
              )
            : stateLine(planned, t, money)}
        </p>
      )}
      {agreed && p !== agreed && (
        <p className="cd-note">
          {t(
            `${agreed.name}, ${unit(agreed.days, 'day')}, was agreed for this renewal. This one takes its place.`,
            `المتفق عليه للتجديد ده ${agreed.name}، ${unit(agreed.days, 'day')}. دي هتاخد مكانها.`,
          )}
        </p>
      )}
      <p>
        {t(
          `Runs ${date(start, 'long')} to ${date(add(start, p.days - 1), 'long')}.`,
          `من ${date(start, 'long')} لـ ${date(add(start, p.days - 1), 'long')}.`,
        )}
      </p>
      <label className="rn-got">
        <input
          ref={box}
          type="checkbox"
          checked={got}
          disabled={!!doubt}
          aria-invalid={asked && !got}
          aria-describedby="rn-e"
          onChange={(e) => setGot(e.target.checked)}
        />
        <span>
          {t(
            `The gym already received ${money(p.minor, p.cur)}`,
            `الجيم استلم ${money(p.minor, p.cur)} فعلًا`,
          )}
          <small>
            {t(
              'LIFTER only records it. Nobody is charged.',
              'LIFTER بيسجّل بس. مفيش فلوس بتتسحب من حد.',
            )}
          </small>
        </span>
      </label>
      {asked && !got && (
        <p ref={shown} id="rn-e" role="alert" className="cd-bad">
          {t(
            'Tick this first: a renewal is recorded only after the money has arrived.',
            'علّم هنا الأول: التجديد بيتسجل بعد ما الفلوس توصل بس.',
          )}
        </p>
      )}
      <Act
        label={t('Record the renewal', 'سجّل التجديد')}
        busyLabel={t('Recording', 'بنسجّل')}
        ready={() => {
          if (got) return true;
          setAsked(true);
          box.current?.focus();
          return false;
        }}
        close={close}
        go={async () => {
          const receipt = t(
              `Renewal recorded: ${p.name}, ${date(start, 'long')} to ${date(add(start, p.days - 1), 'long')}, ${money(p.minor, p.cur)}.`,
              `التجديد اتسجّل: ${p.name}، من ${date(start, 'long')} لـ ${date(add(start, p.days - 1), 'long')}، ${money(p.minor, p.cur)}.`,
            ),
            said = (x: Done): Done => {
              if (x.ok) tell(receipt);
              /* Seen as it is now, the money has to be confirmed again. */
              else if (x.why === 'changed') {
                setGot(false);
                setAsked(false);
              }
              return !x.ok && x.again
                ? { ...x, again: async () => said(await x.again!()) }
                : x;
            };
          return said(await act(() => port.renew(p.id), renewed(p.id)));
        }}
      />
    </Ask>
  );
}
