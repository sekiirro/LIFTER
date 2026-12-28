'use client';

/* The person who will do the week. A muscle is as strong as its share of the most worked one; no amount is called good. */
import { memo, useMemo } from 'react';
import geometry from '../../lib/anatomy/geometry.generated';
import { regionOf, type Sex, type View } from '../../lib/anatomy/regions';

const shapes = (sex: Sex, view: View) => {
  const { vb, p } = geometry[sex][view];
  const rest: string[] = [];
  const by = new Map<string, { muscle: string; also?: string; d: string[] }>();
  for (const [part, paths] of Object.entries(p) as [string, string[]][])
    paths.forEach((d, i) => {
      const r = regionOf(sex, view, part, i);
      if (!r) return void rest.push(d);
      const key = `${r.muscle}:${r.also ?? ''}`;
      const g = by.get(key) ?? { muscle: r.muscle, also: r.also, d: [] };
      g.d.push(d);
      by.set(key, g);
    });
  return {
    view,
    vb,
    rest: rest.join(' '),
    groups: [...by.values()].map((g) => ({ ...g, d: g.d.join(' ') })),
  };
};

export const Body = memo(function Body({
  of,
  lit,
  onPick,
  onPoint,
  nameOf,
  label,
  sex = 'male',
}: {
  /** Share of the most worked muscle, 0 to 1. */
  of: (muscle: string) => number;
  lit?: string | null;
  onPick?: (muscle: string) => void;
  onPoint?: (muscle: string | null) => void;
  nameOf: (muscle: string) => string;
  label: string;
  sex?: Sex;
}) {
  const views = useMemo(
    () => (['front', 'back'] as const).map((v) => shapes(sex, v)),
    [sex],
  );
  return (
    <div
      className="ec-body"
      role="img"
      aria-label={label}
      onPointerLeave={() => onPoint?.(null)}
    >
      {views.map((v) => (
        <svg key={v.view} viewBox={v.vb} aria-hidden>
          <path className="ec-body-rest" d={v.rest} />
          {v.groups.map((g) => (
            <path
              key={`${g.muscle}${g.also ?? ''}`}
              d={g.d}
              data-none={
                Math.max(of(g.muscle), g.also ? of(g.also) : 0) > 0
                  ? undefined
                  : ''
              }
              data-lit={
                lit && (lit === g.muscle || lit === g.also) ? '' : undefined
              }
              style={
                {
                  '--share': Math.max(
                    of(g.muscle),
                    g.also ? of(g.also) * 0.999 : 0,
                  ),
                } as React.CSSProperties
              }
              onPointerEnter={() => onPoint?.(g.muscle)}
              onClick={() => onPick?.(g.muscle)}
            >
              <title>{nameOf(g.muscle)}</title>
            </path>
          ))}
        </svg>
      ))}
    </div>
  );
});
