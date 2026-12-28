'use client';
/* Today states: page-specific skeleton (mirrors the real layout) and unavailable states. */
import { AlertCircle, Building2, RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useShellCopy } from '../../shell/wo/hooks';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import './today.css';

export function TodaySkeleton() {
  const { locale } = useShellCopy();
  const t = tpCopy(locale);
  return (
    <main className="tp-today" aria-busy="true" aria-label={t.today}>
      <div className="grid gap-2">
        <span className="tp-skel h-4 w-40 rounded" />
        <span className="tp-skel h-9 w-72 rounded-lg" />
        <span className="tp-skel h-5 w-56 rounded" />
      </div>
      <div className="tp-horizon">
        <span className="tp-skel h-5 w-32 rounded" />
        <div className="tp-horizon-track">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="tp-day tp-skel" />
          ))}
        </div>
      </div>
      <div className="tp-today-grid">
        <div className="grid gap-3">
          <span className="tp-skel h-5 w-28 rounded" />
          <div className="tp-rows">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="tp-row">
                <span className="tp-skel size-[34px] rounded-[10px]" />
                <span className="grid gap-1.5">
                  <span className="tp-skel h-4 w-44 rounded" />
                  <span className="tp-skel h-3.5 w-32 rounded" />
                </span>
                <span className="tp-skel h-4 w-16 rounded" />
                <span className="tp-skel h-8 w-20 rounded-full" />
              </span>
            ))}
          </div>
        </div>
        <div className="tp-rail">
          <span className="tp-card tp-skel h-48" />
          <span className="tp-card tp-skel h-40" />
        </div>
      </div>
    </main>
  );
}

export function TodayUnavailable({
  reason,
}: {
  reason: 'noWorkspace' | 'revoked' | 'error';
}) {
  const { locale } = useShellCopy();
  const t = tpCopy(locale);
  const router = useRouter();
  const text =
    reason === 'noWorkspace'
      ? t.noWorkspace
      : reason === 'revoked'
        ? t.revoked
        : t.partial;
  return (
    <main className="tp-today">
      <div className="tp-empty" role={reason === 'error' ? 'alert' : undefined}>
        {reason === 'error' ? (
          <AlertCircle size={26} aria-hidden />
        ) : (
          <Building2 size={26} aria-hidden />
        )}
        <p className="m-0">{text}</p>
        {reason === 'error' ? (
          <button
            type="button"
            className="tp-btn-secondary"
            onClick={() => router.refresh()}
          >
            <RotateCw size={14} aria-hidden />
            {t.retry}
          </button>
        ) : null}
      </div>
    </main>
  );
}
