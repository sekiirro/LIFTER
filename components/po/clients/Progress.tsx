'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here; these hold what is heavy to draw */
/** One measurement at a time, in its own colour, with room. A reading is corrected where it stands. */
import {
  ArrowLeftRight,
  CalendarRange,
  History,
  Minus,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  add,
  at,
  between,
  faceOf,
  scaleOf,
  type Asked,
  type Client,
  type Metric,
  type Reading,
} from './model';
import type { Done } from './port';
import { corrected, measured } from './proof';
import { Disc, stateOf } from './Disc';
import { firstName, useFile, useSay } from './kit';
import { Halved, Mark } from './Overview';
import { useReach } from './reach';
import { useQuery } from './Record';
import {
  curve,
  Face,
  isImeKey,
  near,
  Roll,
  round,
  runs,
  SPRING,
  useKeys,
  usePhone,
  useWide,
} from './vis';

const RANGE = ['30', '90', '365', 'all'] as const;
const GUTTER = 232;
type Range = (typeof RANGE)[number] | 'own';
/** Who wrote this reading and, once it was corrected, who changed it and from what. Opened by press or keyboard, not by hovering. */
function Story({ c, p }: { c: Client; p: Reading }) {
  const { t, n, date } = useSay();
  const who = (id: string | null) => {
    const face = faceOf(c, id);
    return (
      <>
        <Face who={face} size={18} />
        {face ? (
          <bdi>{id === c.me ? t('You', 'إنت') : face.name}</bdi>
        ) : (
          <span>{t('Someone who left', 'حد ساب الفريق')}</span>
        )}
      </>
    );
  };
  const first =
    p.from === 'checkin' ? <span>{t('Check-in', 'متابعة')}</span> : who(p.by);
  if (!p.was.length) return <small className="pg-by">{first}</small>;
  return (
    <details className="pg-story">
      <summary className="pg-by">
        {who(p.was[p.was.length - 1]!.by)}
        <i>{t('corrected', 'صحّحها')}</i>
      </summary>
      <ul>
        <li>
          <b dir="ltr">{n(p.was[0]!.value)}</b>
          <span className="pg-by">{first}</span>
          <time dateTime={p.on}>{date(p.on, 'long')}</time>
        </li>
        {p.was.map((w, i) => (
          <li key={w.at}>
            <b dir="ltr">{n(p.was[i + 1]?.value ?? p.value)}</b>
            <span className="pg-by">{who(w.by)}</span>
            <time dateTime={w.at}>{date(w.at, 'long')}</time>
          </li>
        ))}
      </ul>
    </details>
  );
}
type Draft = { id: string | null; on: string; text: string };

