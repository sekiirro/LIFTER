'use client';

/** Shown before it is known whose page it is: the shell around it tells. Only the Platform Owner has these two pages. */
import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useShellCopy } from '../../shell/wo/hooks';
import { useDeckContext } from '../deck/context';
import './cx.css';
import './tide.css';

const Bone = ({ w, h, r }: { w: number | string; h: number; r?: number }) => (
  <i
    aria-hidden
    className="cx-sk"
    style={{
      display: 'block',
      inlineSize: w,
      maxInlineSize: '100%',
      blockSize: h,
      borderRadius: r,
    }}
  />
);
export function ListWaiting({ others }: { others: ReactNode }) {
  const { locale } = useShellCopy();
  if (!useDeckContext()) return others;
  return (
    <main className="cx cx-list" aria-busy="true">
      <header className="cx-title">
        <Bone w={44} h={44} r={14} />
        <div>
          <h1>{locale === 'ar' ? 'العملاء' : 'Clients'}</h1>
          <Bone w={180} h={16} r={8} />
        </div>
      </header>
      <div className="cx-wait">
        <Bone w="100%" h={48} r={16} />
        {Array.from({ length: 9 }, (_, i) => (
          <Bone key={i} w="100%" h={72} r={16} />
        ))}
      </div>
    </main>
  );
}
export function FileWaiting({ others }: { others: ReactNode }) {
  const { s } = useShellCopy(),
    tab = useSearchParams().get('tab');
  if (!useDeckContext() || tab === 'nutrition' || tab === 'workout')
    return others;
  return (
    <main className="cx" aria-busy="true" aria-label={s.loadingPage}>
      <div className="cx-wait" data-file>
        <Bone w={96} h={28} r={14} />
        <Bone w={320} h={64} r={20} />
        <Bone w={460} h={40} r={20} />
        <Bone w="100%" h={420} r={28} />
        <Bone w="100%" h={220} r={28} />
      </div>
    </main>
  );
}
