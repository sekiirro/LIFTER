'use client';

/* eslint react-hooks/immutability: off, react-hooks/preserve-manual-memoization: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/*
 * Where the sets go. One row for each muscle, one cell for each day, one mark for each set: tall when the muscle is the
 * main one, half when it helps. A thin line under them lasts as long as the model lets the stimulus last. A cell can be
 * pulled: the sets go into the exercises that are already there. Opening a row shows its week as a curve on the same days.
 */
import { Info } from 'lucide-react';
import {
  Fragment,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  curveOf,
  SETTINGS,
  type Analysis,
  type Cell as CellData,
  type MuscleWeek,
  type Settings,
} from '../../lib/workout-lab/engine';
import { applyPull, planPull, type PullPlan } from '../../lib/workout-lab/ops';
import { working, type Day } from '../../lib/workout-lab/types';
import { dayName, openDay } from './actions';
import { Body } from './Body';
import { strengthAt } from './Marks';
import { nod } from './motion';
import { exercise, useLab, useLabStore, useShown, type Lab } from './store';
import { Pop } from './ui';
import {
  count,
  days as daysText,
  half,
  MUSCLE,
  MUSCLES,
  one,
  sets,
  times,
} from './words';

/** The days on show: the whole cycle, or the week of the open day when the plan is longer. */
export function slice(
  days: readonly Day[],
  dayId: string | null,
): [from: number, to: number] {
  if (days.length <= 10) return [0, Math.max(7, days.length)];
  const at = Math.max(
    0,
    days.findIndex((d) => d.id === dayId),
  );
  const from = Math.floor(at / 7) * 7;
  return [from, Math.min(days.length, from + 7)];
}

/* ---- marks of one muscle on one day ---- */
type Mark = { tall: boolean; state?: 'new' | 'gone' };
function marksOf(now: CellData | undefined, was: CellData | undefined): Mark[] {
  const out: Mark[] = [];
  const put = (tall: boolean, n: number, o: number | undefined) => {
    const max = Math.max(n, o ?? n);
    for (let i = 0; i < max; i++)
      out.push({
        tall,
        state:
          o === undefined
            ? undefined
            : i >= o && i < n
              ? 'new'
              : i >= n
                ? 'gone'
                : undefined,
      });
  };
  put(true, now?.direct ?? 0, was ? was.direct : undefined);
  put(false, now?.indirect ?? 0, was ? was.indirect : undefined);
  return out;
}
const CellMarks = memo(function CellMarks({
  now,
  was,
  width,
  height,
}: {
  now?: CellData;
  was?: CellData;
  width: number;
  height: number;
}) {
  const marks = marksOf(now, was);
  if (!marks.length) return null;
  const pitch = Math.min(3.5, (width - 5) / marks.length);
  const w = Math.max(1, Math.min(2.2, pitch * 0.66));
  let done = 0;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
    >
      {marks.map((m, i) => {
        const h = m.tall ? height : height * 0.46;
        const strength = strengthAt(done);
        done += m.state === 'gone' ? 0 : m.tall ? 1 : 0.5;
        return (
          <rect
            key={i}
            className="ec-mark"
            data-s={m.state}
            x={2.5 + i * pitch}
            y={height - h}
            width={w}
            height={h}
            rx={w / 2}
            style={{
              opacity: m.state
                ? undefined
                : m.tall
                  ? strength
                  : strength * 0.72,
            }}
          />
        );
      })}
    </svg>
  );
});

/** One muscle's week on a single line, day after day, with what the change adds or takes. */
export const WeekMarks = memo(function WeekMarks({
  now,
  was,
  height = 14,
}: {
  now?: MuscleWeek;
  was?: MuscleWeek;
  height?: number;
}) {
  const days = Array.from(
    { length: Math.max(now?.cells.length ?? 0, was?.cells.length ?? 0) },
    (_, d) => marksOf(now?.cells[d], was ? was.cells[d] : undefined),
  ).filter((m) => m.length);
  let x = 0;
  const out = days.map((list) => {
    const at = x;
    x += list.length * 4 + 5;
    return { at, list };
  });
  if (!x) return null;
  return (
    <svg
      className="ec-week-marks"
      width={x - 7}
      height={height}
      viewBox={`0 0 ${x - 7} ${height}`}
      aria-hidden
    >
      {out.flatMap(({ at, list }, d) =>
        list.map((m, i) => {
          const h = m.tall ? height : height * 0.46;
          return (
            <rect
              key={`${d}.${i}`}
              className="ec-mark"
              data-s={m.state}
              x={at + i * 4}
              y={height - h}
              width={2.4}
              height={h}
              rx={1.2}
              style={{ opacity: m.state ? undefined : m.tall ? 0.92 : 0.5 }}
            />
          );
        }),
      )}
    </svg>
  );
});