export function Progress({ c }: { c: Client }) {
  const say = useSay(),
    { t, n, signed, date, unit, lang } = say,
    q = useQuery(),
    { port, act, drafts, draft: keep, past, olderReadings } = useFile(),
    { today: TODAY } = c;
  /* What the weekly form asks for stands here too before its first reading, so it can be the first one added. */
  const all = useMemo<Metric[]>(
    () => [
      ...c.metrics,
      ...c.asked
        .filter((a) => !c.metrics.some((x) => x.key === a.key))
        .map((a) => ({
          key: a.key,
          type: a.type,
          hue: a.hue,
          name: a.name,
          unit: a.unit,
          points: [],
        })),
    ],
    [c.metrics, c.asked],
  );
  const [range, setRange] = useState<Range>('90'),
    [from, setFrom] = useState(add(TODAY, -90)),
    [to, setTo] = useState(TODAY),
    [before, setBefore] = useState(false);
  const [pair, setPair] = useState<[string, string] | null>(null),
    kept = drafts[`${c.id}:reading`],
    draft = useMemo(() => {
      const d = kept ? (JSON.parse(kept) as Draft & { m: string }) : null;
      return d &&
        d.m === (all.find((x) => x.key === q.get('metric')) ?? all[0])?.key
        ? (d as Draft)
        : null;
    }, [kept, all, q]),
    setDraft = (d: Draft | null) =>
      keep(`${c.id}:reading`, d ? JSON.stringify({ ...d, m: m?.key }) : ''),
    [hover, setHover] = useState<string | null>(null),
    [fresh, setFresh] = useState<string | null>(null),
    [many, setMany] = useState(10);
  const m: Metric | undefined =
      all.find((x) => x.key === q.get('metric')) ?? all[0],
    may = c.asked.find((a) => a.type === m?.type),
    sure = !!may && c.approved && !c.closed;
  const [stack, SW] = useWide<HTMLDivElement>(1376),
    track = usePhone() ? SW : SW - GUTTER,
    still = useReducedMotion();
  /* The page brings the newest readings. A longer look back asks for the rest of what it shows, and for the period before it. */
  const back =
      range === 'all'
        ? null
        : range === 'own'
          ? before
            ? add(from, -between(from, to))
            : from
          : add(TODAY, -Number(range) * (before ? 2 : 1)),
    short = !!c.past.readings && (back === null || back < c.past.readings);
  useEffect(() => {
    if (short) void olderReadings(back);
  }, [short, back, olderReadings]);
  /* One ruler for all of them: opening another measurement must not move the days. */
  const every = useMemo(
      () => c.metrics.flatMap((x) => x.points.map((p) => p.on)).sort(),
      [c.metrics],
    ),
    first = every[0] ?? TODAY;
  /* The picture begins where the readings do: an empty stretch before them says nothing. */
  const wide =
      range === 'own'
        ? from
        : range === 'all'
          ? first
          : add(TODAY, -Number(range)),
    begun = every.find((d) => d >= wide),
    lo = range !== 'own' && begun && !before ? add(begun, -2) : wide,
    hi = range === 'own' ? to : TODAY;
  const pts = useMemo(
    () => (m ? m.points.filter((p) => p.on >= lo && p.on <= hi) : []),
    [m, lo, hi],
  );
  const pick = (k: string) => {
    q.set({ metric: k }, 'replace');
    setPair(null);
    setDraft(null);
    setHover(null);
    setMany(10);
  };
  const step = (d: number) => {
    const i = all.findIndex((x) => x.key === m?.key),
      y = all[(i + d + all.length) % all.length];
    if (y) pick(y.key);
  };
  const compare = () => {
    setPair(
      pair
        ? null
        : pts.length > 1
          ? [pts[0]!.id, pts[pts.length - 1]!.id]
          : null,
    );
    if (!pair) show2();
  };
  /* On a phone the tools stand below the six rows: what they change comes into view. */
  const show2 = () =>
    requestAnimationFrame(() => {
      const e = document.querySelector('.pg-chart');
      if (e && e.getBoundingClientRect().top < 120)
        e.scrollIntoView({
          block: 'center',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        });
    });
  /* A reading is corrected where it stands, so the point and its form are brought into view together. */
  const show3 = () =>
    requestAnimationFrame(() =>
      document.querySelector('.pg-chart')?.scrollIntoView({
        block: matchMedia('(max-width: 767px)').matches ? 'start' : 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      }),
    );
  const fresher = () =>
    m &&
    setDraft({
      id: null,
      on: TODAY,
      text: m.points.length ? String(m.points[m.points.length - 1]!.value) : '',
    });
  useKeys({
    KeyC: draft ? undefined : compare,
    KeyA: sure && !draft ? fresher : undefined,
    KeyB: draft ? undefined : () => setBefore((v) => !v),
    Comma: draft ? undefined : () => step(-1),
    Period: draft ? undefined : () => step(1),
    KeyE: draft
      ? undefined
      : () => {
          const p = pts[pts.length - 1];
          if (p) setDraft({ id: p.id, on: p.on, text: String(p.value) });
        },
  });
  useEffect(() => {
    if (!fresh) return;
    const x = setTimeout(() => setFresh(null), 1400);
    return () => clearTimeout(x);
  }, [fresh]);
  if (!m || (!c.metrics.length && !draft))
    return (
      <div className="pg-none" data-m="weight">
        <svg viewBox="0 0 1200 260" preserveAspectRatio="none" aria-hidden>
          <path d="M0 190C240 180 330 90 560 120S900 210 1200 110" />
        </svg>
        <h2>{t('No measurements yet', 'لسه مفيش قياسات')}</h2>
        <p>
          {t(
            'Weight and the rest come with the weekly check-in. The first one draws the first point.',
            'الوزن وباقي القياسات بتيجي مع المتابعة الأسبوعية. أول متابعة هترسم أول نقطة.',
          )}
        </p>
        {sure && (
          <button type="button" className="cx-go" onClick={fresher}>
            <Plus size={17} aria-hidden />
            {t('Add the first reading', 'ضيف أول قراءة')}
          </button>
        )}
      </div>
    );
  const a = pair ? (pts.find((p) => p.id === pair[0]) ?? pts[0]) : pts[0],
    z = pair
      ? (pts.find((p) => p.id === pair[1]) ?? pts[pts.length - 1])
      : pts[pts.length - 1];
  const at0 = hover && !pair ? (pts.find((p) => p.on === hover) ?? null) : null,
    show = at0 ?? z,
    diff = a && show ? round(show.value - a.value) : 0;
  const label = {
    '30': t('30 days', '30 يوم'),
    '90': t('90 days', '90 يوم'),
    '365': t('Year', 'سنة'),
    all: t('All', 'الكل'),
  };
  const save = async (d: Draft, v: number): Promise<Done> => {
    const old = d.id ? m.points.find((p) => p.id === d.id) : null;
    const done = await act(
      () =>
        d.id
          ? old
            ? port.correct(d.id, v, old.stamp)
            : Promise.resolve({ ok: false as const, why: 'changed' as const })
          : port.addReading(m.type, v, d.on),
      d.id ? corrected(d.id, v) : measured(m.type, v, d.on),
    );
    if (done.ok) {
      setHover(null);
      setDraft(null);
      setFresh(d.id ?? d.on);
    }
    return done;
  };
  const rows = [...pts].reverse(),
    big = Math.max(
      ...pts.map((p, i) => (i ? Math.abs(p.value - pts[i - 1]!.value) : 0)),
      0.1,
    );
  return (
    <div className="pg" data-m={m.hue}>
      <section
        className="pg-main"
        aria-label={t('Measurements over time', 'القياسات مع الوقت')}
      >
        <header>
          <div className="pg-tools">
            <div
              role="group"
              aria-label={t('Range', 'المدة')}
              className="pg-seg"
            >
              {[...RANGE, 'own' as const].map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => {
                    setRange(r);
                    setPair(null);
                    setDraft(null);
                  }}
                >
                  {range === r && (
                    <motion.i
                      layoutId="pg-seg"
                      transition={SPRING}
                      aria-hidden
                    />
                  )}
                  <span>
                    {r === 'own' ? (
                      <>
                        <CalendarRange size={16} aria-hidden />
                        <span className="sr-only">
                          {t('Choose dates', 'اختار تواريخ')}
                        </span>
                      </>
                    ) : (
                      label[r]
                    )}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pg-tool"
              aria-pressed={!!pair}
              disabled={pts.length < 2}
              onClick={compare}
            >
              <ArrowLeftRight size={16} aria-hidden />
              <span>{t('Compare two dates', 'قارن تاريخين')}</span>
            </button>
            <button
              type="button"
              className="pg-tool"
              aria-pressed={before}
              disabled={range === 'all'}
              onClick={() => {
                setBefore(!before);
                show2();
              }}
            >
              <History size={16} aria-hidden />
              <span>{t('Period before', 'المدة اللي قبلها')}</span>
            </button>
            {sure && (
              <button
                type="button"
                className="pg-tool"
                data-go
                onClick={() => {
                  fresher();
                  show2();
                }}
              >
                <Plus size={17} aria-hidden />
                <span>{t('Add reading', 'ضيف قراءة')}</span>
              </button>
            )}
          </div>
          <AnimatePresence initial={false}>
            {range === 'own' && (
              <motion.div
                className="pg-dates"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              >
                <label>
                  {t('From', 'من')}
                  <input
                    type="date"
                    value={from}
                    max={to}
                    onChange={(e) => e.target.value && setFrom(e.target.value)}
                  />
                </label>
                <label>
                  {t('To', 'لـ')}
                  <input
                    type="date"
                    value={to}
                    min={from}
                    max={TODAY}
                    onChange={(e) => e.target.value && setTo(e.target.value)}
                  />
                </label>
              </motion.div>
            )}
          </AnimatePresence>
        </header>
        {short && (
          <p className="pg-past" role="status">
            {past.readings === 'busy' ? (
              t('Reading older measurements', 'بنقرا القياسات الأقدم')
            ) : past.readings === '' ? (
              <button
                type="button"
                className="cx-text"
                onClick={() => void olderReadings(back)}
              >
                {t('Read still older ones', 'اقرا اللي أقدم من كده')}
              </button>
            ) : (
              <>
                {t(
                  'The older measurements could not be read. What you see starts later.',
                  'مقدرناش نقرا القياسات الأقدم. اللي قدامك بيبدأ بعد كده.',
                )}
                <button
                  type="button"
                  className="cx-text"
                  onClick={() => void olderReadings(back)}
                >
                  {t('Try again', 'جرّب تاني')}
                </button>
              </>
            )}
          </p>
        )}
        <div className="pg-stack" ref={stack}>
          <Weeks c={c} lo={lo} hi={hi} W={track} />
          {all.map((x) =>
            x.key === m.key ? (
              <motion.div
                key={`${x.key}-open`}
                className="pg-open"
                data-m={x.hue}
                initial={still ? false : { height: 72 }}
                animate={{ height: 'auto' }}
                transition={SPRING}
              >
                <div className="pg-say">
                  <small>
                    <Mark k={x.hue} size={13} />
                    {x.name[lang]}
                  </small>
                  <h2 id="pg-h">
                    {show ? (
                      <>
                        <Roll text={n(show.value)} /> <i>{m.unit[lang]}</i>
                      </>
                    ) : m.points.length ? (
                      t('No reading in these dates', 'مفيش قراءة في المدة دي')
                    ) : (
                      t('No reading yet', 'لسه مفيش قراءات')
                    )}
                  </h2>
                  <p>
                    {!show ? (
                      m.points.length ? (
                        t(
                          `Last measured ${date(m.points[m.points.length - 1]!.on, 'long')}. Try a longer range.`,
                          `آخر قياس ${date(m.points[m.points.length - 1]!.on, 'long')}. جرّب مدة أطول.`,
                        )
                      ) : (
                        t('Never measured yet.', 'لسه ما اتقاسش.')
                      )
                    ) : pts.length < 2 ? (
                      t(
                        `The only reading here, ${date(show.on, 'long')}`,
                        `القراءة الوحيدة هنا، ${date(show.on, 'long')}`,
                      )
                    ) : show === a ? (
                      date(show.on, 'long')
                    ) : (
                      <>
                        <b>
                          <bdi dir="ltr">{diff ? signed(diff) : '0'}</bdi>{' '}
                          {m.unit[lang]}
                        </b>{' '}
                        {pair
                          ? t(
                              `between ${date(a!.on, 'long')} and ${date(show.on, 'long')}`,
                              `بين ${date(a!.on, 'long')} و ${date(show.on, 'long')}`,
                            )
                          : at0
                            ? t(
                                `by ${date(show.on, 'long')}`,
                                `لحد ${date(show.on, 'long')}`,
                              )
                            : t(
                                `since ${date(a!.on, 'long')}`,
                                `من ${date(a!.on, 'long')}`,
                              )}
                      </>
                    )}
                    {before &&
                      range !== 'all' &&
                      !m.points.some(
                        (p) => p.on < lo && p.on >= add(lo, -between(lo, hi)),
                      ) && (
                        <>
                          <br />
                          {t(
                            'Nothing was measured in the period before.',
                            'مفيش قياسات في المدة اللي قبلها.',
                          )}
                        </>
                      )}
                  </p>
                </div>
                <Chart
                  {...{
                    c,
                    m,
                    may,
                    pts,
                    lo,
                    hi,
                    since: wide,
                    pair,
                    setPair,
                    draft,
                    setDraft,
                    hover,
                    setHover,
                    before,
                    save,
                    fresh,
                  }}
                />
              </motion.div>
            ) : (
              <Track
                key={x.key}
                {...{
                  m: x,
                  lo,
                  hi,
                  W: track,
                  hover: pair || draft ? null : hover,
                  setHover,
                }}
                pick={() => pick(x.key)}
              />
            ),
          )}
        </div>
      </section>
      {pts.length > 0 && (
        <section className="pg-rows" aria-labelledby="pg-rows">
          <h3 id="pg-rows">
            {t('Readings', 'القراءات')}{' '}
            <small>
              {t(
                `${n(pts.length)}, with the change from the one before`,
                `${n(pts.length)}، ومعاها الفرق عن اللي قبلها`,
              )}
            </small>
          </h3>
          <ol>
            {rows.slice(0, many).map((p, i) => {
              const o = rows[i + 1],
                d = o ? round(p.value - o.value) : null;
              return (
                <li
                  key={p.id}
                  data-on={at0?.id === p.id || undefined}
                  onPointerEnter={(e) =>
                    e.pointerType === 'mouse' && setHover(p.on)
                  }
                  onPointerLeave={() => setHover(null)}
                >
                  <span>
                    <b>
                      <bdi dir="ltr">{n(p.value)}</bdi> <i>{m.unit[lang]}</i>
                    </b>
                    <small>{date(p.on, 'long')}</small>
                  </span>
                  <span className="pg-delta" dir="ltr" aria-hidden>
                    <i
                      style={{ '--v': d ? d / big : 0 } as CSSProperties}
                      data-up={(d ?? 0) > 0 || undefined}
                    />
                  </span>
                  <span className="pg-d">
                    <bdi dir="ltr">
                      {d === null ? t('first', 'الأولى') : d ? signed(d) : '0'}
                    </bdi>
                    {port.authors ? (
                      <Story c={c} p={p} />
                    ) : (
                      <small
                        title={
                          p.was
                            .map(
                              (w) =>
                                `${n(w.value)} · ${date(w.at, 'long')}${w.by && faceOf(c, w.by) ? ` · ${faceOf(c, w.by)!.name}` : ''}`,
                            )
                            .join('\n') || undefined
                        }
                      >
                        {p.was.length ? (
                          t(
                            `was ${n(p.was[p.was.length - 1]!.value)}`,
                            `كانت ${n(p.was[p.was.length - 1]!.value)}`,
                          )
                        ) : p.from === 'checkin' ? (
                          t('Check-in', 'متابعة')
                        ) : faceOf(c, p.by) ? (
                          <bdi>{firstName(faceOf(c, p.by)!)}</bdi>
                        ) : (
                          t('Typed in', 'إدخال يدوي')
                        )}
                      </small>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={t(
                      `Correct ${date(p.on, 'long')}`,
                      `صحّح قراءة ${date(p.on, 'long')}`,
                    )}
                    onClick={() => {
                      setDraft({ id: p.id, on: p.on, text: String(p.value) });
                      show3();
                    }}
                  >
                    <Pencil size={15} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
          {rows.length > 10 && (
            <button
              type="button"
              className="cx-text"
              aria-expanded={many > 10}
              onClick={() =>
                setMany(
                  many >= rows.length ? 10 : many === 10 ? 70 : many + 100,
                )
              }
            >
              {many >= rows.length
                ? t('Show less', 'اعرض أقل')
                : rows.length <= 70
                  ? t(
                      `Show all ${n(rows.length)}`,
                      `اعرض الـ ${n(rows.length)} كلهم`,
                    )
                  : t(
                      `Show more, ${n(rows.length - many)} left`,
                      `اعرض كمان، فاضل ${n(rows.length - many)}`,
                    )}
            </button>
          )}
        </section>
      )}
      <span className="sr-only" role="status">
        {fresh ? t('Saved', 'اتحفظت') : ''}
      </span>
      <span hidden>{unit(1, 'day')}</span>
    </div>
  );
}
/** A measurement that is not open: the same days, the same colour, in a low line. A reading lights up when its day is under the pointer. */
function Track({
  m,
  lo,
  hi,
  W,
  hover,
  setHover,
  pick,
}: {
  m: Metric;
  lo: string;
  hi: string;
  W: number;
  hover: string | null;
  setHover: (d: string | null) => void;
  pick: () => void;
}) {
  const { t, n, signed, lang } = useSay(),
    id = useId().replace(/\W/g, ''),
    L = W < 640 ? 18 : 34,
    H = 72,
    days = Math.max(1, between(lo, hi));
  const p = m.points.filter((x) => x.on >= lo && x.on <= hi),
    last = m.points[m.points.length - 1],
    [a, b] = scaleOf(
      m.key,
      p.length ? p.map((x) => x.value) : [last?.value ?? 0],
    );
  const X = (d: string) => L + (between(lo, d) / days) * (W - 2 * L),
    Y = (v: number) => (a === b ? 34 : 22 + ((b - v) / (b - a)) * 28),
    lines = runs(p, m.points),
    seen = hover ? (p.find((x) => x.on === hover) ?? null) : null,
    tight = p.length > 40;
  /* Only the hair and the lit reading follow the pointer. What they move over is drawn once. */
  const still = useMemo(
    () => [
      lines.map((r, i) => {
        const q = r.map((x) => ({ x: X(x.on), y: Y(x.value) })),
          d = curve(q),
          f = q[0]!,
          z = q[q.length - 1]!,
          o = lines[i + 1]?.[0];
        return (
          <g key={i}>
            {q.length > 1 && (
              <path d={`${d}L${z.x} ${H}L${f.x} ${H}Z`} fill={`url(#${id})`} />
            )}
            <path d={d} className="tk-path" />
            {o && (
              <path
                d={`M${z.x} ${z.y}L${X(o.on)} ${Y(o.value)}`}
                className="tk-gap"
              />
            )}
          </g>
        );
      }),
      p.map((x) => (
        <i key={x.id} style={{ left: X(x.on), top: Y(x.value) }}>
          <Mark k={m.hue} size={tight ? 6 : 11} />
        </i>
      )),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- everything else is worked out from these
    [m, lo, hi, W],
  );
  return (
    <button
      type="button"
      className="tk"
      data-m={m.hue}
      data-none={!m.points.length || undefined}
      onClick={pick}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || !p.length) return;
        const r = e.currentTarget
            .querySelector('.tk-line')!
            .getBoundingClientRect(),
          x = e.clientX - r.left;
        if (x < 0 || x > W) return;
        const o = p.reduce((k, y) =>
          Math.abs(X(y.on) - x) < Math.abs(X(k.on) - x) ? y : k,
        );
        setHover(Math.abs(X(o.on) - x) < 40 ? o.on : null);
      }}
      onPointerLeave={() => setHover(null)}
    >
      <span className="tk-say">
        <small>
          <Mark k={m.hue} size={13} />
          {m.name[lang]}
        </small>
        <b>
          {last ? (
            <>
              <bdi dir="ltr">{n(last.value)}</bdi> <i>{m.unit[lang]}</i>
            </>
          ) : (
            '—'
          )}
        </b>
        <em>
          {p.length > 1 ? (
            <bdi dir="ltr">
              {signed(round(p[p.length - 1]!.value - p[0]!.value)) || '0'}
            </bdi>
          ) : null}
          <u>
            {t(
              `${n(p.length)} ${p.length === 1 ? 'reading' : 'readings'}`,
              p.length === 1
                ? 'قراءة'
                : p.length === 2
                  ? 'قراءتين'
                  : `${n(p.length)} ${p.length % 100 >= 3 && p.length % 100 <= 10 ? 'قراءات' : 'قراءة'}`,
            )}
          </u>
        </em>
      </span>
      <span className="tk-line" dir="ltr" aria-hidden>
        <svg width={W} height={H}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--m)" stopOpacity="0.3" />
              <stop offset="1" stopColor="var(--m)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {still[0]}
          {hover && hover >= lo && hover <= hi && (
            <line
              x1={X(hover)}
              x2={X(hover)}
              y1={0}
              y2={H}
              className="tk-hair"
              data-on={seen ? '' : undefined}
            />
          )}
        </svg>
        {still[1]}
        {seen && (
          <i data-on style={{ left: X(seen.on), top: Y(seen.value) }}>
            <Mark k={m.hue} size={17} />
          </i>
        )}
        {seen && (
          <b
            data-side={X(seen.on) > W - 60 ? 'end' : undefined}
            style={{ left: X(seen.on), top: Y(seen.value) }}
          >
            {n(seen.value)}
          </b>
        )}
        {!p.length && (
          <span>
            {m.points.length
              ? t('Not measured in these dates', 'ما اتقاسش في المدة دي')
              : t('Never measured', 'عمره ما اتقاس')}
          </span>
        )}
      </span>
    </button>
  );
}
/** The weeks these readings came with, on the same ruler. */
const Weeks = memo(function Weeks({
  c,
  lo,
  hi,
  W,
}: {
  c: Client;
  lo: string;
  hi: string;
  W: number;
}) {
  const { t } = useSay(),
    L = W < 640 ? 18 : 34,
    days = Math.max(1, between(lo, hi)),
    size = Math.min(22, ((W - 2 * L) / days) * 7 * 0.72);
  const cells = useMemo(
    () =>
      c.terms
        .filter((x) => x.start)
        .flatMap((x) => x.cells)
        .filter(
          (k) =>
            (k.type === 'ice' || k.state !== 'ahead') &&
            k.to >= lo &&
            k.to <= hi,
        ),
    [c.terms, lo, hi],
  );
  if (size < 7 || !cells.length) return null;
  return (
    <div className="wk" aria-hidden>
      <span>
        {t('Check-ins', 'المتابعات')}
        <Halved
          late={cells.some((k) => k.type === 'week' && k.state === 'late')}
        />
      </span>
      <span dir="ltr">
        <svg width={W} height={34}>
          {cells.map((k) => (
            <Disc
              key={k.from + k.type}
              s={stateOf(k)}
              part={k.type === 'week' ? k.part : 1}
              size={size}
              x={Math.min(W - L, L + (between(lo, k.to) / days) * (W - 2 * L))}
              y={17}
            />
          ))}
        </svg>
      </span>
    </div>
  );
});

function Chart({
  c,
  m,
  may,
  pts,
  lo,
  hi,
  since,
  pair,
  setPair,
  draft,
  setDraft,
  hover,
  setHover,
  before,
  save,
  fresh,
}: {
  c: Client;
  m: Metric;
  may: Asked | undefined;
  pts: Reading[];
  lo: string;
  hi: string;
  /** Where the chosen period really begins. */ since: string;
  pair: [string, string] | null;
  setPair: (p: [string, string]) => void;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  hover: string | null;
  setHover: (d: string | null) => void;
  before: boolean;
  save: (d: Draft, v: number) => Promise<Done>;
  fresh: string | null;
}) {
  const { t, n, date, signed, unit, lang } = useSay(),
    [box, W] = useWide<HTMLDivElement>(1300),
    id = useId().replace(/\W/g, '');
  const small = W < 640,
    H = small ? 300 : 400,
    L = small ? 18 : 34,
    R = W - (small ? 18 : 34),
    T = small ? 60 : 64,
    B = H - 58,
    days = Math.max(1, between(lo, hi));
  const X = (d: string) => L + (between(lo, d) / days) * (R - L);
  const back = useMemo(() => {
    if (!before) return [];
    const span = between(since, hi),
      l = add(since, -span);
    return m.points
      .filter((p) => p.on >= l && p.on < since)
      .map((p) => ({ ...p, on: add(p.on, span) }))
      .filter((p) => p.on >= lo);
  }, [before, m, lo, hi, since]);
  const typed = draft ? Number(draft.text.replace(',', '.')) : NaN,
    live = Number.isFinite(typed) && typed > 0 ? typed : null;
  const vals = [...pts, ...back].map((p) => p.value),
    [mn, mx] = scaleOf(m.key, vals.length ? vals : [live ?? 50]),
    pad = (mx - mn) * 0.12,
    v0 = mn - pad,
    v1 = mx + pad;
  const Y = (v: number) => T + ((v1 - v) / (v1 - v0)) * (B - T);
  const shown = useMemo(() => {
    if (!draft || live === null) return pts;
    return draft.id
      ? pts.map((p) => (p.id === draft.id ? { ...p, value: live } : p))
      : draft.on >= lo && draft.on <= hi
        ? [
            ...pts,
            {
              id: 'new',
              on: draft.on,
              value: live,
              from: 'manual' as const,
              by: null,
              stamp: '',
              was: [],
            },
          ].sort((a, b) => a.on.localeCompare(b.on))
        : pts;
  }, [draft, live, pts, lo, hi]);
  const seen = hover ? (shown.find((p) => p.on === hover) ?? null) : null,
    editing = draft
      ? (shown.find((p) => p.id === (draft.id ?? 'new')) ?? null)
      : null;
  const A = pair ? shown.find((p) => p.id === pair[0]) : null,
    Z = pair ? shown.find((p) => p.id === pair[1]) : null;
  const lines = runs(shown, m.points),
    P = (r: Reading[]) => r.map((p) => ({ x: X(p.on), y: Y(p.value) }));
  const cut = seen && !pair && !draft ? X(seen.on) : R + 40;
  const dayAt = (cx: number) => {
    const r = box.current!.getBoundingClientRect();
    return add(
      lo,
      Math.max(
        0,
        Math.min(days, Math.round(((cx - r.left - L) / (R - L)) * days)),
      ),
    );
  };
  const drag = useRef<null | 0 | 1 | 'value'>(null);
  const move = (e: React.PointerEvent) => {
    if (draft && drag.current === null) return;
    if (drag.current === 'value') {
      const r = box.current!.getBoundingClientRect(),
        y = e.clientY - r.top;
      setDraft({
        ...draft!,
        text: String(
          Math.max(
            may?.min ?? 0,
            Math.min(
              may?.max ?? 999,
              Math.round((v1 - ((y - T) / (B - T)) * (v1 - v0)) * 10) / 10,
            ),
          ),
        ),
      });
      return;
    }
    if (drag.current !== null && pair) {
      const p = near(shown, dayAt(e.clientX));
      if (p) {
        const w: [string, string] = [...pair];
        w[drag.current] = p.id;
        const [f, s] = w.map((i) => shown.find((k) => k.id === i)!);
        if (f!.on < s!.on) setPair(w);
      }
      return;
    }
    if (e.pointerType === 'mouse' || e.buttons)
      setHover(near(shown, dayAt(e.clientX))?.on ?? null);
  };
  const nudge = (which: 0 | 1, d: number) => {
    if (!pair) return;
    const i = shown.findIndex((p) => p.id === pair[which]),
      o = shown.findIndex((p) => p.id === pair[1 - which]),
      k = i + d;
    if (k < 0 || k >= shown.length || (which ? k <= o : k >= o)) return;
    const w: [string, string] = [...pair];
    w[which] = shown[k]!.id;
    setPair(w);
  };
  const ices = [
    ...c.past.ice.map(([on, held]) => ({ id: on, on, held })),
    ...c.terms.flatMap((k) => k.freezes),
  ].filter((f) => f.held > 0 && f.on < hi && add(f.on, f.held) > lo);
  const months = useMemo(() => {
    const out: string[] = [];
    let d = `${lo.slice(0, 7)}-01`;
    while (d <= hi) {
      if (d >= lo) out.push(d);
      const [y, k] = d.split('-').map(Number);
      d = `${k === 12 ? y! + 1 : y}-${String(k === 12 ? 1 : k! + 1).padStart(2, '0')}-01`;
    }
    const every = Math.ceil(out.length / (small ? 4 : 9));
    return out.filter((_, i) => i % every === 0);
  }, [lo, hi, small]);
  const month = (d: string) =>
    new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      month: 'short',
      ...(d.slice(5, 7) === '01' ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    }).format(new Date(at(d)));
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => (v1 - v0) / s <= 4) ?? 50,
    rungs = Array.from(
      { length: 6 },
      (_, i) => Math.ceil(v0 / step) * step + i * step,
    ).filter((v) => v < v1 && Y(v) > T - 6);
  const named =
    pair || draft || seen
      ? []
      : [shown[0], shown[shown.length - 1]].filter(
          (p, i, l): p is Reading => !!p && l.indexOf(p) === i,
        );
  /* The figure of the last reading stands where the scale is written: a rung that would touch it keeps its line and loses its number. */
  const tail = named[named.length - 1],
    crowded = (v: number) =>
      !!tail &&
      X(tail.on) > W - 110 &&
      Math.abs(Y(v) - 10 - (Y(tail.value) - 22)) < 24;
  const rail = useRef<HTMLButtonElement>(null);
  const take = useRef(setDraft);
  useEffect(() => {
    take.current = setDraft;
  });
  const paired = !!pair,
    open = useCallback(
      (p: Reading) => {
        if (!paired)
          take.current({ id: p.id, on: p.on, text: String(p.value) });
      },
      [paired],
    ),
    grab = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      drag.current = 'value';
      e.currentTarget.setPointerCapture(e.pointerId);
    }, []),
    hold = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
      drag.current = Number(e.currentTarget.dataset.i) as 0 | 1;
      e.currentTarget.setPointerCapture(e.pointerId);
    }, []);
  return (
    <div
      className="pg-chart"
      ref={box}
      dir="ltr"
      style={{ blockSize: H }}
      data-edit={!!draft || undefined}
      onPointerMove={move}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && drag.current === null) setHover(null);
      }}
    >
      <svg width={W} height={H} aria-hidden>
        <defs>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--m)" stopOpacity="0.46" />
            <stop offset="0.6" stopColor="var(--m)" stopOpacity="0.14" />
            <stop offset="1" stopColor="var(--m)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}e`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.07" stopColor="#fff" />
            <stop offset="0.96" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.25" />
          </linearGradient>
          {lines.map(
            (r, i) =>
              r.length > 1 && (
                <mask
                  key={i}
                  id={`${id}m${i}`}
                  maskUnits="userSpaceOnUse"
                  x={X(r[0]!.on)}
                  y={0}
                  width={X(r[r.length - 1]!.on) - X(r[0]!.on)}
                  height={H}
                >
                  <rect
                    x={X(r[0]!.on)}
                    width={X(r[r.length - 1]!.on) - X(r[0]!.on)}
                    height={H}
                    fill={`url(#${id}e)`}
                  />
                </mask>
              ),
          )}
          <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2ba7cf" stopOpacity="0.24" />
            <stop offset="1" stopColor="#2ba7cf" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${id}c`}>
            <rect className="hz-lit" width={cut} height={H} />
          </clipPath>
          {A && Z && (
            <clipPath id={`${id}p`}>
              <rect
                x={X(A.on)}
                width={Math.max(0, X(Z.on) - X(A.on))}
                height={H}
              />
            </clipPath>
          )}
        </defs>
        {rungs.map((v) => (
          <g key={v}>
            <line x1={0} x2={W} y1={Y(v)} y2={Y(v)} className="pg-rung" />
            {!crowded(v) && (
              <text x={W - 12} y={Y(v) - 6} className="pg-scale">
                {n(v)}
              </text>
            )}
          </g>
        ))}
        {ices.map((f) => {
          const a = Math.max(0, X(f.on)),
            b = Math.min(W, X(add(f.on, f.held)));
          return (
            <g key={f.id + f.on}>
              <rect
                x={a}
                width={b - a}
                y={T - 26}
                height={H - T + 26}
                rx={14}
                fill={`url(#${id}i)`}
              />
              <text x={(a + b) / 2} y={T - 6} className="pg-word">
                {b - a > 34 || !small ? t('Frozen', 'متجمد') : ''}
              </text>
            </g>
          );
        })}
        {back.length > 0 && (
          <g className="pg-back">
            {runs(back, m.points).map((r, i) => (
              <path key={i} d={curve(P(r))} />
            ))}
            {back.map((p) => (
              <circle key={p.id} cx={X(p.on)} cy={Y(p.value)} r="2.6" />
            ))}
          </g>
        )}
        <g className="hz-draw pg-draw">
          {lines.map((r, i) => {
            const q = P(r),
              d = curve(q),
              f = q[0]!,
              z = q[q.length - 1]!,
              area = `${d}L${z.x} ${H}L${f.x} ${H}Z`,
              dim = pair ? 0.28 : 0.35;
            return (
              <g key={i}>
                {q.length > 1 && (
                  <g mask={`url(#${id}m${i})`}>
                    <path d={area} fill={`url(#${id}f)`} opacity={dim} />
                    <path
                      d={area}
                      fill={`url(#${id}f)`}
                      clipPath={`url(#${id}${pair && A && Z ? 'p' : 'c'})`}
                    />
                  </g>
                )}
                <path d={d} className="pg-line" opacity={0.35} />
                <path
                  d={d}
                  className="pg-line"
                  clipPath={`url(#${id}${pair && A && Z ? 'p' : 'c'})`}
                />
                {lines[i + 1] && (
                  <path
                    className="pg-gap"
                    d={`M${z.x} ${z.y}L${X(lines[i + 1]![0]!.on)} ${Y(lines[i + 1]![0]!.value)}`}
                  />
                )}
              </g>
            );
          })}
        </g>
        {seen && !pair && !draft && (
          <line
            className="pg-hair"
            x1={X(seen.on)}
            x2={X(seen.on)}
            y1={T - 18}
            y2={H - 34}
          />
        )}
        {editing && (
          <line
            className="pg-hair"
            x1={X(editing.on)}
            x2={X(editing.on)}
            y1={T - 26}
            y2={H - 34}
          />
        )}
        {A && Z && (
          <g className="pg-gapd">
            <line x1={X(A.on)} x2={X(Z.on)} y1={Y(A.value)} y2={Y(A.value)} />
            {lines
              .map((r) => r.filter((p) => p.on >= A.on && p.on <= Z.on))
              .filter((r) => r.length > 1)
              .map((r) => (
                <path
                  key={r[0]!.id}
                  d={`${curve(P(r))}L${X(r[r.length - 1]!.on)} ${Y(A.value)}L${X(r[0]!.on)} ${Y(A.value)}Z`}
                />
              ))}
            <line
              x1={X(Z.on)}
              x2={X(Z.on)}
              y1={Y(A.value)}
              y2={Y(Z.value)}
              data-d
            />
          </g>
        )}
        {months.map((d) => (
          <text
            key={d}
            x={Math.min(R - 10, X(d))}
            y={H - 14}
            className="pg-month"
          >
            {month(d)}
          </text>
        ))}
      </svg>
      {A && Z && (
        <div
          className="pg-span"
          style={{ left: X(A.on), width: X(Z.on) - X(A.on) }}
        >
          <span dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <b>
              <bdi dir="ltr">{signed(round(Z.value - A.value)) || '0'}</bdi>{' '}
              {m.unit[lang]}
            </b>
            <small>{unit(between(A.on, Z.on), 'day')}</small>
          </span>
        </div>
      )}
      {pair &&
        [A, Z].map(
          (p, i) =>
            p && (
              <button
                key={i}
                type="button"
                className="pg-grab"
                style={{ left: X(p.on) }}
                role="slider"
                aria-label={
                  i
                    ? t('Later date', 'التاريخ التاني')
                    : t('Earlier date', 'التاريخ الأول')
                }
                aria-valuemin={0}
                aria-valuemax={shown.length - 1}
                aria-valuenow={shown.indexOf(p)}
                aria-valuetext={`${date(p.on, 'long')}: ${n(p.value)} ${m.unit[lang]}`}
                data-i={i}
                onPointerDown={hold}
                onKeyDown={(e) => {
                  if (
                    e.defaultPrevented ||
                    isImeKey(e.nativeEvent) ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.altKey
                  )
                    return;
                  const d =
                    e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                  if (d) {
                    e.preventDefault();
                    nudge(i as 0 | 1, d);
                  }
                }}
              >
                <i />
                <span dir="auto">{date(p.on)}</span>
              </button>
            ),
        )}
      {shown.map((p) => {
        const on = p === seen || p === editing || p === A || p === Z;
        return (
          <Point
            key={p.id}
            p={p}
            m={m}
            x={X(p.on)}
            y={Math.max(8, Math.min(H - 8, Y(p.value)))}
            on={on}
            edit={p === editing}
            fresh={!!fresh && (fresh === p.id || fresh === p.on)}
            dim={!!(pair && A && Z && (p.on < A.on || p.on > Z.on))}
            many={shown.length > 40}
            open={open}
            grab={grab}
          />
        );
      })}
      {!pair && !draft && shown.length > 0 && (
        <button
          ref={rail}
          type="button"
          className="pg-rail"
          role="slider"
          aria-label={t(
            `${m.name.en} over time. Arrow keys read each point, Enter corrects it.`,
            `${m.name.ar} مع الوقت. الأسهم بتقرا كل نقطة، و Enter بيصححها.`,
          )}
          aria-valuemin={0}
          aria-valuemax={shown.length - 1}
          aria-valuenow={seen ? shown.indexOf(seen) : shown.length - 1}
          aria-valuetext={(() => {
            const p = seen ?? shown[shown.length - 1]!;
            return `${date(p.on, 'long')}: ${n(p.value)} ${m.unit[lang]}`;
          })()}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (
              e.defaultPrevented ||
              isImeKey(e.nativeEvent) ||
              e.metaKey ||
              e.ctrlKey ||
              e.altKey
            )
              return;
            const d =
                e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0,
              i = seen ? shown.indexOf(seen) : shown.length - 1;
            if (d) {
              e.preventDefault();
              setHover(
                shown[
                  Math.max(0, Math.min(shown.length - 1, seen ? i + d : i))
                ]!.on,
              );
            }
            if (e.key === 'Enter' && !e.repeat && !e.shiftKey) {
              e.preventDefault();
              const p = shown[i]!;
              setDraft({ id: p.id, on: p.on, text: String(p.value) });
            }
          }}
        />
      )}
      {named.map((p, i) => (
        <span
          key={p.id}
          className="pg-named"
          data-z={i || named.length === 1 ? '' : undefined}
          data-below={p.value < (v0 + v1) / 2 && !i ? '' : undefined}
          style={{ left: X(p.on), top: Y(p.value) }}
        >
          <b>{n(p.value)}</b>
        </span>
      ))}
      {seen && !pair && !draft && (
        <span
          className="pg-tip"
          data-side={
            X(seen.on) > W - 110
              ? 'end'
              : X(seen.on) < 110
                ? 'start'
                : undefined
          }
          style={{ left: X(seen.on) }}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
        >
          {date(seen.on, 'long')}
        </span>
      )}
      <AnimatePresence>
        {draft && (
          <Edit
            key={draft.id ?? 'new'}
            {...{ m, may, today: c.today, draft, setDraft, save }}
            who={firstName(c)}
            old={draft.id ? (pts.find((p) => p.id === draft.id) ?? null) : null}
            x={editing ? X(editing.on) : W / 2}
            W={W}
            low={editing ? Y(editing.value) > H * 0.5 : false}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
/** One reading in the open chart. A hundred of them stand still while the pointer passes over them. */
const Point = memo(function Point({
  p,
  m,
  x,
  y,
  on,
  edit,
  fresh,
  dim,
  many,
  open,
  grab,
}: {
  p: Reading;
  m: Metric;
  x: number;
  y: number;
  on: boolean;
  edit: boolean;
  fresh: boolean;
  dim: boolean;
  many: boolean;
  open: (p: Reading) => void;
  grab: (e: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  const { t, n, date, lang } = useSay();
  return (
    <button
      type="button"
      className="pg-pt"
      tabIndex={-1}
      data-on={on || undefined}
      data-edit={edit || undefined}
      data-fresh={fresh || undefined}
      data-dim={dim || undefined}
      data-many={many || undefined}
      style={{ left: x, top: y }}
      aria-label={`${date(p.on, 'long')}: ${n(p.value)} ${m.unit[lang]}. ${t('Correct', 'صحّح')}`}
      onPointerDown={edit ? grab : undefined}
      onClick={edit ? undefined : () => open(p)}
    >
      <Mark k={m.hue} size={on ? 17 : 12} />
    </button>
  );
});
/** Beside the point it belongs to. Drag the point, press the steps or type: they are one number. */
function Edit({
  m,
  may,
  today: TODAY,
  draft,
  setDraft,
  save,
  old,
  x,
  W,
  low,
  who,
}: {
  m: Metric;
  may: Asked | undefined;
  today: string;
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  save: (d: Draft, v: number) => Promise<Done>;
  old: Reading | null;
  x: number;
  W: number;
  low: boolean;
  who: string;
}) {
  const { t, n, date, lang, signed, why } = useSay(),
    id = useId(),
    [busy, setBusy] = useState(false),
    [bad, setBad] = useState<Extract<Done, { ok: false }> | null>(null),
    ref = useRef<HTMLInputElement>(null);
  const v = Number(draft.text.replace(',', '.')),
    lo = may?.min ?? 0,
    hi = may?.max ?? 999,
    wrong =
      !draft.text.trim() || !Number.isFinite(v) || v < lo || v > hi || v === 0,
    last = old?.value ?? near(m.points, draft.on)?.value ?? null,
    odd = !wrong && last !== null && Math.abs(v - last) > last * 0.15,
    same = !!old && v === old.value;
  const taken = !old && m.points.some((p) => p.on === draft.on);
  const from = useRef<Element | null>(null),
    form = useRef<HTMLFormElement>(null);
  useReach(form, bad ?? true);
  useEffect(() => {
    from.current = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
    return () => {
      const el = from.current as HTMLElement | null;
      if (el?.isConnected) el.focus({ preventScroll: true });
    };
  }, []);
  const go = async () => {
    if (busy || (!bad?.again && (wrong || same || taken))) return;
    setBusy(true);
    const done = await (bad?.again?.() ?? save(draft, round(v)));
    /* What was looked up and found has to close this window too; a plain save has done that already. */
    if (done.ok) return setDraft(null);
    setBusy(false);
    setBad(done);
  };
  const by = (d: number) =>
    setDraft({
      ...draft,
      text: String(
        Math.max(lo, Math.min(hi, round((wrong ? (last ?? lo) : v) + d))),
      ),
    });
  const wide = 268,
    small = W < 640,
    side = x > W - wide - 60 ? 'end' : 'start';
  return (
    <motion.form
      ref={form}
      className="pg-edit"
      data-low={low || undefined}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      style={
        small
          ? {}
          : side === 'start'
            ? { left: x + 26 }
            : { left: x - wide - 26 }
      }
      initial={{
        opacity: 0,
        scale: 0.94,
        x: small ? 0 : side === 'start' ? -10 : 10,
      }}
      animate={{ opacity: 1, scale: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
      transition={{ type: 'spring', bounce: 0.1, duration: 0.32 }}
      aria-label={
        old
          ? t('Correct the reading', 'صحّح القراءة')
          : t('Add a reading', 'ضيف قراءة')
      }
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.repeat ||
          isImeKey(e.nativeEvent) ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.shiftKey
        )
          return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setDraft(null);
        }
      }}
    >
      <header>
        <b>
          {old ? t('Correct', 'تصحيح') : t('New reading', 'قراءة جديدة')} ·{' '}
          {m.name[lang]}
        </b>
        <button
          type="button"
          aria-label={t('Close', 'اقفل')}
          onClick={() => setDraft(null)}
        >
          <X size={16} aria-hidden />
        </button>
      </header>
      {old ? (
        <small>
          {date(old.on, 'long')} ·{' '}
          {old.from === 'checkin'
            ? t('from the check-in', 'من المتابعة')
            : t('typed in', 'إدخال يدوي')}
        </small>
      ) : (
        <label className="pg-on">
          {t('Day', 'اليوم')}
          <input
            type="date"
            min={add(TODAY, -366)}
            max={TODAY}
            value={draft.on}
            onChange={(e) =>
              e.target.value &&
              e.target.value <= TODAY &&
              setDraft({ ...draft, on: e.target.value })
            }
          />
        </label>
      )}
      <div className="pg-num" dir="ltr">
        <button
          type="button"
          aria-label={t('0.1 less', 'أقل بـ 0.1')}
          onClick={() => by(-0.1)}
        >
          <Minus size={18} aria-hidden />
        </button>
        <label htmlFor={id}>
          <span className="sr-only">
            {m.name[lang]} ({m.unit[lang]})
          </span>
          <input
            ref={ref}
            id={id}
            inputMode="decimal"
            value={draft.text}
            aria-invalid={wrong}
            aria-describedby={`${id}e`}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onKeyDown={(e) => {
              if (
                e.defaultPrevented ||
                isImeKey(e.nativeEvent) ||
                e.metaKey ||
                e.ctrlKey ||
                e.altKey
              )
                return;
              const d =
                e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0;
              if (d) {
                e.preventDefault();
                by(e.shiftKey ? d * 10 : d);
              }
            }}
          />
          <i>{m.unit[lang]}</i>
        </label>
        <button
          type="button"
          aria-label={t('0.1 more', 'أكتر بـ 0.1')}
          onClick={() => by(0.1)}
        >
          <Plus size={18} aria-hidden />
        </button>
      </div>
      <p
        id={`${id}e`}
        role={wrong || bad || taken ? 'alert' : undefined}
        data-tone={wrong || bad || taken ? 'red' : odd ? 'orange' : undefined}
      >
        {bad
          ? why(
              bad.why,
              bad.again
                ? ''
                : t('Your number is still here.', 'الرقم لسه موجود.'),
            )
          : wrong
            ? t(
                `Type a number between ${n(lo)} and ${n(hi)}.`,
                `اكتب رقم من ${n(lo)} لـ ${n(hi)}.`,
              )
            : taken
              ? t(
                  'This day already has a reading. Correct that one.',
                  'اليوم ده ليه قراءة. صحّحها هي.',
                )
              : odd
                ? t(
                    `Far from ${n(last!)}. Check it first.`,
                    `بعيد عن ${n(last!)}. راجعه الأول.`,
                  )
                : same
                  ? t(
                      'Drag the point up or down, or type.',
                      'اسحب النقطة لفوق أو لتحت، أو اكتب.',
                    )
                  : old
                    ? t(
                        `${n(old.value)} → ${n(v)} (${signed(round(v - old.value))}). ${who} sees the new one.`,
                        `\u2066${n(old.value)} → ${n(v)}\u2069. ${who} هيظهر عنده الجديد.`,
                      )
                    : t(`${who} sees it as well.`, `هتظهر عند ${who} كمان.`)}
      </p>
      <button
        type="submit"
        className="pg-save"
        disabled={busy || (!bad?.again && (wrong || same || taken))}
      >
        {bad?.again
          ? busy
            ? t('Checking', 'بنتأكد')
            : t('Check what was recorded', 'اتأكد اتسجّل إيه')
          : busy
            ? t('Saving', 'بنحفظ')
            : old
              ? t('Save correction', 'احفظ التصحيح')
              : t('Add it', 'ضيفها')}
      </button>
    </motion.form>
  );
}
