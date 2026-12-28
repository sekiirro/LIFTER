'use client';

/*
 * A template has no client, so it has no target to reach. It has a size: the same food, in amounts for more calories or
 * fewer. Every pull starts from the amounts that were there when the hand came, so going back and forth never wears them.
 */
import { useMemo, useRef, useState } from 'react';
import {
  days,
  scaleItems,
  type Doc,
  type Id,
} from '../../../../lib/nutrition-lab/ops';
import {
  computeTotals,
  showGrams,
  showKcal,
} from '../../../../lib/nutrition-lab/totals';
import { useSlide } from './CalcParts';
import { MACROS } from './foods-ui';
import { Roll, Scrub } from './kit';
import { Scroll } from './Scroll';
import { useLab, useLabStore, useT } from './store';
import { Segmented } from './ui';

const SIZES = [1500, 1800, 2000, 2200, 2500, 3000];
const LEAST = 800;
const MOST = 6000;

/** The open day's calories, and a way to give it others. `all`: every day grows by the same share. */
function useResize() {
  const lab = useLabStore();
  const doc = useLab((s) => s.history.present);
  const day = useLab((s) => s.day);
  const kcal = useLab((s) => s.totals.days[s.day]?.all.kcal ?? 0);
  const from = useRef<{ doc: Doc; kcal: number; mark: string } | null>(null);
  const [asked, setAsked] = useState<{
    kcal: number;
    doc: Doc;
    day: number;
  } | null>(null);
  const resize = (to: number, all: boolean) => {
    if (!lab.free()) return;
    const state = lab.get();
    const now = state.history.present;
    const mark = `${state.day}:${all}`;
    if (asked?.doc !== now || from.current?.mark !== mark)
      from.current = {
        doc: now,
        kcal: state.totals.days[state.day]?.all.kcal ?? 0,
        mark,
      };
    const start = from.current!;
    if (!(start.kcal > 0)) return;
    const wanted = Math.min(MOST, Math.max(LEAST, Math.round(to)));
    const ids = new Set<Id>();
    for (const entry of days(start.doc))
      if (all || entry.index === days(start.doc)[state.day]?.index)
        for (const meal of entry.meals)
          for (const item of meal.items) ids.add(item.id);
    const next =
      Math.abs(wanted - start.kcal) < 1
        ? start.doc
        : scaleItems(start.doc, ids, wanted / start.kcal, state.index).doc;
    if (next !== now)
      lab.edit(() => next, {
        label: 'amounts',
        key: `size:${mark}`,
        still: true,
      });
    setAsked({ kcal: wanted, doc: next, day: state.day });
  };
  return {
    day,
    kcal,
    /** What was asked for on this day, for as long as nothing else has changed. The day itself is made of amounts a kitchen can weigh. */
    asked: asked?.doc === doc && asked.day === day ? asked.kcal : null,
    resize,
  };
}

