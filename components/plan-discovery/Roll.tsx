'use client';

import NumberFlow from '@number-flow/react';
import { num } from './copy';
import { GLIDE } from './move';

/** A figure that turns to its new value at the pace of everything else on the page. The sign is a real minus. */
export function Roll({ value, sign }: { value: number; sign?: boolean }) {
  const v = Math.round(value);
  const prefix = sign && v ? (v > 0 ? '+' : '−') : undefined;
  // A picture of the page cannot copy the rolling digits, so the figure is also written on the element.
  return (
    <NumberFlow
      className="nt-roll"
      data-roll={`${prefix ?? ''}${num(Math.abs(v))}`}
      value={sign ? Math.abs(v) : v}
      prefix={prefix}
      locales="en-US"
      transformTiming={{ duration: 460, easing: GLIDE.easing }}
      opacityTiming={{ duration: 180, easing: 'ease-out' }}
    />
  );
}
