'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import { PendingExperience } from '../cp/pending/PendingExperience';
import {
  createStatusPoller,
  performApprovedStatusRedirect,
  type ClientStatusResult,
  type StatusPollRuntime,
} from './status-polling';
import {
  preflightClientHomeNavigation,
  refreshClientStatus,
} from '../../app/(client)/account/status/actions';

function browserRuntime(): StatusPollRuntime {
  return {
    visible: () => document.visibilityState === 'visible',
    online: () => navigator.onLine,
    setTimeout: (callback, delay) => window.setTimeout(callback, delay),
    clearTimeout: (timer) => window.clearTimeout(timer as number),
    listen: (listener) => {
      document.addEventListener('visibilitychange', listener);
      window.addEventListener('online', listener);
      window.addEventListener('offline', listener);
      window.addEventListener('focus', listener);
      return () => {
        document.removeEventListener('visibilitychange', listener);
        window.removeEventListener('online', listener);
        window.removeEventListener('offline', listener);
        window.removeEventListener('focus', listener);
      };
    },
  };
}

export function ClientStatus({
  initialStatus,
  locale,
  messages,
  header,
}: {
  initialStatus: ClientStatusResult;
  locale: Locale;
  messages: Messages;
  header?: ReactNode;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [refreshing, setRefreshing] = useState(false);
  const [redirectFailed, setRedirectFailed] = useState(false);
  const [automaticAttempts, setAutomaticAttempts] = useState(0);
  const currentStatus = useRef<ClientStatusResult>(initialStatus);
  const redirected = useRef(false);
  const poller = useRef<ReturnType<typeof createStatusPoller> | null>(null);

  useEffect(() => {
    const next = createStatusPoller({
      runtime: browserRuntime(),
      initialState:
        initialStatus.status === 'ok'
          ? initialStatus.approval_state
          : initialStatus.status,
      load: refreshClientStatus,
      onAttempt: setAutomaticAttempts,
      onBusy: setRefreshing,
      onResult: async (result) => {
        const previous = currentStatus.current;
        if (result.status !== 'unavailable') currentStatus.current = result;
        setStatus(result);
        if (
          redirected.current ||
          previous.status !== 'ok' ||
          previous.approval_state !== 'pending-approval' ||
          result.status !== 'ok' ||
          result.approval_state !== 'approved'
        )
          return;
        redirected.current = true;
        const outcome = await performApprovedStatusRedirect({
          preflight: preflightClientHomeNavigation,
          navigate: (destination) => router.replace(destination),
        });
        if (outcome === 'not_permitted') {
          const denied = { status: 'not_permitted' } as const;
          currentStatus.current = denied;
          setStatus(denied);
        } else if (outcome === 'fallback') {
          setRedirectFailed(true);
        }
      },
    });
    poller.current = next;
    next.start();
    return () => {
      next.stop();
      poller.current = null;
    };
  }, [initialStatus, router]);

  async function handleRefresh() {
    if (!poller.current || refreshing) return;
    setRefreshing(true);
    try {
      await poller.current.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  // P4-1: every state renders the Client Portal pending experience; polling,
  // redirect and fallback semantics above are unchanged.
  const view =
    status.status === 'workspace_suspended'
      ? 'workspace_suspended'
      : status.status !== 'ok'
        ? status.status
        : status.approval_state === 'pending-approval'
          ? 'pending'
          : status.approval_state === 'approved'
            ? 'approved'
            : 'rejected';
  return (
    <PendingExperience
      state={view}
      locale={locale}
      messages={messages}
      refreshing={refreshing}
      budgetReached={automaticAttempts === 12}
      redirectFailed={redirectFailed}
      onRefresh={handleRefresh}
      continueHref="/"
      header={header}
    />
  );
}
