'use client';

import Image from 'next/image';
import { useReducedMotion } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import { Button } from '../ui/Button';
import buttonStyles from '../ui/Button.module.css';

export function PendingApprovalView({
  locale,
  messages: m,
  refreshing,
  automaticAttempts,
  onRefresh,
}: {
  locale: Locale;
  messages: Messages;
  refreshing: boolean;
  automaticAttempts: number;
  onRefresh: () => void;
}) {
  const reduce = useReducedMotion();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const artSrc = reduce
    ? '/assets/pending-approval-static.png'
    : '/assets/pending-approval.gif';

  return (
    <section
      data-lifter-brand=""
      dir={dir}
      aria-labelledby="client-status-state"
      className="flex min-h-[calc(100dvh-4rem)] w-full items-center justify-center bg-[var(--color-bg)] px-4 py-8 text-[var(--color-text)]"
    >
      <div className="mx-auto w-full max-w-2xl text-center">
        <h1
          id="client-status-state"
          className="text-balance text-3xl font-bold tracking-tight text-[var(--color-text)] sm:text-5xl"
        >
          {m['registrationApproval.statusPending']}
        </h1>

        <div
          aria-hidden="true"
          className="mx-auto mt-6 flex h-[250px] w-full max-w-xl items-center justify-center overflow-hidden rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface-secondary)] sm:h-[340px]"
        >
          <Image
            src={artSrc}
            alt=""
            width={576}
            height={340}
            unoptimized
            className="h-full w-full object-contain"
          />
        </div>

        <div className="mt-6 space-y-4">
          <h2 className="text-balance text-xl font-semibold text-[var(--color-text)] sm:text-2xl">
            {m['registrationApproval.clientStatus']}
          </h2>
          <p className="text-pretty mx-auto w-full max-w-md text-center text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
            {m['registrationApproval.statusPendingDetail']}
          </p>

          <p
            className={buttonStyles.srOnly}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {refreshing
              ? m['registrationApproval.statusRefreshing']
              : m['registrationApproval.statusPending']}
          </p>

          {automaticAttempts === 12 && (
            <p className="text-xs text-[var(--color-text-muted)]">
              {m['registrationApproval.statusBudgetReached']}
            </p>
          )}

          <div className="pt-2">
            <Button
              type="button"
              variant="primary"
              onClick={onRefresh}
              loading={refreshing}
              loadingLabel={m['registrationApproval.statusRefreshing']}
              disabled={refreshing}
            >
              <RefreshCw
                className={`size-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{m['registrationApproval.statusRefresh']}</span>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
