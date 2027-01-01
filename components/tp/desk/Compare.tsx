'use client';
/** One portion above another on one scale of grams. Touching a nutrient lines both of its parts up on one edge and joins them,
 *  so two lengths are compared from the same start; at rest nothing flows from one food into the other. */
import { useState } from 'react';
import type { Portion } from './portion';
import { useSay } from './say';

const KEYS = [
  ['p', 'protein', { ar: 'بروتين', en: 'Protein' }],
  ['c', 'carbs', { ar: 'كارب', en: 'Carbs' }],
  ['f', 'fat', { ar: 'دهون', en: 'Fat' }],
] as const;
type K = (typeof KEYS)[number][0];
const diff = (a: number, b: number) =>
  b === a
    ? '='
    : `${b > a ? '+' : '−'}${Math.abs(Math.round((b - a) * 10) / 10)}`;

export function Compare({
  plan,
  draft,
}: {
  plan: Portion;
  draft: Portion | null;
}) {
  const { t, say, ar } = useSay(),
    [over, setOver] = useState<K | null>(null),
    [pin, setPin] = useState<K | null>(null),
    lens = over ?? pin;
  const v = (x: Portion, k: K) => x[k] ?? 0,
    all = draft ? [plan, draft] : [plan],
    known = all.every((x) => x.p !== null && x.c !== null && x.f !== null),
    sum = (x: Portion) => v(x, 'p') + v(x, 'c') + v(x, 'f'),
    most = Math.max(...all.map(sum), 1);
  if (!known)
    return (
      <p className="tdk-say">
        {draft
          ? t(
              'القيم الغذائية لواحدة منهم مش متسجلة، فمفيش مقارنة بالأرقام.',
              'One of them has no nutrition values, so there are no numbers to compare.',
            )
          : t(
              'القيم الغذائية للأكلة دي مش متسجلة.',
              'This food has no nutrition values on file.',
            )}
      </p>
    );
  const start = (x: Portion, k: K) =>
      (KEYS.slice(
        0,
        KEYS.findIndex((q) => q[0] === k),
      ).reduce((n, q) => n + v(x, q[0]), 0) /
        most) *
      100,
    wide = (x: Portion, k: K) => (v(x, k) / most) * 100,
    edge = lens && draft ? Math.min(start(plan, lens), start(draft, lens)) : 0;
  /* The names stand in the order beside it; here it is only now against then. */
  const portion = (of: 'plan' | 'draft') => (
    <p>
      {of === 'plan' ? t('دلوقتي', 'Now') : t('بعد النشر', 'Once published')}
    </p>
  );
  const bar = (x: Portion) => (
    <span className="tdk-bar" aria-hidden>
      <span
        style={{
          translate:
            lens && draft
              ? `${(edge - start(x, lens)) * (ar ? -1 : 1)}% 0`
              : '0 0',
        }}
      >
        {KEYS.map(
          ([k, macro]) =>
            v(x, k) > 0 && (
              <i
                key={k}
                data-macro={macro}
                data-off={(lens && lens !== k) || undefined}
                style={{
                  insetInlineStart: `${start(x, k)}%`,
                  inlineSize: `${wide(x, k)}%`,
                }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(k)}
                onPointerLeave={() => setOver(null)}
                onClick={() => setPin(pin === k ? null : k)}
              >
                {wide(x, k) > 9 && <b>{v(x, k)}</b>}
              </i>
            ),
        )}
      </span>
    </span>
  );
  const [, macro] = KEYS.find((x) => x[0] === lens) ?? [];
  const change = (a: number, b: number | null, unit: string) =>
    b === null ? (
      <span className="tdk-ab">
        <b>
          <bdi>{a}</bdi>
        </b>
        {unit}
      </span>
    ) : (
      <>
        <span className="tdk-ab">
          <bdi>{a}</bdi>
          <em role="img" aria-label={t('وفي المسودة', 'and in the draft')}>
            {ar ? '←' : '→'}
          </em>
          <b>
            <bdi>{b}</bdi>
          </b>
          {unit}
        </span>
        <bdi className="tdk-d" dir="ltr">
          {diff(a, b)}
        </bdi>
      </>
    );
  return (
    <figure className="tdk-cmp" data-one={!draft || undefined}>
      <div className="tdk-pair">
        {portion('plan')}
        {bar(plan)}
        {draft && (
          <>
            <svg
              className="tdk-join"
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              aria-hidden
              data-rtl={ar || undefined}
            >
              {lens && (
                <path
                  key={lens}
                  data-macro={macro}
                  d={`M${edge} 0V10H${edge + wide(draft, lens)}C${edge + wide(draft, lens)} 5 ${edge + wide(plan, lens)} 5 ${edge + wide(plan, lens)} 0Z`}
                />
              )}
            </svg>
            {bar(draft)}
            {portion('draft')}
          </>
        )}
        <figcaption>
          {t(
            'جرامات البروتين والكارب والدهون',
            'Grams of protein, carbs and fat',
          )}
        </figcaption>
      </div>
      <ul>
        {KEYS.map(([k, macroName, name]) => (
          <li key={k}>
            <button
              type="button"
              aria-pressed={pin === k}
              data-macro={macroName}
              data-lens={lens === k || undefined}
              data-off={(lens && lens !== k) || undefined}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(k)}
              onPointerLeave={() => setOver(null)}
              onFocus={(e) =>
                e.currentTarget.matches(':focus-visible') && setOver(k)
              }
              onBlur={() => setOver(null)}
              onClick={() => setPin(pin === k ? null : k)}
            >
              <i aria-hidden />
              <span>{say(name)}</span>
              {change(v(plan, k), draft && v(draft, k), t('جم', 'g'))}
            </button>
          </li>
        ))}
        {plan.kcal !== null && draft?.kcal !== null && (
          <li>
            <span>
              <i aria-hidden />
              <span>{t('سعرات', 'Calories')}</span>
              {change(plan.kcal, draft?.kcal ?? null, t('سعر', 'kcal'))}
            </span>
          </li>
        )}
      </ul>
    </figure>
  );
}
