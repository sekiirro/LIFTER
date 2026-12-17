'use client';

import type { ReactNode } from 'react';
import type { getMessages } from '../../../../lib/i18n';
import {
  displayCalories,
  displayMacroGrams,
  type MacroSet,
} from '../../../../lib/plans/nutrition/macros';
import { macroSplit } from '../../../../lib/plans/nutrition/lab-view';

type M = ReturnType<typeof getMessages>;

const KCAL = { protein: 4, carbs: 4, fat: 9 } as const;
const gramsToKcal = (field: keyof typeof KCAL, grams: string | undefined) =>
  Math.round((Number(grams) || 0) * KCAL[field]);

/** Energy-split bar (protein / carbs / fat), flex-grown by energy share. */
export function MacroBar({
  values,
  thin,
  label,
}: {
  values: MacroSet | undefined;
  thin?: boolean;
  label?: string;
}) {
  const e = {
    protein: gramsToKcal('protein', values?.protein),
    carbs: gramsToKcal('carbs', values?.carbs),
    fat: gramsToKcal('fat', values?.fat),
  };
  const total = e.protein + e.carbs + e.fat;
  return (
    <div
      className="nl-mbar"
      data-thin={thin || undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {total === 0 ? (
        <i style={{ flexGrow: 1, background: 'var(--fill-3)' }} />
      ) : (
        (['protein', 'carbs', 'fat'] as const).map((field) => (
          <i key={field} data-macro={field} style={{ flexGrow: e[field] }} />
        ))
      )}
    </div>
  );
}

/** Donut of energy by macro with kcal in the centre; grams and % beside it. */
export function MacroDeck({
  title,
  locale,
  caption,
  values,
  dayShare,
  targets,
  editor,
  variant = 'meal',
  m,
}: {
  title: string;
  locale: 'en' | 'ar';
  caption: string;
  values: MacroSet | undefined;
  dayShare?: string;
  /** Persisted day targets. Absent when the day type has none. */
  targets?: {
    kcal: string;
    protein: string;
    carbs: string;
    fat: string;
  } | null;
  /** Contextual editor for the targets, shown in the header. */
  editor?: ReactNode;
  /** 'day': prototype day summary (bar + legend). 'meal': ring + macro columns. */
  variant?: 'day' | 'meal';
  m: M;
}) {
  const split = values ? macroSplit(values) : { carbs: 0, protein: 0, fat: 0 };
  const kcal = values ? displayCalories(values.kcal) : '0';
  const parts = [
    ['protein', split.protein, values?.protein],
    ['carbs', split.carbs, values?.carbs],
    ['fat', split.fat, values?.fat],
  ] as const;
  const macroKcal =
    gramsToKcal('protein', values?.protein) +
    gramsToKcal('carbs', values?.carbs) +
    gramsToKcal('fat', values?.fat);
  const label = m['s93.nlab.chart']
    .replace('{kcal}', kcal)
    .replace('{c}', String(split.carbs))
    .replace('{p}', String(split.protein))
    .replace('{f}', String(split.fat));
  const targetsBlock = targets && (
    <dl
      className="nl-targets"
      aria-label={`${m['s100.cl.targets']} · ${m['s100.cl.targetsPlanned']} / ${m['s100.cl.targetsTarget']}`}
    >
      {(
        [
          ['kcal', values?.kcal, targets.kcal],
          ['protein', values?.protein, targets.protein],
          ['carbs', values?.carbs, targets.carbs],
          ['fat', values?.fat, targets.fat],
        ] as const
      ).map(([field, actual, goal]) => {
        const have = Number(actual ?? 0);
        const want = Number(goal);
        const ratio = want > 0 ? Math.min(1, have / want) : 0;
        return (
          <div key={field} data-macro={field === 'kcal' ? undefined : field}>
            <dt>
              {field === 'kcal' ? m['s93.nlab.kcal'] : m[`s93.nlab.${field}`]}
            </dt>
            <dd>
              <span
                className="nl-target-bar"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={want}
                aria-valuenow={Math.min(have, want)}
                aria-label={m['s100.cl.targets']}
              >
                <i style={{ inlineSize: `${ratio * 100}%` }} />
              </span>
              <bdi dir="ltr">
                {Math.round(have)} / {Math.round(want)}
              </bdi>
              <small data-over={have > want ? '' : undefined}>
                {Math.round(have) === Math.round(want)
                  ? m['s100.cl.targetsMet']
                  : have > want
                    ? m['s100.cl.targetsOver'].replace(
                        '{n}',
                        String(Math.round(have - want)),
                      )
                    : m['s100.cl.targetsLeft'].replace(
                        '{n}',
                        String(Math.round(want - have)),
                      )}
              </small>
            </dd>
          </div>
        );
      })}
    </dl>
  );
  if (variant === 'day') {
    return (
      <section className="nl-daysum" aria-label={caption}>
        <div className="nl-daysum-top">
          <span className="nl-lbl">{caption}</span>
          <span className="nl-tag" dir="auto">
            {title}
          </span>
          {editor}
        </div>
        <div className="nl-daysum-k">
          <strong>
            {Number(kcal).toLocaleString(
              locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
            )}
          </strong>
          <span>{m['s93.nlab.kcal']}</span>
          <small>
            {m['s100.cl.macroKcal'].replace('{n}', String(macroKcal))}
          </small>
        </div>
        <MacroBar values={values} label={label} />
        <div className="nl-leg">
          {parts.map(([field, share, grams]) => (
            <span key={field} data-macro={field}>
              <i aria-hidden />
              {m[`s93.nlab.${field}`]}{' '}
              <b>
                {displayMacroGrams(grams ?? '0')} {m['s93.nlab.g']}
              </b>{' '}
              <bdi dir="ltr">{share}%</bdi>
            </span>
          ))}
        </div>
        {targetsBlock}
      </section>
    );
  }
  // Each arc starts where the previous one ends (pathLength 100 = percent).
  const starts = [0, split.protein, split.protein + split.carbs];
  return (
    <section className="nl-total" aria-label={caption}>
      <header>
        <h3 dir="auto">{title}</h3>
        <span>{caption}</span>
        {editor}
      </header>
      <div className="nl-deck">
        <div className="nl-donut" role="img" aria-label={label}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle className="nl-donut-track" cx="50" cy="50" r="43" />
            {parts.map(([field, share], index) => (
              <circle
                key={field}
                className="nl-arc"
                data-macro={field}
                cx="50"
                cy="50"
                r="43"
                pathLength={100}
                strokeDasharray={`${Math.max(0, share - Math.min(1.6, share * 0.4))} 100`}
                strokeDashoffset={-starts[index]!}
                opacity={share > 0 ? 1 : 0}
              />
            ))}
          </svg>
          <div className="nl-donut-center" aria-hidden="true">
            <strong>
              {Number(kcal).toLocaleString(
                locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
              )}
            </strong>
            <span>{m['s93.nlab.kcal']}</span>
          </div>
        </div>
        <dl className="nl-legend">
          {parts.map(([field, share, grams]) => (
            <div key={field} data-macro={field}>
              <dt>{m[`s93.nlab.${field}`]}</dt>
              <dd>
                <strong>{displayMacroGrams(grams ?? '0')}</strong>{' '}
                <span>{m['s93.nlab.g']}</span>
                <small>
                  <bdi dir="ltr">
                    {share}% · {gramsToKcal(field, grams)} {m['s93.nlab.kcal']}
                  </bdi>
                </small>
              </dd>
            </div>
          ))}
        </dl>
        <div className="nl-side">
          <span>
            {m['s100.cl.recordedKcal']}
            <b>
              {Number(kcal).toLocaleString(
                locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
              )}{' '}
              {m['s93.nlab.kcal']}
            </b>
          </span>
          <span>
            {m['s100.cl.macroKcalShort']} <em>(4/4/9)</em>
            <b>
              {macroKcal} {m['s93.nlab.kcal']}
            </b>
          </span>
          {dayShare && (
            <span className="nl-day-share">
              {m['s100.cl.dayShare'].replace('{share}', dayShare)}
            </span>
          )}
        </div>
      </div>
      {targetsBlock}
    </section>
  );
}
