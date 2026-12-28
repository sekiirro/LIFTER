'use client';

/*
 * The four calculators, each one readable without opening it. Opened, it reads the plan on screen; "your numbers" turns
 * the same calculator into a blank one. Both go through the engine the sheet uses, so they can never disagree with it.
 */
import { ChevronDown, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  analyse,
  clockOf,
  netOf,
  stimulusOf,
  type MuscleWeek,
} from '../../lib/workout-lab/engine';
import {
  warmups,
  working,
  type Day,
  type Item,
  type Program,
} from '../../lib/workout-lab/types';
import { dayName, openDay } from './actions';
import { Curve, Model } from './Muscles';
import { Stepper, TimeParts } from './Session';
import {
  exercise,
  libraryNow,
  useLab,
  useLabStore,
  useShown,
  type CalcId,
  type OwnNumbers,
} from './store';
import { look } from './suggest';
import { Menu } from './ui';
import {
  days as daysText,
  half,
  hours,
  minutes,
  MUSCLE,
  MUSCLES,
  one,
  restText,
  sets,
  times,
} from './words';
import { Suggestions } from './Write';

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const read = () => setWidth(node.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return [box, width] as const;
}
const useNumbers = <K extends keyof OwnNumbers>(
  key: K,
): [OwnNumbers[K], (v: OwnNumbers[K]) => void] => {
  const lab = useLabStore();
  const now = useLab((s) => s.numbers[key]);
  return [now, (v) => lab.set({ numbers: { ...lab.get().numbers, [key]: v } })];
};
const Ask = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div className="ec-ask">
    <span>{label}</span>
    {children}
  </div>
);
function Pick<T extends string | number>({
  value,
  options,
  onValue,
  label,
}: {
  value: T;
  options: [T, string][];
  onValue: (v: T) => void;
  label: string;
}) {
  return (
    <div className="ec-choice">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={v === value}
            onClick={() => onValue(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ================= how long ================= */
function TimePlan() {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const { client } = lab.get();
  const dayId = useLab((s) => s.dayId);
  useLab((s) => s.settings);
  const list = shown.days.filter(
    (d) => d.kind === 'session' && lab.clock(d).total[1] > 0,
  );
  const day = list.find((d) => d.id === dayId) ?? list[0];
  if (!day)
    return (
      <p className="ec-calc-none">
        {t('لسه مفيش تمارين تتحسب.', 'No exercises to count yet.')}
      </p>
    );
  const top = Math.max(
    client.minutes ?? 0,
    ...list.map((d) => minutes(lab.clock(d).total[2])),
  );
  return (
    <>
      <TimeParts clock={lab.clock(day)} />
      {list.length > 1 && (
        <>
          <h4>
            {t('كل الأيام', 'Every day')}
            {client.minutes ? (
              <small>
                {t(
                  `الخط: ${client.minutes} دقيقة`,
                  `the line: ${client.minutes} minutes`,
                )}
              </small>
            ) : null}
          </h4>
          <ul
            className="ec-bars"
            style={
              {
                '--line': client.minutes
                  ? `${(100 * client.minutes) / top}%`
                  : undefined,
              } as React.CSSProperties
            }
            data-line={client.minutes ? '' : undefined}
          >
            {list.map((d) => {
              const [low, mid, high] = lab.clock(d).total.map(minutes) as [
                number,
                number,
                number,
              ];
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    aria-current={d.id === day.id || undefined}
                    onClick={() => openDay(lab, d.id)}
                  >
                    <span dir="auto">{dayName(lab, d)}</span>
                    <i aria-hidden>
                      <b style={{ inlineSize: `${(100 * mid) / top}%` }} />
                      <em
                        style={{
                          insetInlineStart: `${(100 * low) / top}%`,
                          inlineSize: `${(100 * (high - low)) / top}%`,
                        }}
                      />
                    </i>
                    <b dir="ltr">{mid}</b>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
function TimeOwn() {
  const lab = useLabStore();
  const t = lab.t;
  const [n, put] = useNumbers('time');
  const settings = useLab((s) => s.settings);
  const clock = useMemo(() => {
    const item = (i: number): Item => ({
      id: `own${i}`,
      ex: 'own',
      reps: n.reps,
      seconds: null,
      rir: null,
      rest: n.rest,
      note: '',
      alts: [],
      ...(n.pace
        ? { tempo: [n.pace, 0, 0, 0] as [number, number, number, number] }
        : {}),
      sets: [
        ...Array.from({ length: i ? 0 : n.warm }, (_, k) => ({
          id: `w${k}`,
          kind: 'warmup' as const,
          load: { mode: 'bodyweight' as const },
        })),
        ...Array.from({ length: n.sets }, (_, k) => ({
          id: `s${k}`,
          kind: 'working' as const,
          load: { mode: 'bodyweight' as const },
        })),
      ],
    });
    return clockOf(
      {
        id: 'own',
        kind: 'session',
        title: '',
        note: '',
        items: Array.from({ length: n.exercises }, (_, i) => item(i)),
      },
      libraryNow(),
      settings,
    );
  }, [n, settings]);
  return (
    <>
      <div className="ec-asks">
        <Ask label={t('تمارين', 'Exercises')}>
          <Stepper
            value={n.exercises}
            min={1}
            max={20}
            onValue={(exercises) => put({ ...n, exercises })}
            label={t('تمارين', 'Exercises')}
          />
        </Ask>
        <Ask label={t('مجموعات لكل تمرين', 'Sets for each')}>
          <Stepper
            value={n.sets}
            min={1}
            max={12}
            onValue={(v) => put({ ...n, sets: v })}
            label={t('مجموعات لكل تمرين', 'Sets for each')}
          />
        </Ask>
        <Ask label={t('أقل عدّات', 'Fewest reps')}>
          <Stepper
            value={n.reps.min}
            min={1}
            max={50}
            onValue={(min) =>
              put({ ...n, reps: { min, max: Math.max(min, n.reps.max) } })
            }
            label={t('أقل عدّات', 'Fewest reps')}
          />
        </Ask>
        <Ask label={t('أكتر عدّات', 'Most reps')}>
          <Stepper
            value={n.reps.max}
            min={1}
            max={50}
            onValue={(max) =>
              put({ ...n, reps: { min: Math.min(max, n.reps.min), max } })
            }
            label={t('أكتر عدّات', 'Most reps')}
          />
        </Ask>
        <Ask label={t('راحة', 'Rest')}>
          <Stepper
            value={n.rest}
            step={15}
            max={600}
            say={restText}
            onValue={(rest) => put({ ...n, rest })}
            label={t('راحة', 'Rest')}
          />
        </Ask>
        <Ask label={t('مجموعات إحماء في اليوم', 'Warm-up sets that day')}>
          <Stepper
            value={n.warm}
            max={6}
            onValue={(warm) => put({ ...n, warm })}
            label={t('مجموعات إحماء في اليوم', 'Warm-up sets that day')}
          />
        </Ask>
      </div>
      <Pick
        label={t('العدّة الواحدة', 'One rep takes')}
        value={n.pace}
        options={[
          [0, t('عادي', 'usual')],
          [4, t('4 ث', '4 s')],
          [6, t('6 ث', '6 s')],
        ]}
        onValue={(pace) => put({ ...n, pace })}
      />
      <TimeParts clock={clock} />
    </>
  );
}

/* ================= weekly net stimulus ================= */
/** What comes in and what fades, on one line. What is left is the net. */
function Balance({
  gross,
  loss,
  net,
}: {
  gross: number;
  loss: number;
  net: number;
}) {
  const t = useLabStore().t;
  const top = Math.max(gross, loss, 0.01);
  return (
    <div className="ec-balance">
      <p>
        <b dir="ltr">{one(net)}</b>{' '}
        <span>
          {t(
            'صافي التحفيز في الأسبوع، تقدير',
            'net stimulus a week, an estimate',
          )}
        </span>
      </p>
      <div aria-hidden>
        <i style={{ inlineSize: `${(100 * Math.max(0, net)) / top}%` }} />
        <i
          style={{ inlineSize: `${(100 * (gross - Math.max(0, net))) / top}%` }}
        />
      </div>
      <dl>
        <div>
          <dt>{t('كل تحفيز الأسبوع', 'Stimulus in the week')}</dt>
          <dd dir="ltr">{one(gross)}</dd>
        </div>
        <div>
          <dt>
            {t(
              'التراجع المتوقع في الأيام الفاضية',
              'Estimated fading on open days',
            )}
          </dt>
          <dd dir="ltr">{loss ? one(-loss) : '0.0'}</dd>
        </div>
      </dl>
    </div>
  );
}
function NetPlan() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const shown = useShown();
  const settings = useLab((s) => s.settings),
    asked = useLab((s) => s.muscle),
    dayId = useLab((s) => s.dayId);
  const a = lab.analysis(shown);
  const all = MUSCLES.map((m) => a.muscles.get(m))
    .filter((m): m is MuscleWeek => Boolean(m && m.value > 0))
    .sort((x, y) => y.net - x.net);
  const [box, width] = useWidth();
  const m = all.find((x) => x.muscle === asked) ?? all[0];
  if (!m)
    return (
      <p className="ec-calc-none" ref={box}>
        {t('لسه مفيش مجموعات تتحسب.', 'No sets to count yet.')}
      </p>
    );
  const top = Math.max(0.1, ...all.map((x) => x.gross)),
    scale = a.cycle ? 7 / a.cycle : 1;
  return (
    <div ref={box}>
      <h4 className="ec-calc-who">
        <Menu
          label={t('اختار العضلة', 'Choose the muscle')}
          align="start"
          trigger={
            <button type="button">
              {MUSCLE[m.muscle]![locale]}
              <ChevronDown size={14} aria-hidden />
            </button>
          }
          entries={all.map((x) => ({
            label: MUSCLE[x.muscle]![locale],
            note: one(x.net),
            on: x === m,
            run: () => lab.set({ muscle: x.muscle }),
          }))}
        />
      </h4>
      <Balance gross={m.gross} loss={m.loss} net={m.net} />
      {width > 0 && a.cycle <= 14 && (
        <div className="ec-calc-curve">
          <Curve
            week={m}
            settings={settings}
            cycle={a.cycle}
            range={[0, a.cycle]}
            width={width}
            height={64}
            today={shown.days.findIndex((d) => d.id === dayId)}
          />
        </div>
      )}
      <h4>{t('كل تمرينة لوحدها', 'Session by session')}</h4>
      <ul className="ec-calc-list">
        {m.days.map((d) => {
          const day = shown.days[d];
          return (
            day && (
              <li key={d}>
                <button type="button" onClick={() => openDay(lab, day.id)}>
                  <i dir="ltr">{d + 1}</i>
                  <span dir="auto">{dayName(lab, day)}</span>
                  <small>{sets(m.cells[d]!.value, locale)}</small>
                  <b dir="ltr">
                    {one(stimulusOf(m.cells[d]!.value, settings.dataset))}
                  </b>
                </button>
              </li>
            )
          );
        })}
      </ul>
      {scale !== 1 && (
        <p className="ec-calc-say">
          {t(
            `الخطة ${daysText(a.cycle, 'ar')}، فالأسبوع بياخد نصيبه منها.`,
            `The plan is ${daysText(a.cycle, 'en')} long, so a week gets its share of it.`,
          )}
        </p>
      )}
      <h4>{t('كل العضلات', 'Every muscle')}</h4>
      <ul className="ec-bars">
        {all.map((x) => (
          <li key={x.muscle}>
            <button
              type="button"
              aria-current={x === m || undefined}
              onClick={() => lab.set({ muscle: x.muscle })}
            >
              <span>{MUSCLE[x.muscle]![locale]}</span>
              <i aria-hidden>
                <b
                  style={{ inlineSize: `${(100 * Math.max(0, x.net)) / top}%` }}
                />
              </i>
              <b dir="ltr">{one(x.net)}</b>
            </button>
          </li>
        ))}
      </ul>
      <h4>{t('الحساب بيعتبر إن', 'It takes as given')}</h4>
      <Model />
      <p className="ec-calc-say">
        {t(
          'نموذج بيقارن خطط ببعض. مش قياس لعضلة عميلك، ومفيش رقم صح لكل الناس.',
          'A model for comparing plans. Not a measurement of your client, and no number is right for everyone.',
        )}
      </p>
    </div>
  );
}
function NetOwn() {
  const lab = useLabStore();
  const t = lab.t;
  const [n, put] = useNumbers('net');
  const settings = useLab((s) => s.settings);
  const r = netOf(n.sets, n.times, settings);
  return (
    <>
      <div className="ec-asks">
        <Ask label={t('مجموعات في التمرينة', 'Sets in a session')}>
          <Stepper
            value={n.sets}
            min={1}
            max={20}
            onValue={(v) => put({ ...n, sets: v })}
            label={t('مجموعات في التمرينة', 'Sets in a session')}
          />
        </Ask>
        <Ask label={t('مرات في الأسبوع', 'Times a week')}>
          <Stepper
            value={n.times}
            min={1}
            max={7}
            onValue={(v) => put({ ...n, times: v })}
            label={t('مرات في الأسبوع', 'Times a week')}
          />
        </Ask>
      </div>
      <Balance gross={r.gross} loss={r.loss} net={r.net} />
      <dl className="ec-calc-dl">
        <div>
          <dt>{t('تحفيز التمرينة الواحدة', 'Stimulus of one session')}</dt>
          <dd dir="ltr">{one(r.each)}</dd>
        </div>
        <div>
          <dt>{t('أيام من غير أثر في الأسبوع', 'Open days a week')}</dt>
          <dd dir="ltr">{one(r.open)}</dd>
        </div>
      </dl>
      <h4>{t('الحساب بيعتبر إن', 'It takes as given')}</h4>
      <Model only={['hours', 'dataset', 'maintenance']} />
      <p className="ec-calc-say">
        {t(
          'المرات متوزعة بالتساوي على الأسبوع. في خطتك الحقيقية بيتحسب مكان كل يوم.',
          'The sessions are spread evenly over the week. In your real plan the place of each day counts.',
        )}
      </p>
    </>
  );
}

/* ================= how often, and how long between ================= */
/** The days of one muscle as beads on a string, with the hours written on the string between them. */
function Beads({
  week,
  cycle,
  max,
}: {
  week: Pick<MuscleWeek, 'days' | 'gaps'> & { sizes?: number[] };
  cycle: number;
  max: number;
}) {
  const at = (d: number) => ((d + 0.5) / cycle) * 100;
  /* From the last session round to the first one of the next week: written where the string has more room. */
  const round = week.gaps.at(-1),
    first = week.days[0] ?? 0,
    last = week.days.at(-1) ?? 0,
    after = 100 - at(last);
  const over =
    round && Math.max(after, at(first)) > 13
      ? after >= at(first)
        ? (100 + at(last)) / 2
        : at(first) / 2
      : null;
  return (
    <span className="ec-beads" aria-hidden>
      {week.gaps.length > 1 &&
        week.gaps.map((g) =>
          g.to > g.from ? (
            <small
              key={g.from}
              style={{ insetInlineStart: `${(at(g.from) + at(g.to)) / 2}%` }}
            >
              {(g.to - g.from) / cycle > 0.12 || cycle <= 8 ? g.hours : ''}
            </small>
          ) : null,
        )}
      {round && over !== null && (
        <small data-round="" style={{ insetInlineStart: `${over}%` }}>
          {round.hours}
        </small>
      )}
      {week.days.map((d, i) => {
        const size = 7 + 6 * Math.min(1, (week.sizes?.[i] ?? max) / max);
        return (
          <i
            key={d}
            style={{
              insetInlineStart: `${at(d)}%`,
              inlineSize: size,
              blockSize: size,
            }}
          />
        );
      })}
    </span>
  );
}
function OftenPlan() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const shown = useShown();
  const settings = useLab((s) => s.settings),
    dayId = useLab((s) => s.dayId);
  const a = lab.analysis(shown);
  const [more, setMore] = useState(false);
  const all = MUSCLES.map((m) => a.muscles.get(m)).filter(
    (m): m is MuscleWeek => Boolean(m && m.value > 0),
  );
  if (!all.length)
    return (
      <p className="ec-calc-none">
        {t('لسه مفيش مجموعات تتحسب.', 'No sets to count yet.')}
      </p>
    );
  const max = Math.max(1, ...all.map((m) => m.biggest)),
    main = all.filter((m) => m.direct > 0),
    rest = all.filter((m) => !m.direct);
  const names = (m: MuscleWeek, d: number) =>
    [
      ...new Set(
        m.cells[d]!.parts.map((p) => lab.itemOf(p.itemId, shown)?.ex).filter(
          (x): x is string => Boolean(x),
        ),
      ),
    ].map((x) => exercise(x)[locale]);
  /* Scheduled time only. Whether a muscle is ready is something nobody can read from a plan. */
  const close = all.flatMap((m) =>
    m.gaps
      .filter((g) => m.days.length > 1 && g.hours < settings.hours)
      .map((g) => ({ m, g })),
  );
  const today = shown.days.findIndex((d) => d.id === dayId);
  const again =
    today < 0
      ? []
      : all
          .map((m) => ({ m, list: m.cells[today] ? names(m, today) : [] }))
          .filter((x) => x.list.length > 1)
          .sort((x, y) => y.list.length - x.list.length);
  const row = (m: MuscleWeek) => (
    <li key={m.muscle}>
      <button type="button" onClick={() => lab.set({ muscle: m.muscle })}>
        <span>{MUSCLE[m.muscle]![locale]}</span>
        <Beads
          week={{
            days: m.days,
            gaps: m.gaps,
            sizes: m.days.map((d) => m.cells[d]!.value),
          }}
          cycle={a.cycle}
          max={max}
        />
        <b dir="ltr">{half(m.timesAWeek)}×</b>
        <span className="sr-only">
          {t('الفواصل', 'gaps')}:{' '}
          {[...new Set(m.gaps.map((g) => g.hours))]
            .map((h) => hours(h, locale))
            .join(t('، ', ', '))}
        </span>
      </button>
    </li>
  );
  return (
    <>
      <p className="ec-calc-big">
        <b>{half((a.trainingDays * 7) / a.cycle)}</b>{' '}
        <span>
          {t('أيام تمرين في الأسبوع', 'training days a week')}
          {a.longestRun > 1 &&
            t(
              `، أطول سلسلة ${daysText(a.longestRun, 'ar')} ورا بعض`,
              `, ${daysText(a.longestRun, 'en')} in a row at most`,
            )}
        </span>
      </p>
      <h4>
        {t(
          'كل عضلة، والساعات بين المرة والتانية',
          'Each muscle, and the hours between sessions',
        )}
      </h4>
      <ul
        className="ec-beads-list"
        style={{ '--days': a.cycle } as React.CSSProperties}
      >
        {main.map(row)}
        {more && rest.map(row)}
      </ul>
      {rest.length > 0 && (
        <button
          type="button"
          className="ec-text ec-calc-more"
          onClick={() => setMore(!more)}
        >
          {more
            ? t('الأساسي بس', 'Main ones only')
            : t(
                `و${rest.length} بتساعد بس`,
                `and ${rest.length} that only help`,
              )}
        </button>
      )}
      <h4>
        {t(
          `بتتكرر قبل ${settings.hours} ساعة`,
          `Again within ${settings.hours} hours`,
        )}
      </h4>
      {close.length ? (
        <ul className="ec-calc-list">
          {close.map(({ m, g }) => (
            <li key={`${m.muscle}${g.from}`}>
              <button
                type="button"
                onClick={() => {
                  const d = shown.days[g.to];
                  if (d) openDay(lab, d.id);
                }}
              >
                <i dir="ltr">{g.to + 1}</i>
                <span dir="auto">
                  {MUSCLE[m.muscle]![locale]}:{' '}
                  {names(m, g.to).join(t('، ', ', '))}
                </span>
                <small>{hours(g.hours, locale)}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ec-calc-say">
          {t(
            'مفيش عضلة بترجع قبل المدة دي.',
            'No muscle comes back sooner than that.',
          )}
        </p>
      )}
      {again.length > 0 && (
        <>
          <h4>
            {t(
              'نفس العضلة من كذا تمرين في اليوم ده',
              'One muscle, several exercises on this day',
            )}
          </h4>
          <ul className="ec-calc-list">
            {again.map(({ m, list }) => (
              <li key={m.muscle}>
                <button
                  type="button"
                  onClick={() => lab.set({ muscle: m.muscle })}
                >
                  <i dir="ltr">{list.length}</i>
                  <span dir="auto">
                    {MUSCLE[m.muscle]![locale]}: {list.join(t('، ', ', '))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="ec-calc-say">
        {t(
          'ده الوقت المكتوب في الخطة، من بداية تمرينة لبداية اللي بعدها. جاهزية العميل نفسه مش باينة من الخطة.',
          'This is the time written in the plan, from the start of one session to the start of the next. It does not say whether the client is ready.',
        )}
      </p>
    </>
  );
}
function OftenOwn() {
  const lab = useLabStore();
  const t = lab.t;
  const [n, put] = useNumbers('often');
  const on = n.on.filter((d) => d < n.cycle).sort((x, y) => x - y);
  const gaps = on.map((from, i) => {
    const to = on[(i + 1) % on.length]!;
    return {
      from,
      to,
      hours: ((to - from + n.cycle) % n.cycle || n.cycle) * 24,
    };
  });
  const list = gaps.map((g) => g.hours),
    often = (on.length * 7) / n.cycle;
  return (
    <>
      <Ask label={t('الدورة كام يوم', 'Days in the cycle')}>
        <Stepper
          value={n.cycle}
          min={2}
          max={14}
          onValue={(cycle) => put({ ...n, cycle })}
          label={t('الدورة كام يوم', 'Days in the cycle')}
        />
      </Ask>
      <p className="ec-calc-say">
        {t(
          'دوس على الأيام اللي العضلة بتشتغل فيها.',
          'Press the days the muscle works on.',
        )}
      </p>
      <div
        className="ec-days-pick"
        style={{ '--days': n.cycle } as React.CSSProperties}
      >
        {Array.from({ length: n.cycle }, (_, d) => (
          <button
            key={d}
            type="button"
            aria-pressed={on.includes(d)}
            aria-label={t(`يوم ${d + 1}`, `Day ${d + 1}`)}
            onClick={() =>
              put({
                ...n,
                on: on.includes(d) ? on.filter((x) => x !== d) : [...on, d],
              })
            }
          >
            {d + 1}
          </button>
        ))}
      </div>
      {on.length > 0 && (
        <Beads week={{ days: on, gaps }} cycle={n.cycle} max={1} />
      )}
      {on.length > 0 ? (
        <dl className="ec-calc-dl">
          <div>
            <dt>{t('في الأسبوع', 'A week')}</dt>
            <dd>{times(Math.round(often * 10) / 10, lab.get().locale)}</dd>
          </div>
          <div>
            <dt>{t('أقصر فاصل', 'Shortest gap')}</dt>
            <dd>{hours(Math.min(...list), lab.get().locale)}</dd>
          </div>
          <div>
            <dt>{t('أطول فاصل', 'Longest gap')}</dt>
            <dd>{hours(Math.max(...list), lab.get().locale)}</dd>
          </div>
        </dl>
      ) : (
        <p className="ec-calc-none">{t('لسه مفيش أيام.', 'No days yet.')}</p>
      )}
    </>
  );
}

/* ================= how much ================= */
function VolumeBars({
  week,
  cycle,
  program,
}: {
  week: ReadonlyMap<string, MuscleWeek>;
  cycle: number;
  program: Program;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const [open, setOpen] = useState<string | null>(null);
  const all = MUSCLES.map((m) => week.get(m))
    .filter((m): m is MuscleWeek => Boolean(m && m.direct + m.indirect > 0))
    .sort((x, y) => y.value - x.value);
  const max = Math.max(1, ...all.map((m) => m.value)),
    scale = cycle ? 7 / cycle : 1;
  const names = useMemo(
    () =>
      new Map(
        program.days.flatMap((d) => d.items.map((i) => [i.id, i.ex] as const)),
      ),
    [program],
  );
  return (
    <ul className="ec-bars ec-bars-two">
      {all.map((m) => {
        const from = new Map<string, { sets: number; weight: number }>();
        for (const c of m.cells)
          for (const p of c.parts) {
            const ex = names.get(p.itemId);
            if (!ex) continue;
            const have = from.get(ex);
            from.set(ex, {
              sets: (have?.sets ?? 0) + p.sets,
              weight: p.weight,
            });
          }
        return (
          <li key={m.muscle} data-open={open === m.muscle ? '' : undefined}>
            <button
              type="button"
              aria-expanded={open === m.muscle}
              onClick={() => setOpen(open === m.muscle ? null : m.muscle)}
            >
              <span>{MUSCLE[m.muscle]![locale]}</span>
              <i aria-hidden>
                <b style={{ inlineSize: `${(100 * m.direct) / max}%` }} />
                <b
                  style={{
                    inlineSize: `${(100 * (m.value - m.direct)) / max}%`,
                  }}
                />
              </i>
              <b dir="ltr">{half(m.value)}</b>
              <span className="sr-only">
                {t(
                  `${half(m.direct)} أساسي، ${half(m.indirect)} مساعد`,
                  `${half(m.direct)} main, ${half(m.indirect)} helping`,
                )}
              </span>
            </button>
            {open === m.muscle && (
              <div>
                <dl className="ec-calc-dl">
                  <div>
                    <dt>{t('أساسي', 'Main muscle')}</dt>
                    <dd>{sets(Math.round(m.direct * 10) / 10, locale)}</dd>
                  </div>
                  {m.indirect > 0 && (
                    <div>
                      <dt>{t('مساعد', 'Helping')}</dt>
                      <dd>{sets(Math.round(m.indirect * 10) / 10, locale)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('أكتر تمرينة فيها', 'Most in one session')}</dt>
                    <dd>{sets(m.biggest, locale)}</dd>
                  </div>
                  {m.byRir.near + m.byRir.mid + m.byRir.far > 0 && (
                    <div>
                      <dt>
                        {t('قريب من الفشل', 'Close to failure')}{' '}
                        <bdi dir="ltr">RIR 0-1</bdi>
                      </dt>
                      <dd>
                        {t(
                          `${m.byRir.near} من ${m.byRir.near + m.byRir.mid + m.byRir.far}`,
                          `${m.byRir.near} of ${m.byRir.near + m.byRir.mid + m.byRir.far}`,
                        )}
                      </dd>
                    </div>
                  )}
                </dl>
                <ul className="ec-calc-list">
                  {[...from]
                    .sort(
                      (x, y) =>
                        y[1].sets * y[1].weight - x[1].sets * x[1].weight,
                    )
                    .map(([ex, p]) => (
                      <li key={ex}>
                        <p>
                          <span dir="auto">{exercise(ex)[locale]}</span>
                          <small>
                            {p.weight < 1
                              ? t(
                                  `مساعد، ${sets(p.sets, 'ar')}`,
                                  `helps, ${sets(p.sets, 'en')}`,
                                )
                              : sets(p.sets, locale)}
                          </small>
                          <b dir="ltr">{half(p.sets * p.weight * scale)}</b>
                        </p>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
function VolumePlan() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const shown = useShown();
  useLab((s) => s.settings);
  const a = lab.analysis(shown);
  if (!a.sets)
    return (
      <p className="ec-calc-none">
        {t('لسه مفيش مجموعات تتحسب.', 'No sets to count yet.')}
      </p>
    );
  const items = shown.days.flatMap((d) =>
      d.kind === 'session' ? d.items : [],
    ),
    warm = items.reduce((n, i) => n + warmups(i), 0),
    held = items
      .filter((i) => !exercise(i.ex).counts)
      .reduce((n, i) => n + working(i), 0);
  const out = [
    warm > 0 &&
      t(`${sets(warm, 'ar')} إحماء`, `${sets(warm, 'en')} of warm-up`),
    held > 0 &&
      t(
        `${sets(held, 'ar')} إطالة أو ثبات`,
        `${sets(held, 'en')} of stretching or holding`,
      ),
  ]
    .filter(Boolean)
    .join(t(' و', ' and '));
  return (
    <>
      <p className="ec-calc-big">
        <b>{half((a.sets * 7) / a.cycle)}</b>{' '}
        <span>{t('مجموعة شغل في الأسبوع', 'working sets a week')}</span>
      </p>
      <p className="ec-calc-key" aria-hidden>
        <i />
        {t('أساسي', 'main')}
        <i />
        {t('مساعد', 'helping')}
      </p>
      <VolumeBars week={a.muscles} cycle={a.cycle} program={shown} />
      <h4>{t('الحساب بيعتبر إن', 'It takes as given')}</h4>
      <Model only={['indirect']} />
      <p className="ec-calc-say">
        {out && t(`مش محسوب: ${out}. `, `Not counted: ${out}. `)}
        {t(
          'كل جنب لوحده بيتحسب مجموعة واحدة، والدروب سيت والريست بوز كمان. ومفيش رقم مجموعات صح لكل الناس.',
          'Each side on its own counts as one set, and so do drop sets and rest-pause. No number of sets is right for everyone.',
        )}
      </p>
      <span hidden>{locale}</span>
    </>
  );
}
function VolumeOwn() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const [rows, put] = useNumbers('volume');
  const settings = useLab((s) => s.settings);
  const [text, setText] = useState(''),
    [active, setActive] = useState(0);
  const found = useMemo(
    () => (text.trim() ? look(lab, text, 5).hits : []),
    [text, lab],
  );
  const add = (ex: string) => {
    put([...rows.filter((r) => r.ex !== ex), { ex, sets: 3, times: 1 }]);
    setText('');
  };
  /* The same engine, on a week that holds only these. */
  const week = useMemo((): Program => {
    const item = (r: (typeof rows)[number], d: number): Item => ({
      id: `${r.ex}${d}`,
      ex: r.ex,
      reps: null,
      seconds: null,
      rir: null,
      rest: null,
      note: '',
      alts: [],
      sets: Array.from({ length: r.sets }, (_, k) => ({
        id: `${k}`,
        kind: 'working' as const,
        load: { mode: 'bodyweight' as const },
      })),
    });
    return {
      note: '',
      days: Array.from({ length: 7 }, (_, d): Day => ({
        id: `${d}`,
        kind: 'session',
        title: '',
        note: '',
        items: rows.filter((r) => d < r.times).map((r) => item(r, d)),
      })),
    };
  }, [rows]);
  const a = useMemo(
    () => analyse(week, libraryNow(), { ...settings, repeats: false }),
    [week, settings],
  );
  const step = (ex: string, patch: Partial<(typeof rows)[number]>) =>
    put(rows.map((r) => (r.ex === ex ? { ...r, ...patch } : r)));
  return (
    <>
      <div className="ec-own-find">
        <input
          className="ec-side-find"
          value={text}
          dir="auto"
          autoComplete="off"
          placeholder={t(
            'اكتب تمرين وشوف بيروح لأنهي عضلات',
            'Write an exercise to see where it goes',
          )}
          aria-label={t('ضيف تمرين للحساب', 'Add an exercise to count')}
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls="ec-own-found"
          aria-activedescendant={
            found.length ? `ec-own-found-${active}` : undefined
          }
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive(Math.min(found.length - 1, active + 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive(Math.max(0, active - 1));
            }
            if (e.key === 'Enter' && found[active]) add(found[active].entry.id);
            if (e.key === 'Escape') {
              if (text) setText('');
              else e.currentTarget.blur();
            }
          }}
        />
        {found.length > 0 && (
          <Suggestions
            id="ec-own-found"
            lab={lab}
            found={found}
            active={active}
            onActive={setActive}
            onPick={(e) => add(e.id)}
          />
        )}
        {text.trim() && !found.length && (
          <p className="ec-calc-say">
            {t(`مش لاقي «${text}»`, `Nothing matches “${text}”`)}
          </p>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="ec-own-list">
          {rows.map((r) => (
            <li key={r.ex}>
              <p>
                <span dir="auto">{exercise(r.ex)[locale]}</span>
                <button
                  type="button"
                  className="ec-icon"
                  aria-label={t(
                    `شيل ${exercise(r.ex).ar}`,
                    `Remove ${exercise(r.ex).en}`,
                  )}
                  onClick={() => put(rows.filter((x) => x.ex !== r.ex))}
                >
                  <X size={14} aria-hidden />
                </button>
              </p>
              <div>
                <Ask label={t('مجموعات', 'Sets')}>
                  <Stepper
                    value={r.sets}
                    min={1}
                    max={12}
                    onValue={(v) => step(r.ex, { sets: v })}
                    label={t(
                      `مجموعات ${exercise(r.ex).ar}`,
                      `Sets of ${exercise(r.ex).en}`,
                    )}
                  />
                </Ask>
                <Ask label={t('مرات في الأسبوع', 'Times a week')}>
                  <Stepper
                    value={r.times}
                    min={1}
                    max={7}
                    onValue={(v) => step(r.ex, { times: v })}
                    label={t(
                      `مرات ${exercise(r.ex).ar} في الأسبوع`,
                      `Times a week for ${exercise(r.ex).en}`,
                    )}
                  />
                </Ask>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <>
          <p className="ec-calc-big">
            <b>{half(a.sets)}</b>{' '}
            <span>{t('مجموعة في الأسبوع', 'sets a week')}</span>
          </p>
          <p className="ec-calc-key" aria-hidden>
            <i />
            {t('أساسي', 'main')}
            <i />
            {t('مساعد', 'helping')}
          </p>
          <VolumeBars week={a.muscles} cycle={7} program={week} />
        </>
      )}
      <Model only={['indirect']} />
    </>
  );
}

/* ================= the four of them ================= */
const LIST: {
  id: CalcId;
  ar: string;
  en: string;
  Plan: () => React.ReactNode;
  Own: () => React.ReactNode;
}[] = [
  {
    id: 'time',
    ar: 'وقت التمرينة',
    en: 'Workout duration',
    Plan: TimePlan,
    Own: TimeOwn,
  },
  {
    id: 'net',
    ar: 'صافي التحفيز',
    en: 'Weekly net stimulus',
    Plan: NetPlan,
    Own: NetOwn,
  },
  {
    id: 'often',
    ar: 'التكرار والراحة',
    en: 'Frequency and recovery',
    Plan: OftenPlan,
    Own: OftenOwn,
  },
  {
    id: 'volume',
    ar: 'حجم التمرين',
    en: 'Training volume',
    Plan: VolumePlan,
    Own: VolumeOwn,
  },
];
export function Calculators() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const shown = useShown();
  const open = useLab((s) => s.calcs),
    own = useLab((s) => s.own),
    dayId = useLab((s) => s.dayId),
    asked = useLab((s) => s.muscle);
  useLab((s) => s.settings);
  const a = lab.analysis(shown),
    day = shown.days.find((d) => d.id === dayId);
  const m =
    (asked && a.muscles.get(asked)) ||
    [...a.muscles.values()].sort((x, y) => y.net - x.net)[0];
  const says: Record<CalcId, string> = {
    time:
      day && lab.clock(day).total[1]
        ? t(
            `${minutes(lab.clock(day).total[1])} دقيقة`,
            `${minutes(lab.clock(day).total[1])} min`,
          )
        : '–',
    net: m ? `${MUSCLE[m.muscle]![locale]} \u2066${one(m.net)}\u2069` : '–',
    often: a.trainingDays
      ? t(
          `${daysText(Math.round(((a.trainingDays * 7) / a.cycle) * 10) / 10, 'ar')} في الأسبوع`,
          `${daysText(Math.round(((a.trainingDays * 7) / a.cycle) * 10) / 10, 'en')} a week`,
        )
      : '–',
    volume: a.sets ? sets(Math.round((a.sets * 7) / a.cycle), locale) : '–',
  };
  return (
    <div className="ec-calcs">
      {LIST.map((c) => {
        const on = open.includes(c.id),
          mine = own.includes(c.id);
        return (
          <section
            key={c.id}
            className="ec-calc"
            data-calc={c.id}
            data-open={on ? '' : undefined}
            aria-label={c[locale]}
          >
            <h3>
              <button
                type="button"
                aria-expanded={on}
                onClick={() =>
                  lab.layout({
                    calcs: on
                      ? open.filter((x) => x !== c.id)
                      : [...open, c.id],
                  })
                }
              >
                <span>{c[locale]}</span>
                <b>{says[c.id]}</b>
                <ChevronDown size={15} aria-hidden />
              </button>
            </h3>
            {on && (
              <div className="ec-calc-in">
                <div className="ec-choice ec-calc-from">
                  <div role="group" aria-label={t('بيتحسب من', 'Counted from')}>
                    <button
                      type="button"
                      aria-pressed={!mine}
                      onClick={() =>
                        lab.set({ own: own.filter((x) => x !== c.id) })
                      }
                    >
                      {t('من الخطة', 'The plan')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={mine}
                      onClick={() =>
                        lab.set({ own: mine ? own : [...own, c.id] })
                      }
                    >
                      {t('أرقام من عندك', 'Your own numbers')}
                    </button>
                  </div>
                </div>
                {mine ? <c.Own /> : <c.Plan />}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
