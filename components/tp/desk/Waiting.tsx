'use client';
/** The page before its first answer: the head in its place, the lines where they will stand. */
import { UtensilsCrossed } from 'lucide-react';
import { FOLLOW_MARK } from '../../wo/coaches/marks';
import { useSay } from './say';
import { Head } from './ui';

export function Waiting({ of }: { of: 'checkins' | 'food' }) {
  const { t } = useSay();
  return (
    <main className={`tdk ${of === 'food' ? 'tdk-f' : 'tdk-c'}`} aria-busy>
      {of === 'food' ? (
        <Head
          mark={<UtensilsCrossed size={28} strokeWidth={2.2} />}
          title={t('طلبات البدائل', 'Food requests')}
        />
      ) : (
        <Head mark={FOLLOW_MARK} title={t('المتابعات', 'Check-ins')} />
      )}
      <div className="tdk-bones tdk-rows" aria-hidden>
        {[34, 26, 40, 30, 37, 24, 33].map((w, i) => (
          <i key={i} style={{ inlineSize: `${w}%` }} />
        ))}
      </div>
    </main>
  );
}
