'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here; these hold what is heavy to draw */
import {
  AlarmClock,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Coins,
  Dumbbell,
  Hourglass,
  Plus,
  Salad,
  Snowflake,
  Sparkles,
  Target,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { wordsOf } from './answers';
import {
  add,
  between,
  coachOf,
  currentTerm,
  iceNow,
  isLate,
  lastEnd,
  scaleOf,
  usableDays,
  usualHours,
  spentOf,
  weekState,
  type Client,
} from './model';
import { Disc } from './Disc';
import { firstName, useFile, useSay } from './kit';
import { airOf, Horizon, skyAt } from './Sky';
import { calmOf, type Step, type Tab } from './steps';
import { curve, Face, Roll, round, runs, SPRING, useSeen } from './vis';
import { CopyText } from './Record';

export const GOAL = {
  fat_loss: ['Lose fat', 'خسارة دهون'],
  muscle_gain: ['Build muscle', 'زيادة عضل'],
  maintenance: ['Stay as they are', 'ثبات'],
} as const;
type Open = (t: Tab, more?: { [k: string]: string | null }) => void;

export function Overview({
  c,
  steps,
  act,
  open,
  setAsk,
}: {
  c: Client;
  steps: Step[];
  act: (s: Step) => void;
  open: Open;
  setAsk: (a: 'goal' | 'coach') => void;
}) {
  const say = useSay(),
    { t, n, date, lang } = say,
    { answers, port } = useFile(),
    { today: TODAY, now: NOW } = c,
    term = currentTerm(c),
    first = steps[0],
    /* The second thing that cannot wait is seen together with the first, not below the picture. */
    also = steps.slice(1).find((s) => /^(last|ended|pay|late)/.test(s.id)),
    calm = calmOf(c, say);
  const [metric, setMetric] = useState<string | null>(null);
  const has = term?.start
    ? c.metrics.filter((m) =>
        m.points.some((p) => p.on >= term.start! && p.on < term.end!),
      )
    : [];
  const m = has.find((x) => x.key === metric) ?? has[0];
  const end = lastEnd(c),
    left = end ? between(TODAY, end) : null,
    ice = iceNow(c);
  const [seen, setSeen] = useState<{ id: string | null; day: string | null }>({
      id: null,
      day: null,
    }),
    look = useCallback(
      (id: string | null, day: string | null) => setSeen({ id, day }),
      [],
    );
  const inTerm =
      m && term?.start
        ? m.points.filter((p) => p.on >= term.start! && p.on < term.end!)
        : [],
    zed = inTerm.find((p) => p.id === seen.id) ?? inTerm[inTerm.length - 1],
    unread = !!seen.day && !seen.id,
    from = inTerm[0];
  const x = first?.checkin ? c.weeks.find((k) => k.id === first.checkin) : null,
    words = x ? wordsOf(answers[x.id])[0] : undefined;
  /* A plan that is ahead of its client says so where the plan stands. */
  const rest = steps
    .slice(1)
    .filter((s) => s !== also && s.id !== 'nutrition' && s.id !== 'workout');
  const spent = x?.sent ? spentOf(x, NOW) : 0;
  return (
    <div className="ov2">
      <section
        className="sky"
        data-air={airOf(c)}
        aria-labelledby="ov-now"
        style={skyAt(c, term) as CSSProperties}
      >
        <i className="sky-sun" aria-hidden />
        <i className="sky-far" aria-hidden />
        <div className="sky-top">
          <div className="sky-lead">
            {x?.sent ? (
              <Clock24 part={spent} late={spent > 1} />
            ) : first?.id === 'last' ? (
              <span className="sky-mark" aria-hidden>
                <AlarmClock size={30} strokeWidth={2.25} />
              </span>
            ) : first?.id === 'ice' ? (
              <span className="sky-mark" aria-hidden>
                <Snowflake size={30} strokeWidth={2} />
              </span>
            ) : first?.id === 'ending' ? (
              <span className="sky-mark" aria-hidden>
                <Hourglass size={28} strokeWidth={2} />
              </span>
            ) : null}
            <div>
              <h2 id="ov-now">{first ? first.say : calm.say}</h2>
              <p>{first ? first.why : calm.why}</p>
              {words && <blockquote dir="auto">{words}</blockquote>}
              {first?.act && (
                <button
                  type="button"
                  className="sky-go"
                  onClick={() => act(first)}
                >
                  {first.act.label}
                </button>
              )}
              {also && (
                <button
                  type="button"
                  className="sky-also"
                  data-late={also.id.startsWith('late') || undefined}
                  onClick={() => act(also)}
                >
                  <i aria-hidden>
                    {also.id.startsWith('pay') ? (
                      <Coins size={17} />
                    ) : also.id === 'last' ? (
                      <AlarmClock size={17} />
                    ) : (
                      <Clock size={17} />
                    )}
                  </i>
                  <span>
                    <b>{also.say}</b>
                    <small>{also.why}</small>
                  </span>
                  <ArrowUpRight size={16} aria-hidden className="cx-flip" />
                </button>
              )}
            </div>
          </div>
          {zed && m ? (
            <button
              type="button"
              className="sky-left"
              data-m={m.hue}
              onClick={() => open('progress', { metric: m.key })}
            >
              <span className="sky-of">{m.name[lang]}</span>
              {unread ? (
                <b>—</b>
              ) : (
                <b>
                  <Roll text={n(zed.value)} />
                  <i>{m.unit[lang]}</i>
                </b>
              )}
              <span>
                {unread ? (
                  t('not measured yet', 'لسه ما اتقاسش')
                ) : zed === from ? (
                  date(zed.on, 'long')
                ) : (
                  <>
                    <bdi dir="ltr">
                      {say.signed(round(zed.value - from!.value)) || '0'}
                    </bdi>{' '}
                    {t(`since ${date(from!.on)}`, `من ${date(from!.on)}`)}
                  </>
                )}
              </span>
            </button>
          ) : (
            term && (
              <button
                type="button"
                className="sky-left"
                onClick={() => open('subscription')}
              >
                {!term?.start ? (
                  <>
                    <b>{n(term?.pack.days ?? 0)}</b>
                    <span>
                      {['refunded', 'rejected', 'other'].includes(c.life)
                        ? t('days, never started', 'يوم، ما بدأوش')
                        : t('days, not started', 'يوم، لسه ما بدأوش')}
                    </span>
                  </>
                ) : left === null ? (
                  <>
                    <b>—</b>
                    <span>{t('no end date', 'من غير تاريخ نهاية')}</span>
                  </>
                ) : left <= 0 ? (
                  <>
                    <b>{n(Math.abs(left!))}</b>
                    <span>
                      {t('days since it ended', 'يوم من ساعة ما خلص')}
                    </span>
                  </>
                ) : (
                  <>
                    <b>{n(usableDays(c)!)}</b>
                    <span>
                      {ice
                        ? t('days left when it returns', 'يوم فاضل لما يرجع')
                        : left === 1
                          ? t('day left, today', 'يوم، النهارده')
                          : t(
                              'days left',
                              lang === 'ar' &&
                                left! % 100 >= 3 &&
                                left! % 100 <= 10
                                ? 'أيام فاضلة'
                                : 'يوم فاضل',
                            )}
                    </span>
                  </>
                )}
                <small>
                  <bdi>{term?.pack.name}</bdi>
                  <ArrowUpRight size={14} aria-hidden className="cx-flip" />
                </small>
              </button>
            )
          )}
        </div>
        {term && c.approved && (
          <>
            <div className="sky-row">
              {has.length > 1 && (
                <div
                  className="sky-pick"
                  role="group"
                  aria-label={t(
                    'Measurement in the picture',
                    'القياس اللي في الرسم',
                  )}
                >
                  {has.map((k) => (
                    <button
                      key={k.key}
                      type="button"
                      data-m={k.hue}
                      aria-pressed={k === m}
                      onClick={() => setMetric(k.key)}
                    >
                      {k === m && (
                        <motion.i
                          layoutId="sky-pick"
                          transition={SPRING}
                          aria-hidden
                        />
                      )}
                      <span>{k.name[lang]}</span>
                    </button>
                  ))}
                </div>
              )}
              {term.start && term.checkins.length > 0 && (
                <Halved
                  late={term.checkins.some((x) => weekState(x, NOW) === 'late')}
                />
              )}
            </div>
            {term.start ? (
              <Horizon
                c={c}
                term={term}
                metric={m?.key ?? null}
                week={(k) => open('checkins', { week: String(k) })}
                onSeen={look}
              />
            ) : ['refunded', 'rejected', 'other'].includes(c.life) ? null : (
              <Gates c={c} weeks={Math.ceil(term.pack.days / 7)} open={open} />
            )}
          </>
        )}
      </section>
      {rest.length > 0 && (
        <ul className="nudge" aria-label={t('After that', 'بعد كده')}>
          {rest.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                data-tone={s.tone}
                data-kind={s.id.replace(/\d+$/, '')}
                onClick={() => act(s)}
              >
                <i aria-hidden>
                  {s.id === 'nutrition' ? (
                    <Salad size={18} />
                  ) : s.id === 'workout' ? (
                    <Dumbbell size={18} />
                  ) : s.id === 'goal' ? (
                    <Target size={18} />
                  ) : /^(pay|ci|late)/.test(s.id) ? (
                    <Clock size={18} />
                  ) : (
                    <Sparkles size={18} />
                  )}
                </i>
                <span>
                  <b>{s.say}</b>
                  <small>{s.why}</small>
                </span>
                <ArrowUpRight size={17} aria-hidden className="cx-flip" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {c.approved && (
        <Halves
          c={c}
          open={open}
          change={port.coach ? () => setAsk('coach') : undefined}
        />
      )}
      {c.terms.length > 0 && c.past.money && <Money c={c} open={open} />}
      <About c={c} setAsk={setAsk} />
    </div>
  );
}
/** What the two halves of a week mean, where they stand. */
export function Halved({ late }: { late: boolean }) {
  const { t } = useSay();
  return (
    <p className="halved">
      <Disc s="answered" size={16} />
      {t('top: sent, bottom: reviewed', 'فوق: اتبعتت، تحت: اتراجعت')}
      {late && t(', red: late', '، أحمر: متأخرة')}
    </p>
  );
}
/** Two plans stand between the client and the first day. Both have to be there before any week begins. */
function Gates({ c, weeks, open }: { c: Client; weeks: number; open: Open }) {
  const { t, date } = useSay();
  return (
    <div className="gates">
      {(
        [
          ['workout', c.workout, Dumbbell, t('Workout plan', 'خطة التمرين')],
          ['nutrition', c.nutrition, Salad, t('Nutrition plan', 'خطة التغذية')],
        ] as const
      ).map(([k, p, I, l]) => {
        const ok = !!p?.rev;
        return (
          <button
            key={k}
            type="button"
            data-ok={ok || undefined}
            onClick={() => open(k)}
          >
            <i aria-hidden>{ok ? <Check size={20} /> : <I size={20} />}</i>
            <span>
              <b>{l}</b>
              <small>
                {ok
                  ? t(
                      `Sent ${date(p!.sent ?? p!.edited)}`,
                      `اتبعتت ${date(p!.sent ?? p!.edited)}`,
                    )
                  : p
                    ? t('Draft, not sent', 'مسودة، لسه ما اتبعتتش')
                    : t('Not written yet', 'لسه ما اتكتبتش')}
              </small>
            </span>
          </button>
        );
      })}
      <span className="gates-go">
        <b>{t('Day 1', 'أول يوم')}</b>
        <span aria-hidden>
          {Array.from({ length: Math.min(weeks, 26) }, (_, i) => (
            <i key={i} style={{ '--i': i } as CSSProperties} />
          ))}
        </span>
      </span>
    </div>
  );
}
/** The 24 hours a review has, around the half that is still open. */
export function Clock24({
  part,
  late,
  size = 96,
  children,
}: {
  part: number;
  late?: boolean;
  size?: number;
  children?: ReactNode;
}) {
  const { t, n } = useSay(),
    r = 42,
    p = Math.min(1, part),
    h = Math.max(1, Math.floor(late ? part * 24 - 24 : 24 - part * 24)),
    a = Math.PI * (1 - p),
    k = 2 * Math.PI * r;
  return (
    <span
      className="c24"
      data-late={late || undefined}
      style={{ inlineSize: size, blockSize: size }}
      role="img"
      aria-label={
        late
          ? h >= 48
            ? t(
                `${Math.floor(h / 24)} days late`,
                `متأخرة ${n(Math.floor(h / 24))} يوم`,
              )
            : t(`${h} hours late`, `متأخرة ${n(h)} ساعة`)
          : t(`${h} of 24 hours left`, `فاضل ${n(h)} من 24 ساعة`)
      }
    >
      <svg viewBox="-50 -50 100 100" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => {
          const q = (i / 24) * 2 * Math.PI - Math.PI / 2;
          const at2 = (v: number) => v.toFixed(2);
          return (
            <line
              key={i}
              x1={at2(Math.cos(q) * 47)}
              y1={at2(Math.sin(q) * 47)}
              x2={at2(Math.cos(q) * (i % 6 ? 45 : 43))}
              y2={at2(Math.sin(q) * (i % 6 ? 45 : 43))}
              className="c24-tick"
            />
          );
        })}
        <circle r={36} className="c24-track" />
        <motion.circle
          r={36}
          className="c24-run"
          transform="rotate(-90)"
          strokeDasharray={2 * Math.PI * 36}
          initial={{ strokeDashoffset: 2 * Math.PI * 36 }}
          animate={{ strokeDashoffset: 2 * Math.PI * 36 * (1 - p) }}
          transition={{ duration: 0.9, ease: [0.23, 1, 0.32, 1] }}
          data-k={k * a ? '' : undefined}
        />
      </svg>
      {children ?? (
        <span aria-hidden>
          <b>
            <bdi dir="ltr">
              {late ? '+' : ''}
              {n(h >= 48 ? Math.floor(h / 24) : h)}
            </bdi>
          </b>
          <small>{h >= 48 ? t('d', 'ي') : t('h', 'س')}</small>
        </span>
      )}
    </span>
  );
}
/** The week's disc, opened to the size of the page: what the client brings stands on the seam, what the coach gives hangs from it. */
function Halves({
  c,
  open,
  change,
}: {
  c: Client;
  open: Open;
  change?: () => void;
}) {
  const { t } = useSay(),
    [box, seen] = useSeen<HTMLDivElement>(),
    who = firstName(c);
  return (
    <div
      className="hv"
      ref={box}
      data-wait={seen ? undefined : ''}
      role="group"
      aria-label={t(
        `What ${who} brings and what the coach gives`,
        `اللي جاي من ${who} واللي جاي من المدرب`,
      )}
    >
      <Body c={c} open={open} />
      <section className="hv-low" aria-label={t('From the coach', 'من المدرب')}>
        <Coach c={c} open={open} change={change} />
        <Training c={c} open={open} />
        <Food c={c} open={open} />
      </section>
    </div>
  );
}
/** Every measurement as a hill on the seam, all on one stretch of time. */
function Body({ c, open }: { c: Client; open: Open }) {
  const { t, n, date, signed, lang } = useSay(),
    { draft } = useFile(),
    first = c.approved && !c.closed ? c.asked[0] : undefined,
    { today: TODAY } = c,
    id = useId().replace(/\W/g, '');
  const list = c.metrics.filter((m) => m.points.length),
    term = currentTerm(c),
    who = firstName(c);
  /* This subscription when it already has a line to show; half a year when it does not. */
  const from =
    term?.start &&
    list.some((m) => m.points.filter((p) => p.on >= term.start!).length > 1)
      ? term.start
      : list.reduce(
          (a, m) => (m.points[0]!.on < a ? m.points[0]!.on : a),
          TODAY,
        );
  const lo = from < add(TODAY, -400) ? add(TODAY, -400) : from,
    span = Math.max(1, between(lo, TODAY));
  if (!list.length)
    return (
      <section className="hv-top" data-none aria-labelledby="ov-body">
        <h3 id="ov-body">{t(`${who}’s body`, `جسم ${who}`)}</h3>
        <p>
          {t(
            'The first check-in brings the first numbers.',
            'أول متابعة هتجيب أول أرقام.',
          )}
        </p>
        <ul>
          {(
            [
              ['weight', 'Weight', 'الوزن'],
              ['waist', 'Waist', 'الوسط'],
              ['hips', 'Hips', 'الأرداف'],
              ['chest', 'Chest', 'الصدر'],
              ['arm', 'Arm', 'الذراع'],
              ['thigh', 'Thigh', 'الفخذ'],
            ] as const
          ).map(([k, en, ar]) => (
            <li key={k} data-m={k}>
              <Mark k={k} />
              {t(en, ar)}
            </li>
          ))}
        </ul>
        {first && (
          <button
            type="button"
            className="cx-soft"
            onClick={() => {
              draft(
                `${c.id}:reading`,
                JSON.stringify({ id: null, on: TODAY, text: '', m: first.key }),
              );
              open('progress', { metric: first.key });
            }}
          >
            <Plus size={16} aria-hidden />
            {t('Add a reading now', 'ضيف قراءة دلوقتي')}
          </button>
        )}
      </section>
    );
  return (
    <section className="hv-top" aria-labelledby="ov-body">
      <h3 id="ov-body">
        {t(`${who}’s body`, `جسم ${who}`)}{' '}
        <small>
          {t(`since ${date(lo, 'long')}`, `من ${date(lo, 'long')}`)}
        </small>
      </h3>
      <div className="hills" style={{ '--n': list.length } as CSSProperties}>
        {list.map((m, i) => {
          const pts = m.points.filter((p) => p.on >= lo),
            use = pts.length ? pts : m.points.slice(-1),
            [a, b] = scaleOf(
              m.key,
              use.map((p) => p.value),
            ),
            z = use[use.length - 1]!,
            f = use[0]!;
          const X = (d: string) =>
              5 + (Math.max(0, between(lo, d)) / span) * 88,
            Y = (q: number) => (a === b ? 34 : 14 + ((b - q) / (b - a)) * 44);
          return (
            <button
              key={m.key}
              type="button"
              data-m={m.hue}
              className="hill"
              style={{ '--i': i } as CSSProperties}
              onClick={() => open('progress', { metric: m.key })}
            >
              <span className="hill-say">
                <small>
                  <Mark k={m.hue} />
                  {m.name[lang]}
                </small>
                <b>
                  <bdi dir="ltr">{n(z.value)}</bdi> <i>{m.unit[lang]}</i>
                </b>
                <em>
                  {use.length > 1 ? (
                    <bdi dir="ltr">
                      {signed(round(z.value - f.value)) || '0'}
                    </bdi>
                  ) : (
                    t('one reading', 'قراءة واحدة')
                  )}
                </em>
              </span>
              <span className="hill-pic" aria-hidden dir="ltr">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                  <defs>
                    <linearGradient
                      id={`${id}${i}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0"
                        stopColor="var(--m)"
                        stopOpacity="0.62"
                      />
                      <stop offset="1" stopColor="var(--m)" stopOpacity="0.1" />
                    </linearGradient>
                    <linearGradient id={`${id}e${i}`} x1="0" x2="1">
                      <stop offset="0" stopColor="#fff" stopOpacity="0" />
                      <stop offset="0.2" stopColor="#fff" />
                    </linearGradient>
                  </defs>
                  {runs(use, m.points).map((r, k, every) => {
                    const q = r.map((p) => ({ x: X(p.on), y: Y(p.value) })),
                      d = curve(q),
                      u = q[0]!,
                      w = q[q.length - 1]!,
                      next = every[k + 1]?.[0];
                    return (
                      <g key={k}>
                        {q.length > 1 && (
                          <>
                            <mask
                              id={`${id}m${i}-${k}`}
                              maskUnits="userSpaceOnUse"
                              x={u.x}
                              y={0}
                              width={w.x - u.x}
                              height={100}
                            >
                              <rect
                                x={u.x}
                                width={w.x - u.x}
                                height={100}
                                fill={`url(#${id}e${i})`}
                              />
                            </mask>
                            <path
                              d={`${d}L${w.x} 100L${u.x} 100Z`}
                              fill={`url(#${id}${i})`}
                              mask={`url(#${id}m${i}-${k})`}
                            />
                          </>
                        )}
                        <path d={d} className="hill-line" />
                        {next && (
                          <path
                            className="hill-gap"
                            d={`M${w.x} ${w.y}L${X(next.on)} ${Y(next.value)}`}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>
                <i style={{ left: `${X(z.on)}%`, top: `${Y(z.value)}%` }}>
                  <Mark k={m.hue} size={15} />
                </i>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
/** Every measurement has its own point, so it is known without its colour. */
export function Mark({ k, size = 11 }: { k: string; size?: number }) {
  const s = {
    weight: <circle r="4" />,
    waist: <rect x="-4" y="-2" width="8" height="4" rx="1" />,
    hips: <path d="M-4 -3.5A6 6 0 0 0 4 -3.5V3.5A6 6 0 0 1 -4 3.5Z" />,
    chest: <path d="M0 -4.8L4.8 0L0 4.8L-4.8 0Z" />,
    arm: <path d="M-1.7 -4.6H1.7V4.6H-1.7Z" />,
    thigh: <path d="M0 -4.4L4.6 3.8H-4.6Z" />,
  }[k] ?? <circle r="4" />;
  return (
    <svg
      className="mark"
      data-m={k}
      width={size}
      height={size}
      viewBox="-5.5 -5.5 11 11"
      aria-hidden
    >
      {s}
    </svg>
  );
}
/** The coach, and how long each answer took: one mark a week on a line of 24 hours. */
function Coach({
  c,
  open,
  change,
}: {
  c: Client;
  open: Open;
  change?: () => void;
}) {
  const { t, n, unit, date } = useSay(),
    { now: NOW } = c,
    by = coachOf(c),
    who = by ? firstName(by) : null;
  const all = c.terms
      .flatMap((x) => x.checkins)
      .filter((x) => x.sent && x.seen && x.mark !== 'rejected')
      .slice(-10)
      .map((x) => ({
        k: x.sent!,
        h: (Date.parse(x.seen!) - Date.parse(x.sent!)) / 3_600_000,
      })),
    usual = usualHours(
      c.terms.flatMap((x) => x.checkins),
      10,
    );
  const wait = c.terms
      .flatMap((x) => x.checkins)
      .find((x) => !x.idle && ['waiting', 'late'].includes(weekState(x, NOW))),
    wh = wait ? spentOf(wait, NOW) * 24 : null,
    self = !!by && by.id === c.me;
  return (
    <div
      role="group"
      className="coach2"
      aria-label={t('Coach', 'المدرب')}
      data-none={(!by && !c.assigned) || undefined}
    >
      <Face who={by} />
      <div className="coach2-say">
        <h3>
          {self ? (
            t('You', 'إنت')
          ) : by ? (
            <bdi>{by.name}</bdi>
          ) : c.assigned ? (
            t('Another coach', 'مدرب تاني')
          ) : (
            t('Nobody yet', 'لسه مفيش')
          )}
        </h3>
        <p>
          {!by && !c.assigned
            ? t(
                'Check-ins have no one to review them.',
                'المتابعات ملهاش حد يراجعها.',
              )
            : !usual
              ? t('No check-in reviewed yet.', 'لسه مفيش متابعة اتراجعت.')
              : t(
                  `Usually reviews in ${unit(usual.hours, 'hour')}`,
                  `${who && !self ? `${who}: ` : ''}المراجعة عادةً في ${unit(usual.hours, 'hour')}`,
                )}
        </p>
        {!c.closed && change && (
          <button type="button" className="cx-text" onClick={change}>
            {by
              ? t('Change coach', 'غيّر المدرب')
              : t('Choose a coach', 'اختار مدرب')}
          </button>
        )}
      </div>
      {all.length > 0 && (
        <button
          type="button"
          className="day24"
          dir="ltr"
          onClick={() => open('checkins')}
        >
          <span className="sr-only">
            {t(
              `Review times of the last ${all.length} check-ins. Open check-ins.`,
              `أوقات مراجعة آخر ${n(all.length)} متابعة. افتح المتابعات.`,
            )}
          </span>
          <span className="day24-line">
            {all.map((x, i) => (
              <i
                key={x.k}
                style={
                  {
                    left: `${(Math.min(24, x.h) / 24) * 100}%`,
                    '--i': i,
                  } as CSSProperties
                }
                title={date(x.k)}
              />
            ))}
            {wh !== null && (
              <i
                data-wait
                data-late={wh > 24 || undefined}
                style={{ left: `${Math.min(100, (wh / 24) * 100)}%` }}
              />
            )}
          </span>
          <span className="day24-ends">
            <small dir="auto">{t('sent', 'اتبعتت')}</small>
            <small dir="auto">
              {all.length === 1
                ? t(
                    'hours until the review, one check-in',
                    'ساعات لحد المراجعة، متابعة واحدة',
                  )
                : t(
                    `hours until the review, last ${n(all.length)} check-ins`,
                    `ساعات لحد المراجعة، آخر ${n(all.length)} متابعات`,
                  )}
            </small>
            <small dir="auto">{t('24 h', '24 س')}</small>
          </span>
        </button>
      )}
    </div>
  );
}
function PlanHead({
  I,
  name,
  p,
  onClick,
}: {
  I: typeof Salad;
  name: string;
  p: Client['workout'];
  onClick: () => void;
}) {
  const { t, date, lang } = useSay();
  return (
    <button type="button" className="plan-h" onClick={onClick}>
      <I size={18} aria-hidden />
      <span>
        <b dir="auto">{p ? p.title[lang] : name}</b>
        <small data-tone={p?.ahead ? 'orange' : undefined}>
          {p
            ? p.rev
              ? p.ahead
                ? t(
                    `Edited ${date(p.edited)}, not published`,
                    `اتعدلت ${date(p.edited)} وما اتنشرتش`,
                  )
                : t(
                    `Published ${date(p.sent ?? p.edited)}`,
                    `اتنشرت ${date(p.sent ?? p.edited)}`,
                  )
              : t('Draft', 'مسودة')
            : t('No plan yet', 'لسه مفيش خطة')}
        </small>
      </span>
      <ArrowUpRight size={16} aria-hidden className="cx-flip" />
    </button>
  );
}
/** The training week as its sets: one stroke, one set. */
function Training({ c, open }: { c: Client; open: Open }) {
  const { t, lang, n } = useSay(),
    p = c.workout,
    days = p?.days ?? [];
  return (
    <div
      role="group"
      className="train2"
      aria-label={t('Workout plan', 'خطة التمرين')}
      data-none={!p || undefined}
    >
      <PlanHead
        I={Dumbbell}
        name={t('Workout', 'التمرين')}
        p={p}
        onClick={() => open('workout')}
      />
      {c.plansFailed ? (
        <p>
          {t(
            'The plan could not be read. Open the Lab to see it.',
            'مقدرناش نقرا الخطة. افتح المعمل وشوفها.',
          )}
        </p>
      ) : !p ? (
        <p>
          {t(
            'Write the first day in Workout Lab.',
            'اكتب أول يوم في معمل التمرين.',
          )}
        </p>
      ) : !days.length ? (
        <p>{t('No exercises in it yet.', 'لسه مفيش تمارين فيها.')}</p>
      ) : (
        <ol data-many={days.length > 4 || undefined}>
          {days.slice(0, 7).map((d, i) => {
            const sum = d.sets.reduce((a, b) => a + b, 0);
            return (
              <li key={i} style={{ '--i': i } as CSSProperties}>
                <span className="sets" aria-hidden>
                  {d.sets.slice(0, 9).map((s, k) => (
                    <i key={k}>
                      {Array.from({ length: Math.min(8, s) }, (_, q) => (
                        <u key={q} />
                      ))}
                    </i>
                  ))}
                </span>
                <small>
                  <b dir="auto">
                    {d.name[lang] || t(`Day ${i + 1}`, `يوم ${n(i + 1)}`)}
                  </b>
                  {n(sum)}{' '}
                  {lang === 'ar'
                    ? sum % 100 >= 3 && sum % 100 <= 10
                      ? 'مجموعات'
                      : 'مجموعة'
                    : sum === 1
                      ? 'set'
                      : 'sets'}
                </small>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
function Food({ c, open }: { c: Client; open: Open }) {
  const { t, n } = useSay(),
    f = c.nutrition?.food,
    parts = f
      ? ([
          ['protein', f.protein * 4, f.protein, t('Protein', 'بروتين')],
          ['carbs', f.carbs * 4, f.carbs, t('Carbs', 'كارب')],
          ['fat', f.fat * 9, f.fat, t('Fat', 'دهون')],
        ] as const)
      : [],
    sum = parts.reduce((s, p) => s + p[1], 0) || 1,
    R = 44,
    len = 2 * Math.PI * R;
  const from = parts.map(
    (_, i) => parts.slice(0, i).reduce((s, p) => s + p[1], 0) / sum,
  );
  return (
    <div
      role="group"
      className="food2"
      aria-label={t('Nutrition plan', 'خطة التغذية')}
      data-none={!c.nutrition || undefined}
    >
      <PlanHead
        I={Salad}
        name={t('Nutrition', 'التغذية')}
        p={c.nutrition}
        onClick={() => open('nutrition')}
      />
      {c.plansFailed ? (
        <p>
          {t(
            'The plan could not be read. Open the Lab to see it.',
            'مقدرناش نقرا الخطة. افتح المعمل وشوفها.',
          )}
        </p>
      ) : !c.nutrition ? (
        <p>{t('Start it in Nutrition Lab.', 'ابدأها في معمل التغذية.')}</p>
      ) : !f ? (
        <p>
          {t(
            'Its totals cannot be counted yet. Open the Lab to see the foods.',
            'مش كل أرقامها محسوبة لسه. افتح المعمل وشوف الأكل.',
          )}
        </p>
      ) : (
        <div>
          <span className="food2-ring">
            <svg viewBox="-52 -52 104 104" aria-hidden>
              {parts.map(([k, v], i) => (
                <circle
                  key={k}
                  r={R}
                  className={`mc-${k}`}
                  strokeDasharray={`${Math.max(0, (v / sum) * len - 9).toFixed(2)} ${len.toFixed(2)}`}
                  transform={`rotate(${(from[i]! * 360 - 90 + 6).toFixed(2)})`}
                />
              ))}
            </svg>
            <span>
              <b>{n(f.kcal)}</b>
              <small>{t('kcal', 'سعر')}</small>
            </span>
          </span>
          <ul>
            {parts.map(([k, , g, l]) => (
              <li key={k} className={`mc-${k}`}>
                <i aria-hidden />
                <small>{l}</small>
                <b>
                  <bdi dir="ltr">{n(g)}</bdi> {t('g', 'جم')}
                </b>
              </li>
            ))}
          </ul>
          {f.days > 1 && (
            <small className="food2-avg">
              {t(
                `A day on average, over ${n(f.days)} different days`,
                `متوسط اليوم، على ${n(f.days)} أيام مختلفة`,
              )}
            </small>
          )}
        </div>
      )}
    </div>
  );
}
/** One line is enough here: the money has its own page. Nothing is added across currencies: a client pays in one. */
function Money({ c, open }: { c: Client; open: Open }) {
  const { t, money, n } = useSay(),
    all = c.terms.flatMap((x) =>
      (x.payments ?? []).map((p) => ({ ...p, cur: x.cur! })),
    ),
    curs = [...new Set(all.map((p) => p.cur))],
    of = (l: typeof all, f: (p: (typeof all)[number]) => number) =>
      curs
        .map(
          (q) =>
            [
              q,
              l.filter((p) => p.cur === q).reduce((s, p) => s + f(p), 0),
            ] as const,
        )
        .filter((x) => x[1] > 0),
    said = (l: ReturnType<typeof of>) =>
      l.map(([q, v]) => money(v, q)).join(' + '),
    /* The database adds this up over every subscription, also the ones that are not here. */
    got = (c.past.money ?? []).map((m) => [m.cur, m.minor] as const),
    paid = got.length,
    late = of(
      all.filter((p) => isLate(c, p)),
      (p) => p.minor,
    );
  return (
    <button
      type="button"
      className="money3"
      data-none={paid === 0 || undefined}
      onClick={() => open('subscription')}
    >
      <Coins size={18} aria-hidden />
      <b>
        <bdi dir="ltr">
          {paid ? said(got) : money(0, c.terms[0]?.cur ?? 'EGP')}
        </bdi>
      </b>
      <small>
        {t(
          c.past.count === 1
            ? 'received in one subscription'
            : `received in ${n(c.past.count)} subscriptions`,
          c.past.count === 1
            ? 'وصلوا في اشتراك واحد'
            : c.past.count === 2
              ? 'وصلوا في اشتراكين'
              : `وصلوا في ${n(c.past.count)} ${c.past.count <= 10 ? 'اشتراكات' : 'اشتراك'}`,
        )}
      </small>
      {late.length ? (
        <em data-tone="orange">
          <Clock size={14} aria-hidden />
          {t(`${said(late)} overdue`, `${said(late)} متأخرة`)}
        </em>
      ) : paid > 0 ? (
        <em data-tone="green">
          <Check size={14} aria-hidden />
          {t('Nothing overdue', 'مفيش متأخرات')}
        </em>
      ) : (
        <em>{t('Nothing yet', 'لسه مفيش')}</em>
      )}
      <ArrowUpRight size={16} aria-hidden className="cx-flip" />
    </button>
  );
}
function About({
  c,
  setAsk,
}: {
  c: Client;
  setAsk: (a: 'goal' | 'coach') => void;
}) {
  const { t, date } = useSay(),
    [on, setOn] = useState(false);
  const eventWord: { [k: string]: string } = {
    registration: t('Registration approved', 'التسجيل اتوافق عليه'),
    renewal: t('Renewed', 'جدّد الاشتراك'),
    'firstDelivery:workout': t(
      'First workout plan sent',
      'أول خطة تمرين اتبعتت',
    ),
    'firstDelivery:nutrition': t(
      'First nutrition plan sent',
      'أول خطة تغذية اتبعتت',
    ),
    freezeApply: t('Frozen', 'اتجمد'),
    freezeRemove: t('Freeze undone', 'التجميد اتلغى'),
    closure: t('Closed', 'اتقفل'),
    replacementOpen: t('Asked to swap a food', 'طلب يبدّل أكلة'),
    replacementApproved: t('Food swap approved', 'تبديل الأكلة اتوافق عليه'),
    replacementRejected: t('Food swap refused', 'تبديل الأكلة اترفض'),
    replacementStale: t('Food swap request closed', 'طلب التبديل اتقفل'),
  };
  return (
    <section className="about2" data-on={on || undefined}>
      <button type="button" aria-expanded={on} onClick={() => setOn(!on)}>
        <b>{t(`More about ${firstName(c)}`, `أكتر عن ${firstName(c)}`)}</b>
        <small>
          {t(
            'Contact names, client code, what happened so far',
            'أسماء التواصل، كود العميل، واللي حصل لحد دلوقتي',
          )}
        </small>
        <ChevronDown size={18} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {on && (
          <motion.div
            className="about2-in"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRING}
          >
            <div>
              <dl>
                <div>
                  <dt>{t('Username', 'اسم المستخدم')}</dt>
                  <dd>
                    {c.username ? (
                      <CopyText
                        text={c.username}
                        show={`@${c.username}`}
                        what={t('Copy username', 'انسخ اسم المستخدم')}
                      />
                    ) : (
                      t('Not given', 'مش متسجّل')
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t('Telegram', 'تيليجرام')}</dt>
                  <dd>
                    {c.telegram ? (
                      <CopyText
                        text={c.telegram}
                        show={`@${c.telegram}`}
                        what={t('Copy Telegram name', 'انسخ اسم تيليجرام')}
                      />
                    ) : (
                      t('Not given', 'مش متسجّل')
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t('Client code', 'كود العميل')}</dt>
                  <dd>
                    <CopyText
                      text={c.code}
                      what={t('Copy client code', 'انسخ كود العميل')}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{t('Goal', 'الهدف')}</dt>
                  <dd>
                    {c.goal
                      ? t(GOAL[c.goal][0], GOAL[c.goal][1])
                      : t('Not set', 'مش متحدد')}
                    {c.approved && (
                      <button
                        type="button"
                        className="cx-text"
                        onClick={() => setAsk('goal')}
                        aria-label={t('Change the goal', 'غيّر الهدف')}
                      >
                        {t('Change', 'غيّر')}
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
              {c.eventsFailed && (
                <p role="alert">
                  {t(
                    'What happened so far could not be read. Reload the page to try again.',
                    'مقدرناش نقرا اللي حصل لحد دلوقتي. حدّث الصفحة وجرّب تاني.',
                  )}
                </p>
              )}
              <ol className="lately2">
                {c.events
                  .filter((e) => eventWord[e.what])
                  .slice(0, 20)
                  .map((e) => (
                    <li key={e.id} data-k={e.what}>
                      <i aria-hidden />
                      <span>{eventWord[e.what]}</span>
                      <time dateTime={e.on}>{date(e.on, 'long')}</time>
                    </li>
                  ))}
              </ol>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