/** Where the model still counts something from the last session, as pieces of the days on show. */
function lasting(
  week: MuscleWeek,
  cycle: number,
  window: number,
  [from, to]: [number, number],
): { x: number; w: number; day: number }[] {
  const out: { x: number; w: number; day: number }[] = [];
  week.days.forEach((d, i) => {
    const next = week.days[i + 1] ?? week.days[0]! + cycle;
    const end = d + Math.min(window, next - d);
    for (const shift of [0, -cycle]) {
      const a = Math.max(from, d + shift),
        b = Math.min(to, end + shift);
      if (b > a) out.push({ x: a - from, w: b - a, day: d });
    }
  });
  return out;
}

export function Curve({
  week,
  settings,
  cycle,
  range: [from, to],
  width,
  height,
  today,
}: {
  week: MuscleWeek;
  settings: Settings;
  cycle: number;
  range: [number, number];
  width: number;
  height: number;
  today: number;
}) {
  const points = useMemo(
    () =>
      curveOf(week, settings, cycle, 1 / 16).filter(
        (p) => p.x >= from && p.x <= to + 1e-9,
      ),
    [week, settings, cycle, from, to],
  );
  if (!points.length) return null;
  const top = Math.max(1, ...points.map((p) => p.y)),
    low = Math.min(0, ...points.map((p) => p.y));
  const all = top - low || 1;
  const base = 3 + (top / all) * (height - 6);
  const x = (v: number) => ((v - from) / (to - from)) * width,
    y = (v: number) => 3 + ((top - v) / all) * (height - 6);
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`)
    .join('');
  const id = `ec-cv-${week.muscle}`;
  return (
    <svg
      className="ec-curve"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
    >
      <defs>
        <clipPath id={`${id}-u`}>
          <rect x="0" y="0" width={width} height={base} />
        </clipPath>
        <clipPath id={`${id}-d`}>
          <rect x="0" y={base} width={width} height={height - base} />
        </clipPath>
      </defs>
      {today >= from && today < to && (
        <rect
          className="ec-curve-day"
          x={x(today)}
          y={0}
          width={width / (to - from)}
          height={height}
          rx={6}
        />
      )}
      <path
        className="ec-curve-up"
        d={`${line}L${width} ${base}L0 ${base}Z`}
        clipPath={`url(#${id}-u)`}
      />
      <path
        className="ec-curve-down"
        d={`${line}L${width} ${base}L0 ${base}Z`}
        clipPath={`url(#${id}-d)`}
      />
      <line x1="0" x2={width} y1={base} y2={base} />
      <path className="ec-curve-line" d={line} />
    </svg>
  );
}

/* ---- one muscle ---- */
type Pulling = {
  muscle: string;
  day: number;
  delta: number;
  to: number | null;
  x: number;
  y: number;
  plan: PullPlan;
  fits: boolean;
} | null;

const mains = (day: Day, muscle: string) =>
  day.items.filter((i) => exercise(i.ex).primary === muscle);
/** The exercise that would take the first set. */
export function planFor(
  day: Day,
  muscle: string,
  delta: number,
  to: number | null,
): PullPlan {
  const list = mains(day, muscle);
  const only = to === null ? null : list[to]?.id;
  return planPull(
    day,
    (i) => (only ? i.id === only : exercise(i.ex).primary === muscle),
    delta,
  );
}
/** No exercise for this muscle that day: the writing line opens on it, because we never pick one ourselves. */
export function askFor(
  lab: Lab,
  day: Day,
  muscle: string,
  node?: Element | null,
) {
  if (day.kind === 'rest') {
    nod(node);
    lab.say(lab.t('ده يوم راحة', 'That is a rest day'));
    return;
  }
  if (lab.get().dayId !== day.id) openDay(lab, day.id);
  lab.set({
    ask: { text: `${MUSCLE[muscle]![lab.get().locale]} `, at: Date.now() },
  });
}