export function SizeTool({ wide }: { wide: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const { day, kcal, asked, resize } = useResize();
  const list = useLab((s) => s.doc);
  const many = days(list).length;
  const [scope, setScope] = useState<'all' | 'day'>('all');
  const all = many > 1 && scope === 'all';
  /* The day beside it says its protein, carbs and fat. Only where the day is folded are they said here. */
  const alone = useLab((s) => s.shape.meals);
  const totals = useLab((s) => s.totals.days[s.day]?.all);
  const index = useLab((s) => s.index);
  const version = useLab((s) => s.revisions[0]?.number ?? 0);
  /* What the last save weighs: the mark that says how far the hand has gone. */
  const was = useMemo(
    () =>
      version
        ? Math.round(computeTotals(lab.saved(), index).days[day]?.all.kcal ?? 0)
        : 0,
    [version, lab, index, day],
  );
  const value = asked ?? Math.round(kcal);
  const low = 1000;
  const high = Math.max(
    3500,
    Math.ceil((Math.max(value, was) + 300) / 500) * 500,
  );
  const part = (n: number) =>
    Math.min(1, Math.max(0, (n - low) / (high - low)));
  const [held, down] = useSlide((at) =>
    resize(Math.round((low + at * (high - low)) / 10) * 10, all),
  );
  const moved = was > 0 ? Math.round(kcal) - was : 0;
  const ticks: number[] = [];
  for (let n = 1500; n < high; n += 500) ticks.push(n);
  if (!(kcal > 0))
    return (
      <p className="nx-quiet nx-size-empty">
        {t(
          'زوّد أكل في اليوم الأول، وبعدها كبّره أو صغّره من هنا.',
          'Add food to the day first. Then make it bigger or smaller here.',
        )}
      </p>
    );
  return (
    <Scroll
      className="nx-size"
      data-wide={wide || undefined}
      data-alone={alone || undefined}
    >
      <section className="nx-size-top" data-card="size:now">
        <p data-size-value="">
          <Scrub
            size="hero"
            grouped
            label={t('مقاس اليوم بالسعرات', 'Size of the day in calories')}
            value={value}
            step={10}
            pace={3}
            min={LEAST}
            max={MOST}
            onValue={(next) => next && resize(next, all)}
          />
          <span>{t('سعرة', 'kcal')}</span>
          {moved !== 0 && (
            <b className="nx-calc-delta" data-way="less">
              <bdi dir="ltr">
                {moved < 0 ? '−' : '+'}
                {showKcal(Math.abs(moved))}
              </bdi>
            </b>
          )}
        </p>
        <div
          className="nx-sizebar"
          data-held={held || undefined}
          onPointerDown={down}
          aria-hidden
        >
          <i style={{ inlineSize: `${part(value) * 100}%` }} />
          {was > 0 && moved !== 0 && (
            <s style={{ insetInlineStart: `${part(was) * 100}%` }} />
          )}
          <b style={{ insetInlineStart: `${part(value) * 100}%` }} />
        </div>
        <ol className="nx-size-ticks" aria-hidden>
          {ticks.map((n) => (
            <li key={n} style={{ insetInlineStart: `${part(n) * 100}%` }}>
              <bdi dir="ltr">{showKcal(n)}</bdi>
            </li>
          ))}
        </ol>
        <p className="nx-quiet">
          {t(
            'نفس الأكل، والكميات بتكبر وتصغر سوا لأرقام تتوزن.',
            'The same food. The amounts move together, to numbers that can be weighed.',
          )}
        </p>
      </section>
      {many > 1 && (
        <Segmented
          size="sm"
          label={t('المقاس لـ', 'Resize')}
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'all',
              label: t(`كل الأيام (${many})`, `All ${many} days`),
            },
            { value: 'day', label: t('اليوم ده بس', 'Only this day') },
          ]}
        />
      )}
      <section data-card="size:ready">
        <h5>{t('مقاسات جاهزة', 'Ready sizes')}</h5>
        <ul className="nx-sizes">
          {SIZES.map((size) => {
            const on = Math.abs(value - size) < 6;
            return (
              <li key={size}>
                <button
                  type="button"
                  aria-pressed={on}
                  data-on={on || undefined}
                  onClick={() => resize(size, all)}
                >
                  <b>
                    <bdi dir="ltr">{showKcal(size)}</bdi>
                  </b>
                  <small>
                    <bdi dir="ltr">
                      {showGrams(((totals?.protein ?? 0) * size) / kcal)}
                    </bdi>{' '}
                    {t('بروتين', 'protein')}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="nx-size-out" data-card="size:out">
        <dl>
          {MACROS.map((macro) => (
            <div key={macro.key} data-macro={macro.key}>
              <dt>{t(macro.ar, macro.en)}</dt>
              <dd>
                <strong>
                  <Roll>{showGrams(totals?.[macro.key] ?? 0)}</Roll>
                </strong>{' '}
                <small>{t('جم', 'g')}</small>
              </dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className="nx-btn"
          onClick={() =>
            lab.set({ dialog: { kind: 'template', size: Math.round(value) } })
          }
        >
          {t('احفظ المقاس ده قالب لوحده', 'Save this size as its own template')}
        </button>
      </section>
    </Scroll>
  );
}
