'use client';

import Link from 'next/link';
import { UserRoundCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { animate } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import type { Locale } from '../../../../lib/design/preferences';
import { Surface } from '../../../../components/ui/Surface';
import {
  PublishButton,
  type PublishButtonCopy,
  type PublishStatus,
} from './PublishButton';

export type ApprovalActionState =
  'unavailable' | 'loading' | 'success' | 'failure';

export type ApprovalsCardCopy = PublishButtonCopy & {
  zeroPending: string;
  countUnavailable: string;
  approvalCount: string;
  actionUnavailable: string;
  actionLoading: string;
  actionSuccess: string;
  actionFailure: string;
};

function AnimatedCount({ count, locale }: { count: number; locale: Locale }) {
  const metricRef = useRef<HTMLParagraphElement>(null);
  const announcementRef = useRef<HTMLSpanElement>(null);
  const reduceMotion = useShouldReduceMotion();
  const formattedCount = count.toLocaleString(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
  );

  useEffect(() => {
    const node = metricRef.current;
    if (!node) return;
    if (announcementRef.current) announcementRef.current.textContent = '';
    if (reduceMotion) {
      node.textContent = formattedCount;
      if (announcementRef.current)
        announcementRef.current.textContent = formattedCount;
      return;
    }
    node.textContent = '0';
    const controls = animate(0, count, {
      duration: 1.5,
      ease: 'easeOut',
      onUpdate(value) {
        node.textContent = Math.round(value).toLocaleString(
          locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
        );
      },
      onComplete() {
        if (announcementRef.current)
          announcementRef.current.textContent = formattedCount;
      },
    });
    return () => controls.stop();
  }, [count, formattedCount, locale, reduceMotion]);

  return (
    <>
      <p
        ref={metricRef}
        aria-hidden="true"
        className="text-5xl font-bold tracking-tighter md:text-6xl stat-value type-kpi-value m-0"
      >
        0
      </p>
      <span
        ref={announcementRef}
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      ></span>
    </>
  );
}
export function ApprovalsCard({
  count,
  href,
  locale,
  copy,
  actionState = 'unavailable',
}: {
  count: number | null;
  href: string;
  locale: Locale;
  copy: ApprovalsCardCopy;
  actionState?: ApprovalActionState;
}) {
  const titleId = 'home-pending-approvals';
  const statusCopy =
    actionState === 'loading'
      ? copy.actionLoading
      : actionState === 'success'
        ? copy.actionSuccess
        : actionState === 'failure'
          ? copy.actionFailure
          : copy.actionUnavailable;
  const actionButtonCopy: PublishButtonCopy = {
    approveAll: copy.approveAll,
    confirm: copy.confirm,
    publishing: copy.publishing,
    published: copy.published,
    failed: copy.failed,
    holdInstruction: copy.holdInstruction,
  };
  const buttonStatus: PublishStatus =
    actionState === 'loading'
      ? 'loading'
      : actionState === 'success'
        ? 'success'
        : actionState === 'failure'
          ? 'failure'
          : 'idle';

  return (
    <Surface
      as="section"
      className="flex min-w-0 w-full flex-col gap-4 p-4 text-card-foreground sm:p-6"
      aria-labelledby={titleId}
    >
      <Link
        href={href}
        className="flex flex-col gap-4 rounded-[inherit] text-inherit no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        aria-label={`${copy.approvalCount}: ${count === null ? copy.countUnavailable : count.toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US')}`}
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <UserRoundCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2
            id={titleId}
            className="text-lg font-medium text-foreground type-card-title m-0 leading-6"
          >
            {copy.approvalCount}
          </h2>
        </div>

        {count === null ? (
          <p className="text-base text-muted-foreground type-body m-0 leading-6">
            {copy.countUnavailable}
          </p>
        ) : (
          <>
            <div className="flex items-baseline gap-1">
              <AnimatedCount count={count} locale={locale} />
            </div>
          </>
        )}
      </Link>

      {count === null ? null : count === 0 ? (
        <p className="text-base text-muted-foreground type-body m-0 min-h-11 leading-6">
          {copy.zeroPending}
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-2">
          <PublishButton
            copy={actionButtonCopy}
            describedBy="home-approve-all-explanation"
            disabled
            className="w-full"
            status={buttonStatus}
          />
          {statusCopy ? (
            <>
              <p
                id="home-approve-all-explanation"
                className="type-body m-0 leading-6 text-muted-foreground"
              >
                {statusCopy}
              </p>
              <span
                className="sr-only"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {statusCopy}
              </span>
            </>
          ) : null}
        </div>
      )}
    </Surface>
  );
}
