'use client';
import NumberFlow from '@number-flow/react';
import {
  createContext,
  useContext,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { Event } from './model';
import { story, type Lang } from './words';

export const LangCtx = createContext<Lang>('ar');
/** The words, in both languages, said where they are used. */
export const useLang = () => {
  const l = useContext(LangCtx);
  return { l, t: (ar: string, en: string) => (l === 'ar' ? ar : en) };
};
export const Num = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="fin-num">
    {children}
  </bdi>
);

/** Digits that changed roll once, as long as everything else that travels. */
const ROLL = {
  duration: 420,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;
export const Flow = (p: ComponentProps<typeof NumberFlow>) => (
  <NumberFlow
    locales="en-US"
    transformTiming={ROLL}
    spinTiming={ROLL}
    opacityTiming={{ duration: 200, easing: 'ease-out' }}
    {...p}
  />
);

/** A signed total of halves. Digits roll when the same total changes; another month brings its own. */
export function Points({ h, className }: { h: number; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      <Flow
        value={Math.abs(h) / 2}
        prefix={h > 0 ? '+' : h < 0 ? '−' : ''}
        format={{ maximumFractionDigits: 1 }}
        willChange
      />
    </bdi>
  );
}

/** A name or a sentence keeps its own script and direction. */
export const Own = ({ children }: { children: string }) => (
  <bdi
    className="fin-own"
    data-ar={/[\u0600-\u06ff]/.test(children) || undefined}
  >
    {children}
  </bdi>
);

export function Story({ e }: { e: Event }) {
  const { l } = useLang();
  const {
    say: [a, c, b],
  } = story(e, l);
  return (
    <>
      {a}
      {c ? <Own>{c}</Own> : null}
      {b}
    </>
  );
}