function Sentences({
  week,
  base,
}: {
  week: MuscleWeek;
  base: MuscleWeek | undefined;
}) {
  const lab = useLabStore();
  const { locale, settings } = lab.get();
  const t = lab.t;
  const program = useShown();
  const gaps = week.gaps.map((g) => g.hours);
  const parts = week.cells.flatMap((c, d) => c.parts.map((p) => ({ ...p, d })));
  const near = week.byRir.near,
    all = near + week.byRir.mid + week.byRir.far;
  void base;
  return (
    <div className="ec-more-about">
      <dl>
        <div>
          <dt>{t('أساسي', 'Main muscle')}</dt>
          <dd>{sets(week.direct, locale)}</dd>
        </div>
        {week.indirect > 0 && (
          <div>
            <dt>{t('مساعد', 'Helping')}</dt>
            <dd>
              {sets(week.indirect, locale)}
              <small>
                {settings.indirect === 0.5
                  ? t('كل واحدة بنص', 'each counts half')
                  : t(
                      `كل واحدة بـ ${settings.indirect}`,
                      `each counts ${settings.indirect}`,
                    )}
              </small>
            </dd>
          </div>
        )}
        <div>
          <dt>{t('بتتمرن', 'Trained')}</dt>
          <dd>
            {t(
              `${times(week.timesAWeek, 'ar')} في الأسبوع`,
              `${times(week.timesAWeek, 'en')} a week`,
            )}
          </dd>
        </div>
        {gaps.length > 1 && (
          <div>
            <dt>{t('بين المرة والتانية', 'Between sessions')}</dt>
            <dd dir="auto">
              {[...new Set(gaps)].sort((a, b) => a - b).join(t(' و', ' and '))}{' '}
              {t('ساعة', 'hours')}
            </dd>
          </div>
        )}
        {all > 0 && (
          <div>
            <dt>{t('قريب من الفشل', 'Close to failure')}</dt>
            <dd>
              <bdi>{t(`${near} من ${all}`, `${near} of ${all}`)}</bdi>
              <small>
                <bdi dir="ltr">RIR 0-1</bdi>
              </small>
            </dd>
          </div>
        )}
        <div>
          <dt>
            {t('صافي التحفيز', 'Net stimulus')} <How />
          </dt>
          <dd>
            <b dir="ltr">{one(week.net)}</b>
            <small>{t('تقدير', 'estimate')}</small>
          </dd>
        </div>
      </dl>
      <ul>
        {parts.map((p) => {
          const item =
            lab.item(p.itemId)?.item ??
            program.days[p.d]?.items.find((i) => i.id === p.itemId);
          if (!item) return null;
          return (
            <li
              key={`${p.itemId}-${p.weight}`}
              onPointerEnter={() => lab.light({ items: new Set([p.itemId]) })}
              onPointerLeave={() => lab.light(null)}
            >
              <button
                type="button"
                onClick={() => {
                  const day = lab.get().program.days[p.d];
                  if (day) openDay(lab, day.id);
                  lab.set({ cursor: { itemId: p.itemId, field: 'sets' } });
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLElement>(
                        `.ec-page [data-cell="${p.itemId}:sets"]`,
                      )
                      ?.focus(),
                  );
                }}
              >
                <i dir="ltr">{p.d + 1}</i>
                <span dir="auto">{exercise(item.ex)[locale]}</span>
                <b>{p.sets}</b>
                {p.weight < 1 && <small>{t('مساعد', 'helps')}</small>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The choices the science leaves open. One place for them: the ledger and the calculators read the same ones. */
export function Model({ only }: { only?: readonly (keyof Settings)[] }) {
  const lab = useLabStore();
  const t = lab.t;
  const s = useLab((x) => x.settings);
  const pick = <K extends keyof Settings>(
    key: K,
    value: Settings[K],
    text: string,
  ) => (
    <button
      type="button"
      key={String(value)}
      aria-pressed={s[key] === value}
      onClick={() => lab.tune({ [key]: value } as Partial<Settings>)}
    >
      {text}
    </button>
  );
  const has = (key: keyof Settings) => !only || only.includes(key);
  return (
    <div className="ec-model">
      {has('hours') && (
        <div className="ec-choice">
          <span>{t('الأثر بيفضل', 'It lasts')}</span>
          <div role="group">
            {pick('hours', 36, t('36 س', '36 h'))}
            {pick('hours', 48, t('48 س', '48 h'))}
            {pick('hours', 72, t('72 س', '72 h'))}
          </div>
        </div>
      )}
      {has('indirect') && (
        <div className="ec-choice">
          <span>{t('العضلة المساعدة', 'A helping muscle')}</span>
          <div role="group">
            {pick('indirect', 0, t('ولا حاجة', 'nothing'))}
            {pick('indirect', 0.5, t('نص', 'half'))}
            {pick('indirect', 1, t('كاملة', 'full'))}
          </div>
        </div>
      )}
      {has('dataset') && (
        <div className="ec-choice">
          <span>{t('المجموعات بتزيد', 'More sets add')}</span>
          <div role="group">
            {pick('dataset', 'schoenfeld', t('أقل', 'less'))}
            {pick('dataset', 'pelland', t('أكتر', 'more'))}
          </div>
        </div>
      )}
      {has('maintenance') && (
        <div className="ec-choice">
          <span>{t('اللي يحافظ في الأسبوع', 'Keeps it, a week')}</span>
          <div role="group">
            {pick('maintenance', 3, t('3 مجموعات', '3 sets'))}
            {pick('maintenance', 4, t('4 مجموعات', '4 sets'))}
          </div>
        </div>
      )}
    </div>
  );
}

/** What the estimate is, in the coach's words, and the choices the science leaves open. */
export function How() {
  const lab = useLabStore();
  const t = lab.t;
  const s = useLab((x) => x.settings);
  return (
    <Pop
      label={t('الحساب ده جاي منين', 'Where this comes from')}
      align="end"
      className="ec-how"
      trigger={
        <button
          type="button"
          className="ec-info"
          aria-label={t('الحساب ده جاي منين', 'Where this comes from')}
        >
          <Info size={14} aria-hidden />
        </button>
      }
    >
      <h3>{t('صافي التحفيز', 'Net stimulus')}</h3>
      <p>
        {t(
          'كل تمرينة بتدّي العضلة تحفيز، وكل مجموعة زيادة في نفس اليوم بتضيف أقل من اللي قبلها. لما الأثر يخلص بنخصم عن كل يوم فاضي. اللي باقي هو الرقم ده.',
          'Every session gives a muscle some stimulus, and each further set that day adds less than the one before. Once it fades, every open day takes some away. What is left is this number.',
        )}
      </p>
      <p>
        {t(
          'ده نموذج بيقارن خطط ببعض، مش قياس لعضلة عميلك. ومفيش رقم صح لكل الناس.',
          'It is a model for comparing plans, not a measurement of your client, and no number is right for everyone.',
        )}
      </p>
      <Model />
      <small>
        {t(
          'الأبحاث مش متفقة إن توزيع نفس المجموعات على أيام أكتر بيفرق لوحده. وقوة الأوزان بتتأثر بالتوزيع أكتر من حجم العضلة.',
          'Research does not agree that spreading the same sets over more days matters on its own. Strength responds to it more than size does.',
        )}
      </small>
      {(s.hours !== SETTINGS.hours ||
        s.indirect !== SETTINGS.indirect ||
        s.dataset !== SETTINGS.dataset ||
        s.maintenance !== SETTINGS.maintenance) && (
        <button
          type="button"
          className="ec-text"
          onClick={() =>
            lab.tune({ ...SETTINGS, arrival: s.arrival, repeats: s.repeats })
          }
        >
          {t('رجّع المعتاد', 'Back to usual')}
        </button>
      )}
    </Pop>
  );
}

const MuscleRow = memo(
  function MuscleRow({
    muscle,
    now,
    was,
    range,
    cycle,
    days,
    todayAt,
    cell,
    wide,
    max,
    tabAt,
    onTab,
    pulling,
    onPull,
  }: {
    muscle: string;
    now: MuscleWeek | undefined;
    was: MuscleWeek | undefined;
    range: [number, number];
    cycle: number;
    days: readonly Day[];
    todayAt: number;
    cell: number;
    wide: boolean;
    max: number;
    tabAt: number | null;
    onTab: (muscle: string, day: number) => void;
    pulling: Pulling;
    onPull: (p: Pulling) => void;
  }) {
    const lab = useLabStore();
    const t = lab.t;
    const { locale } = lab.get();
    const open = useLab((s) => s.muscle === muscle);
    const settings = useLab((s) => s.settings);
    const from = useRef<{
      id: number;
      x: number;
      y: number;
      day: number;
      way: boolean;
    } | null>(null);
    const n = range[1] - range[0];
    const full = range[0] === 0 && range[1] >= days.length;
    const sum = (w: MuscleWeek | undefined) =>
      !w
        ? 0
        : full
          ? w.value
          : w.cells.slice(range[0], range[1]).reduce((a, c) => a + c.value, 0);
    const total = sum(now),
      old = was ? sum(was) : total;
    const name = MUSCLE[muscle]![locale];
    const height = wide ? 22 : 15;

    const begin = (e: React.PointerEvent<HTMLButtonElement>, d: number) => {
      if (e.button) return;
      from.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        day: d,
        way: false,
      };
      if (e.pointerType !== 'touch')
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const move = (e: React.PointerEvent<HTMLButtonElement>) => {
      const f = from.current;
      if (!f || f.id !== e.pointerId) return;
      const dx = e.clientX - f.x,
        dy = e.clientY - f.y;
      if (!f.way) {
        if (Math.abs(dx) < 5) return;
        f.way = true;
        document.documentElement.dataset.ecPull = 'side';
      }
      const day = lab.get().program.days[f.day]!;
      const list = mains(day, muscle);
      /* More is towards the next day, the way the marks grow. */
      const delta = Math.round((dx * (locale === 'ar' ? -1 : 1)) / 13);
      let to: number | null = null;
      if (list.length > 1 && Math.abs(dy) > 16) {
        const first = planFor(day, muscle, delta || 1, null)[0]?.itemId;
        to = Math.min(
          list.length - 1,
          Math.max(
            0,
            list.findIndex((i) => i.id === first) + Math.round(dy / 24),
          ),
        );
      }
      const plan = delta ? planFor(day, muscle, delta, to) : [];
      lab.preview(
        plan.length ? applyPull(lab.get().program, plan) : null,
        'pull',
      );
      onPull({
        muscle,
        day: f.day,
        delta,
        to,
        x: e.clientX,
        y: e.clientY,
        plan,
        fits: list.length > 0,
      });
    };
    const end = (e: React.PointerEvent<HTMLButtonElement>, keep: boolean) => {
      const f = from.current;
      from.current = null;
      delete document.documentElement.dataset.ecPull;
      onPull(null);
      if (!f) return;
      const day = lab.get().program.days[f.day]!;
      if (!keep) return lab.preview(null, 'pull');
      if (!f.way) return press(f.day, e.currentTarget);
      if (pulling && !pulling.fits && pulling.delta > 0)
        return askFor(lab, day, muscle, e.currentTarget);
      if (pulling?.plan.length) commit(day, pulling.plan, pulling.delta);
      else lab.preview(null, 'pull');
    };
    const commit = (day: Day, plan: PullPlan, delta: number, key?: string) => {
      const away = day.id !== lab.get().dayId;
      lab.edit((p) => applyPull(p, plan), {
        label: 'pull',
        ...(key ? { key } : {}),
        ...(away && !key
          ? {
              say: t(
                `${MUSCLE[muscle]!.ar}، ${dayName(lab, day)}: ${delta > 0 ? 'زادت' : 'قلّت'} ${sets(Math.abs(plan.reduce((a, r) => a + r.to - r.from, 0)), 'ar')}`,
                `${MUSCLE[muscle]!.en}, ${dayName(lab, day)}: ${sets(Math.abs(plan.reduce((a, r) => a + r.to - r.from, 0)), 'en')} ${delta > 0 ? 'more' : 'fewer'}`,
              ),
            }
          : {}),
      });
    };
    const press = (d: number, node: Element) => {
      const day = lab.get().program.days[d]!;
      if (!now?.cells[d]?.value) return askFor(lab, day, muscle, node);
      openDay(lab, day.id);
      lab.set({ muscle });
    };
    const key = (e: React.KeyboardEvent<HTMLButtonElement>, d: number) => {
      const day = lab.get().program.days[d]!;
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        e.preventDefault();
        e.stopPropagation();
        const plan = planFor(day, muscle, e.key === '-' ? -1 : 1, null);
        if (plan.length)
          commit(day, plan, e.key === '-' ? -1 : 1, `pull:${muscle}:${d}`);
        else if (e.key !== '-' && !mains(day, muscle).length)
          askFor(lab, day, muscle, e.currentTarget);
        else nod(e.currentTarget);
        return;
      }
      const on = locale === 'ar' ? -1 : 1;
      const by =
        e.key === 'ArrowRight'
          ? [0, on]
          : e.key === 'ArrowLeft'
            ? [0, -on]
            : e.key === 'ArrowDown'
              ? [1, 0]
              : e.key === 'ArrowUp'
                ? [-1, 0]
                : null;
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      const rows = [...document.querySelectorAll<HTMLElement>('.ec-led-row')];
      const row =
        rows[rows.findIndex((r) => r.contains(e.currentTarget)) + by[0]!];
      row
        ?.querySelector<HTMLElement>(
          `[data-cell-day="${Math.min(range[1] - 1, Math.max(range[0], d + by[1]!))}"]`,
        )
        ?.focus();
    };
    return (
      <div
        className="ec-led-row"
        data-m={muscle}
        data-open={open ? '' : undefined}
        role="group"
        aria-label={name}
        onPointerEnter={() => {
          if (
            !document.documentElement.dataset.ecPull &&
            !document.documentElement.dataset.ecDrag
          )
            lab.light({ muscle });
        }}
        onPointerLeave={() => {
          if (!document.documentElement.dataset.ecPull) lab.light(null);
        }}
      >
        <button
          type="button"
          className="ec-led-name"
          aria-expanded={open}
          onClick={() => lab.set({ muscle: open ? null : muscle })}
        >
          {name}
        </button>
        <div className="ec-led-days" style={{ width: n * cell }}>
          {Array.from({ length: n }, (_, i) => {
            const d = i + range[0],
              c = now?.cells[d];
            const said = c?.value
              ? t(
                  `${name}، يوم ${d + 1}: ${sets(c.direct, 'ar')}${c.indirect ? ` و${sets(c.indirect, 'ar')} مساعدة` : ''}`,
                  `${name}, day ${d + 1}: ${sets(c.direct, 'en')}${c.indirect ? ` and ${sets(c.indirect, 'en')} helping` : ''}`,
                )
              : t(`${name}، يوم ${d + 1}: مفيش`, `${name}, day ${d + 1}: none`);
            return (
              <button
                key={d}
                type="button"
                className="ec-cell"
                style={{ width: cell }}
                data-cell-day={d}
                data-on={d === todayAt ? '' : undefined}
                data-rest={days[d]?.kind === 'rest' ? '' : undefined}
                disabled={!days[d]}
                aria-label={said}
                tabIndex={tabAt === d ? 0 : -1}
                data-pull={
                  pulling?.day === d && pulling.muscle === muscle
                    ? ''
                    : undefined
                }
                onFocus={() => {
                  onTab(muscle, d);
                  lab.light({ muscle });
                }}
                onBlur={() => lab.light(null)}
                onPointerDown={(e) => begin(e, d)}
                onPointerMove={move}
                onPointerUp={(e) => end(e, true)}
                onPointerCancel={(e) => end(e, false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && from.current) {
                    e.stopPropagation();
                    end(e as never, false);
                  } else key(e, d);
                }}
                onClick={(e) => {
                  if (!e.detail) press(d, e.currentTarget);
                }}
              >
                <CellMarks
                  now={c}
                  was={was ? was.cells[d] : undefined}
                  width={cell}
                  height={height}
                />
              </button>
            );
          })}
          {now &&
            lasting(now, cycle, settings.hours / 24, range).map((l, i) => (
              <i
                key={i}
                className="ec-last"
                style={{
                  insetInlineStart: l.x * cell + 2,
                  width: Math.max(2, l.w * cell - 3),
                }}
              />
            ))}
        </div>
        <output
          className="ec-led-sum"
          data-changed={was && Math.abs(old - total) > 0.01 ? '' : undefined}
        >
          <b dir="ltr">{half(total)}</b>
        </output>
        {wide && (
          <>
            <span className="ec-led-x">
              <i
                style={{ inlineSize: `${(100 * (now?.direct ?? 0)) / max}%` }}
              />
              <i
                style={{
                  inlineSize: `${(100 * ((now?.value ?? 0) - (now?.direct ?? 0))) / max}%`,
                }}
              />
            </span>
            <span className="ec-led-n">
              {now?.direct ? half(now.direct) : '–'}
            </span>
            <span className="ec-led-n">
              {now?.indirect ? half(now.indirect) : '–'}
            </span>
            <span className="ec-led-n">{now ? half(now.timesAWeek) : '–'}</span>
            <span className="ec-led-n">
              {now && now.gaps.length > 1
                ? Math.min(...now.gaps.map((g) => g.hours))
                : '–'}
            </span>
          </>
        )}
        {open && now && (
          <div className="ec-led-open">
            <div className="ec-led-curve" style={{ width: n * cell }}>
              <Curve
                week={now}
                settings={settings}
                cycle={cycle}
                range={range}
                width={n * cell}
                height={wide ? 76 : 52}
                today={todayAt}
              />
            </div>
            <Sentences week={now} base={was} />
          </div>
        )}
        {open && !now && (
          <div className="ec-led-open">
            <p>
              {t('مفيش مجموعات ليها في الخطة.', 'No sets for it in this plan.')}
            </p>
          </div>
        )}
      </div>
    );
  },
  (a, b) =>
    a.muscle === b.muscle &&
    a.now === b.now &&
    a.was === b.was &&
    a.range[0] === b.range[0] &&
    a.range[1] === b.range[1] &&
    a.cycle === b.cycle &&
    a.todayAt === b.todayAt &&
    a.cell === b.cell &&
    a.wide === b.wide &&
    a.tabAt === b.tabAt &&
    a.pulling === b.pulling &&
    (!a.wide || a.max === b.max) &&
    (a.days === b.days || a.days.every((d, k) => d.kind === b.days[k]?.kind)),
);

function Ledger({ wide }: { wide: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const shown = useShown();
  const program = useLab((s) => s.program);
  const dayId = useLab((s) => s.dayId);
  useLab((s) => s.settings);
  const openRow = useLab((s) => s.muscle);
  const now: Analysis = lab.analysis(shown);
  const was: Analysis | null = shown === program ? null : lab.analysis(program);
  const range = slice(shown.days, dayId);
  const n = range[1] - range[0];
  const [pulling, setPulling] = useState<Pulling>(null);
  const [tab, setTab] = useState<[string, number]>(['', 0]);
  const onTab = useCallback((m: string, d: number) => setTab([m, d]), []);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const read = () => setWidth(node.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const cell = wide
    ? Math.max(26, Math.min(58, Math.floor((width - 580) / Math.max(7, n))))
    : Math.max(
        16,
        Math.min(38, Math.floor((width - 88 - 36) / Math.max(7, n))),
      );
  const trained = MUSCLES.filter(
    (m) =>
      (now.muscles.get(m)?.value ?? 0) > 0 ||
      (was?.muscles.get(m)?.value ?? 0) > 0 ||
      m === openRow,
  );
  const none = MUSCLES.filter((m) => !trained.includes(m));
  const max = Math.max(1, ...[...now.muscles.values()].map((m) => m.value));
  const todayAt = shown.days.findIndex((d) => d.id === dayId);
  const tabRow = trained.includes(tab[0]) ? tab[0] : trained[0],
    tabDay = Math.min(range[1] - 1, Math.max(range[0], tab[1]));
  const receiver = pulling?.plan[0] && lab.item(pulling.plan[0].itemId)?.item;
  return (
    <>
      <div
        className="ec-led"
        ref={box}
        data-wide={wide ? '' : undefined}
        role="group"
        aria-label={t(
          'مجموعات كل عضلة في كل يوم',
          'Sets for each muscle on each day',
        )}
        style={
          { '--ec-cell': `${cell}px`, '--ec-days': n } as React.CSSProperties
        }
      >
        <div className="ec-led-head">
          <span />
          <div className="ec-led-days" style={{ width: n * cell }}>
            {Array.from(
              { length: n },
              (_, i) => shown.days[range[0] + i] ?? null,
            ).map((d, i) =>
              !d ? (
                <span key={i} style={{ width: cell }} aria-hidden>
                  {i + 1}
                </span>
              ) : (
                <button
                  key={d.id}
                  type="button"
                  style={{ width: cell }}
                  data-on={d.id === dayId ? '' : undefined}
                  data-rest={d.kind === 'rest' ? '' : undefined}
                  aria-label={t(
                    `افتح يوم ${range[0] + i + 1}: ${dayName(lab, d)}`,
                    `Open day ${range[0] + i + 1}: ${dayName(lab, d)}`,
                  )}
                  onClick={() => openDay(lab, d.id)}
                  onPointerEnter={() => lab.light({ day: range[0] + i })}
                  onPointerLeave={() => lab.light(null)}
                >
                  {range[0] + i + 1}
                </button>
              ),
            )}
          </div>
          <span className="ec-led-sum">{wide ? t('الأسبوع', 'Week') : ''}</span>
          {wide && (
            <>
              <span className="ec-led-x" />
              <span className="ec-led-n">{t('أساسي', 'Main')}</span>
              <span className="ec-led-n">{t('مساعد', 'Helping')}</span>
              <span className="ec-led-n">{t('مرات', 'Times')}</span>
              <span className="ec-led-n">
                {t('أقل فاصل، س', 'Least gap, h')}
              </span>
            </>
          )}
        </div>
        {trained.map((m) => (
          <MuscleRow
            key={m}
            muscle={m}
            now={now.muscles.get(m)}
            was={was ? (was.muscles.get(m) ?? EMPTY(m, now.cycle)) : undefined}
            range={range}
            cycle={now.cycle}
            days={shown.days}
            todayAt={todayAt}
            cell={cell}
            wide={wide}
            max={max}
            tabAt={m === tabRow ? tabDay : null}
            onTab={onTab}
            pulling={pulling?.muscle === m ? pulling : null}
            onPull={setPulling}
          />
        ))}
      </div>
      {none.length > 0 && (
        <p className="ec-none">
          {trained.length
            ? t('مفيش: ', 'Nothing for: ')
            : t(
                'اكتب أول تمرين وهتشوف هنا مجموعاته رايحة لأنهي عضلة. ',
                'Write the first exercise and see here which muscles its sets go to. ',
              )}
          {trained.length > 0 &&
            none.map((m, i) => (
              <Fragment key={m}>
                <button
                  type="button"
                  onClick={(e) => {
                    const day = lab.day();
                    if (day) askFor(lab, day, m, e.currentTarget);
                  }}
                >
                  {MUSCLE[m]![locale]}
                </button>
                {i < none.length - 1 ? t('، ', ', ') : ''}
              </Fragment>
            ))}
        </p>
      )}
      {pulling && (
        <div
          className="ec-pull"
          style={{ transform: `translate(${pulling.x}px, ${pulling.y}px)` }}
          role="status"
        >
          <div>
            {!pulling.fits ? (
              <p>
                {t(
                  `مفيش تمرين ${MUSCLE[pulling.muscle]!.ar} في اليوم ده. سيب عشان تكتب واحد`,
                  `No ${MUSCLE[pulling.muscle]!.en.toLowerCase()} exercise that day. Let go to write one`,
                )}
              </p>
            ) : receiver ? (
              <>
                <b dir="auto">{exercise(receiver.ex)[locale]}</b>
                <span dir="ltr">
                  {pulling.plan[0]!.from} → {pulling.plan[0]!.to}
                </span>
                {pulling.plan.length > 1 && (
                  <small>
                    {t(
                      `و${pulling.plan.length - 1} كمان`,
                      `and ${pulling.plan.length - 1} more`,
                    )}
                  </small>
                )}
              </>
            ) : (
              <p>
                {pulling.delta < 0
                  ? t('أقل حاجة مجموعة واحدة', 'One set is the least')
                  : t('اسحب', 'Pull')}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
const blanks = new Map<string, MuscleWeek>();
const EMPTY = (muscle: string, n: number): MuscleWeek => {
  const key = `${muscle}${n}`;
  let b = blanks.get(key);
  if (!b) {
    b = blank(muscle, n);
    blanks.set(key, b);
  }
  return b;
};
const blank = (muscle: string, n: number): MuscleWeek => ({
  muscle,
  cells: Array.from({ length: n }, () => ({
    direct: 0,
    indirect: 0,
    value: 0,
    parts: [],
  })),
  direct: 0,
  indirect: 0,
  value: 0,
  days: [],
  directDays: [],
  timesAWeek: 0,
  directTimesAWeek: 0,
  gaps: [],
  gross: 0,
  loss: 0,
  net: 0,
  biggest: 0,
  byRir: { near: 0, mid: 0, far: 0, unknown: 0 },
});

export function Summary() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale, client } = lab.get();
  const shown = useShown();
  const lit = useLab((s) => s.lit?.muscle ?? s.muscle);
  const dayId = useLab((s) => s.dayId);
  const settings = useLab((s) => s.settings);
  const a = lab.analysis(shown);
  const day = shown.days.find((d) => d.id === dayId);
  const max = Math.max(8, ...[...a.muscles.values()].map((m) => m.value));
  const today = day?.items.reduce((n, i) => n + working(i), 0) ?? 0;
  const per = a.cycle ? (a.sets * 7) / a.cycle : 0,
    perDays = a.cycle ? (a.trainingDays * 7) / a.cycle : 0;
  /* In four steps an eye can tell apart. The table beside it says the exact number. */
  const shares = MUSCLES.map((m) =>
    Math.ceil(((a.muscles.get(m)?.value ?? 0) / max) * 4 - 1e-6),
  ).join();
  const of = useMemo(() => {
    const v = new Map(
      shares.split(',').map((n, i) => [MUSCLES[i]!, Number(n) / 4]),
    );
    return (m: string) => v.get(m) ?? 0;
  }, [shares]);
  const nameOf = useCallback((m: string) => MUSCLE[m]![locale], [locale]);
  const point = useCallback(
    (m: string | null) => lab.light(m ? { muscle: m } : null),
    [lab],
  );
  const press = useCallback(
    (m: string) => lab.set({ muscle: lab.get().muscle === m ? null : m }),
    [lab],
  );
  return (
    <div className="ec-sum">
      <Body
        of={of}
        lit={lit}
        nameOf={nameOf}
        label={t('العضلات اللي الخطة بتشغلها', 'Muscles this plan trains')}
        onPoint={point}
        onPick={press}
      />
      <div>
        <p>
          <b>{half(per)}</b>{' '}
          <span>
            {t(
              count(
                per,
                'ar',
                [
                  'مجموعة في الأسبوع',
                  'مجموعات في الأسبوع',
                  'مجموعات في الأسبوع',
                  'مجموعة في الأسبوع',
                ],
                ['', ''],
              ).replace(/^[\d.]+ /, ''),
              'sets a week',
            )}
          </span>
        </p>
        <ul>
          {day?.kind === 'session' && today > 0 && (
            <li>{t(`${today} في اليوم ده`, `${today} on this day`)}</li>
          )}
          {a.trainingDays > 0 && (
            <li>
              {a.cycle > 7 ? (
                t(
                  `${daysText(a.trainingDays, 'ar')} تمرين كل ${a.cycle}`,
                  `${daysText(a.trainingDays, 'en')} of training in ${a.cycle}`,
                )
              ) : (
                <>
                  {daysText(a.trainingDays, locale)} {t('تمرين', 'of training')}
                </>
              )}
              {client.days &&
              perDays &&
              Math.abs(client.days - perDays) >= 0.5 ? (
                <em>
                  {t(
                    `، ${client.first.ar} قال ${client.days}`,
                    `, ${client.first.en} said ${client.days}`,
                  )}
                </em>
              ) : null}
            </li>
          )}
          {shown.days.length > 0 && shown.days.length < 7 && (
            <li>
              <button
                type="button"
                className="ec-cycle"
                aria-pressed={settings.repeats}
                onClick={() => lab.tune({ repeats: !settings.repeats })}
              >
                {settings.repeats
                  ? t(
                      `بتبدأ من الأول كل ${daysText(shown.days.length, 'ar')}`,
                      `starts again every ${daysText(shown.days.length, 'en')}`,
                    )
                  : t('محسوبة أسبوع كامل', 'counted as a whole week')}
              </button>
            </li>
          )}
          {a.longestRun > 1 && (
            <li>
              {t(
                `${daysText(a.longestRun, 'ar')} ورا بعض`,
                `${daysText(a.longestRun, 'en')} in a row`,
              )}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

export const MusclesBody = ({ wide }: { wide: boolean }) => (
  <>
    <Summary />
    <Ledger wide={wide} />
  </>
);
