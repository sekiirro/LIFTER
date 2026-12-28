import { regionOf } from '../../../lib/anatomy/regions';
import geometry from '../../../lib/anatomy/geometry.generated';
import type { Lit } from './Stage';

const AWAY = [
  'head',
  'hair',
  'hands',
  'feet',
  'ankles',
  'knees',
  'tibialis',
  'calves',
  'quadriceps',
  'forearm',
  'hip-flexors',
  'adductors',
  'neck',
];
const parts = Object.entries(geometry.male.front.p).flatMap(([part, ds]) =>
  AWAY.includes(part)
    ? []
    : ds.map((d, i) => ({ d, r: regionOf('male', 'front', part, i) })),
);
const BOX = '196 236 334 334';

/** The approved torso, small enough for a button. */
export const TorsoIcon = ({ size }: { size: number }) => (
  <svg aria-hidden width={size} height={size} viewBox={BOX} fill="currentColor">
    {parts.map((p, i) => (
      <path key={i} d={p.d} />
    ))}
  </svg>
);

/** The page's mark: a torso with one muscle lit, the one the page is about. */
export function Mark({ lit }: { lit: Lit }) {
  const on = (r: ReturnType<typeof regionOf>) =>
    !!r &&
    (lit.main.includes(r.muscle) || (!!r.also && lit.main.includes(r.also)));
  const any = parts.some((p) => on(p.r));
  return (
    <span className="xlb-mark" aria-hidden="true">
      <svg viewBox="196 236 334 334">
        {parts.map((p, i) => (
          <path
            key={i}
            d={p.d}
            data-on={(any ? on(p.r) : p.r?.muscle === 'chest') || undefined}
          />
        ))}
      </svg>
    </span>
  );
}
