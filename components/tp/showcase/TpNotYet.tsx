'use client';
import { Construction } from 'lucide-react';
import { useShellCopy } from '../../shell/wo/hooks';

export function TpNotYet() {
  const { locale } = useShellCopy();
  return (
    <div className="tp-today">
      <div className="tp-empty">
        <Construction size={26} aria-hidden />
        <p className="m-0">
          {locale === 'ar'
            ? 'المعاينة دي لسه بتتعمل.'
            : 'This preview is still being built.'}
        </p>
      </div>
    </div>
  );
}
