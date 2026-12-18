'use client';

// The reusable LIFTER muscle map. Geometry is lazy-loaded (lib/anatomy), the box
// is reserved from the viewBox so nothing moves when it arrives, and the figure is
// never mirrored in RTL. Without onToggle it is a read-only picture.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  regionOf,
  toneOf,
  type Highlights,
  type Sex,
  type View,
} from '../../lib/anatomy/regions';
import type { AnatomyGeometry } from '../../lib/anatomy/geometry.generated';
import type { MuscleGroupCode } from '../../lib/catalog/schemas';
import styles from './anatomy.module.css';

const BOX: Record<Sex, string> = { male: '727 / 1280', female: '650 / 1450' };
const VIEWS: readonly View[] = ['front', 'back'];

let cached: AnatomyGeometry | null = null;

type Tip = { code: MuscleGroupCode; x: number; y: number };

export type AnatomyProps = Highlights & {
  /** Localized muscle name. */
  nameOf: (code: MuscleGroupCode) => string;
  /** Accessible name of the whole figure. */
  label: string;
  viewLabels: Record<View, string>;
  onToggle?: (code: MuscleGroupCode) => void;
  sex?: Sex;
  className?: string;
};

export function Anatomy({
  nameOf,
  label,
  viewLabels,
  onToggle,
  sex = 'male',
  primary,
  secondary,
  selected,
  className,
}: AnatomyProps) {
  const [geometry, setGeometry] = useState<AnatomyGeometry | null>(cached);
  const [tip, setTip] = useState<Tip | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (geometry) return;
    let live = true;
    void import('../../lib/anatomy/geometry.generated').then((module) => {
      cached = module.default;
      if (live) setGeometry(module.default);
    });
    return () => {
      live = false;
    };
  }, [geometry]);

  const views = useMemo(() => {
    if (!geometry) return null;
    return VIEWS.map((view) => {
      const { vb, p } = geometry[sex][view];
      const inert: string[] = [];
      const groups = new Map<
        string,
        { code: MuscleGroupCode; also?: string; d: string[] }
      >();
      for (const [part, paths] of Object.entries(p)) {
        paths.forEach((d, index) => {
          const region = regionOf(sex, view, part, index);
          if (!region) return void inert.push(d);
          const key = `${region.muscle}:${region.also ?? ''}`;
          const group = groups.get(key) ?? {
            code: region.muscle,
            also: region.also,
            d: [],
          };
          group.d.push(d);
          groups.set(key, group);
        });
      }
      return { view, vb, inert, groups: [...groups.entries()] };
    });
  }, [geometry, sex]);

  function show(code: MuscleGroupCode, target: Element) {
    const box = root.current?.getBoundingClientRect();
    // One outline of the pair, so the label points at a muscle, not between two.
    const shape = target.querySelector('path')?.getBoundingClientRect();
    if (!box || !shape) return;
    setTip({
      code,
      x: shape.left + shape.width / 2 - box.left,
      y: shape.top - box.top,
    });
  }

  function key(event: KeyboardEvent, code: MuscleGroupCode) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onToggle?.(code);
  }

  return (
    <div
      ref={root}
      className={[styles.root, className].filter(Boolean).join(' ')}
      role={onToggle ? 'group' : 'img'}
      aria-label={label}
      onPointerLeave={() => setTip(null)}
    >
      {VIEWS.map((view) => {
        const drawn = views?.find((entry) => entry.view === view);
        return (
          <figure key={view} className={styles.figure}>
            <div className={styles.box} style={{ aspectRatio: BOX[sex] }}>
              {drawn && (
                <svg
                  viewBox={drawn.vb}
                  preserveAspectRatio="xMidYMid meet"
                  className={styles.svg}
                  aria-hidden={onToggle ? undefined : true}
                  focusable="false"
                >
                  <g className={styles.inert}>
                    {drawn.inert.map((d) => (
                      <path key={d} d={d} />
                    ))}
                  </g>
                  {drawn.groups.map(([id, group]) => {
                    const tone = toneOf(
                      {
                        muscle: group.code,
                        also: group.also as MuscleGroupCode | undefined,
                      },
                      { primary, secondary, selected },
                    );
                    return (
                      <g
                        key={id}
                        className={styles.muscle}
                        data-muscle={group.code}
                        data-tone={tone ?? undefined}
                        data-hot={tip?.code === group.code ? '' : undefined}
                        data-action={onToggle ? '' : undefined}
                        {...(onToggle && {
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': nameOf(group.code),
                          'aria-pressed': !!tone,
                          onClick: () => onToggle(group.code),
                          onKeyDown: (event: KeyboardEvent) =>
                            key(event, group.code),
                        })}
                        onPointerEnter={(event) =>
                          show(group.code, event.currentTarget)
                        }
                        onPointerLeave={() => setTip(null)}
                        onFocus={(event) =>
                          show(group.code, event.currentTarget)
                        }
                        onBlur={() => setTip(null)}
                      >
                        {group.d.map((d) => (
                          <path key={d} d={d} />
                        ))}
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>
            <figcaption className={styles.caption}>
              {viewLabels[view]}
            </figcaption>
          </figure>
        );
      })}
      {tip && (
        <span
          className={styles.tip}
          style={{ left: tip.x, top: tip.y }}
          aria-hidden="true"
        >
          {nameOf(tip.code)}
        </span>
      )}
    </div>
  );
}
