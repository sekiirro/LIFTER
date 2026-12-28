'use client';

import { memo, useLayoutEffect, useRef } from 'react';
import {
  drawingOf,
  energyParts,
  givesOf,
  MACRO_ORDER,
  type DrawingId,
  type Macro,
  type Method,
} from '../../../lib/food-library/drawing';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import { paintDrawing } from './picture';

/** One drawing in the page's own material. It takes the colour of what it gives; giving nothing, it is the page's. */
export const Drawing = memo(function Drawing({
  id,
  one,
  two = one,
}: {
  id: DrawingId;
  one?: Macro | undefined;
  two?: Macro | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(
    () =>
      canvas.current ? paintDrawing(canvas.current, id, one, two) : undefined,
    [id, one, two],
  );
  return (
    <canvas
      ref={canvas}
      className="gm-food"
      width={64}
      height={64}
      data-drawing={id}
      aria-hidden
    />
  );
});

/** What a food looks like, in the colour of what most of its calories come from. */
export const FoodDrawing = ({
  food,
}: {
  food: Pick<LabFood, 'names' | 'group' | 'per100'> & { slug?: string | null };
}) => {
  const [one, two] = givesOf(food.per100);
  return <Drawing id={drawingOf(food)} one={one} two={two} />;
};

/**
 * Where the calories come from: protein, carbs, fat, always in this order. `of` is its length beside its neighbours,
 * when they are compared. The numbers stand beside it, so it is never read out.
 */
export const EnergyBar = memo(function EnergyBar({
  protein,
  carbs,
  fat,
  of = 1,
}: {
  protein: number;
  carbs: number;
  fat: number;
  of?: number;
}) {
  const parts = energyParts({ protein, carbs, fat });
  return (
    <span
      className="gm-bar"
      style={{ '--of': of } as React.CSSProperties}
      aria-hidden
    >
      {parts ? (
        MACRO_ORDER.map((macro) => (
          <i
            key={macro}
            data-macro={macro}
            data-none={parts[macro] < 0.02 || undefined}
            style={{ flexGrow: parts[macro] < 0.02 ? 0 : parts[macro] }}
          />
        ))
      ) : (
        <i style={{ flexGrow: 1 }} />
      )}
    </span>
  );
});

const PATHS: Record<Method, string> = {
  raw: 'M10 3.2c2.900 3.200 4.600 5.500 4.600 8.200a4.600 4.600 0 0 1-9.200 0c0-2.700 1.700-5 4.600-8.200Z',
  dry: 'M10 17V8.500M10 8.500C8 7.300 8 5 10 3c2 2 2 4.300 0 5.500ZM10 12.500c-2.600 0-4.100-1.300-4.400-3.800 2.500 0 4.100 1.300 4.400 3.800ZM10 12.500c2.600 0 4.100-1.300 4.400-3.800-2.500 0-4.100 1.300-4.400 3.800Z',
  grill:
    'M10 2.800c.6 2.800 4.800 4.400 4.800 9a4.800 4.800 0 0 1-9.600 0c0-1.600.6-2.800 1.600-3.800.2 1.200.8 1.800 1.600 2 .2-2.800.4-5 1.600-7.200ZM4 17.400h12',
  boil: 'M4.500 9.500h11v4a3 3 0 0 1-3 3h-5a3 3 0 0 1-3-3ZM2.500 11h2M15.500 11h2M7.500 7c-.8-1 .8-1.700 0-3M12.500 7c-.8-1 .8-1.700 0-3',
  oven: 'M5 3.500h10A1.500 1.500 0 0 1 16.500 5v10a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 15V5A1.500 1.500 0 0 1 5 3.500ZM3.500 7.500h13M6.500 10h7v3.800h-7ZM6.500 5.500h.01M9 5.500h.01',
  fry: 'M2.500 10.500h10.500v1a4 4 0 0 1-4 4h-2.500a4 4 0 0 1-4-4ZM13 11.500l5-2.200M5.200 7.500c-.8-1 .8-1.700 0-3M8.200 7.500c-.8-1 .8-1.700 0-3M11.200 7.500c-.8-1 .8-1.700 0-3',
  stew: 'M3.500 9h13c0 4-2 6.500-4.500 7H8c-2.500-.5-4.500-3-4.500-7ZM6 6.500C6.500 5 8 4 10 4s3.500 1 4 2.500',
  tin: 'M4 6.200C4 4.900 6.700 4 10 4s6 .9 6 2.200v7.600c0 1.300-2.700 2.200-6 2.200s-6-.9-6-2.200ZM4 6.200c0 1.300 2.700 2.200 6 2.200s6-.9 6-2.200',
};
/** How it was prepared, beside the word that says it. */
export const MethodIcon = ({ method }: { method: Method }) => (
  <svg
    className="gm-method"
    viewBox="0 0 20 20"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={PATHS[method]} />
  </svg>
);
