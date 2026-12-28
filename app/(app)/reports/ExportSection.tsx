'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Button, buttonVariants } from '../../../components/ds/Button';
import { SegmentedControl } from '../../../components/ds/SegmentedControl';
import { AlertNotification } from '../../../components/ui/AlertNotification';
import { AnimatedBadge } from '../../../components/ui/AnimatedBadge';
import { LoadingButton } from '../../../components/ui/LoadingButton';
import { Select } from '../../../components/ui/Select';
import { Skeleton } from '../../../components/ui/States';
import type { Messages } from '../../../lib/i18n';
import {
  exportDownloadHref,
  generateExportIdempotencyKey,
  type ExportScope,
  type ExportStatus,
  type ExportViewState,
} from '../../../lib/exports/contract';
import { getClientExportStatus, requestClientExport } from './actions';

const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 30;

function statusMessageKey(status: ExportStatus): keyof Messages {
  switch (status) {
    case 'queued':
      return 'reports.export.status.queued';
    case 'running':
      return 'reports.export.status.running';
    case 'ready':
      return 'reports.export.status.ready';
    case 'failed':
      return 'reports.export.status.failed';
    case 'expired':
      return 'registration.expired';
  }
}

/** Presentational status region, exported so every state is unit-testable. */
export function ExportStatusPanel({
  status,
  jobId,
  messages: m,
  onRetry,
}: {
  status: ExportViewState;
  jobId: string | null;
  messages: Messages;
  onRetry: () => void;
}) {
  if (status === 'idle') return null;

  if (status === 'empty')
    return (
      <p
        role="status"
        className="m-0 text-subheadline text-label-secondary"
        data-no-data=""
      >
        {m['reports.export.empty']}
      </p>
    );

  if (status === 'error' || status === 'failed')
    return (
      <div role="alert" className="grid justify-items-start gap-3">
        <AlertNotification
          tone="error"
          title={m['reports.export.error']}
          dismissible={false}
        />
        <Button variant="gray" onClick={onRetry} data-testid="retry-button">
          {m['states.retry']}
        </Button>
      </div>
    );

  if (status === 'expired')
    return (
      <div className="flex flex-wrap items-center gap-3" aria-live="polite">
        <AnimatedBadge status="warning">
          {m['registration.expired']}
        </AnimatedBadge>
        <Button variant="gray" onClick={onRetry} data-testid="retry-button">
          {m['states.retry']}
        </Button>
      </div>
    );

  if (status === 'queued' || status === 'running')
    return (
      <div className="grid gap-3" aria-live="polite" aria-busy="true">
        <div>
          <AnimatedBadge status="loading" contentKey={status}>
            {m[statusMessageKey(status)]}
          </AnimatedBadge>
        </div>
        <div className="max-w-md">
          <Skeleton lines={2} />
        </div>
      </div>
    );

  // ready
  return (
    <div className="grid gap-3" aria-live="polite">
      <div>
        <AnimatedBadge status="success">
          {m['reports.export.status.ready']}
        </AnimatedBadge>
      </div>
      {jobId && (
        <a
          className={buttonVariants({
            variant: 'filled',
            size: 'lg',
            className: 'w-fit max-w-full',
          })}
          href={exportDownloadHref(jobId)}
          download
          data-testid="export-download"
        >
          <Download className="size-4" aria-hidden />
          {m['reports.export.download']}
        </a>
      )}
      <p className="m-0 text-footnote text-label-secondary">
        {m['reports.export.expiryNotice']}
      </p>
    </div>
  );
}

export function ExportSection({
  canExport,
  locale,
  workspaces,
  initialScope = 'all',
  workspaceId,
  messages: m,
}: {
  canExport: boolean;
  locale: 'ar' | 'en';
  workspaces: { id: string; name: string }[];
  initialScope?: 'all' | 'workspace';
  /** The workspace the page is about. Without one, and with several to choose from, none is preselected. */
  workspaceId?: string;
  messages: Messages;
}) {
  // PO-only surface. Non-PO callers render nothing: no section, no disclosure.
  if (!canExport) return null;
  return (
    <ExportSectionBody
      locale={locale}
      workspaces={workspaces}
      initialScope={initialScope}
      initialWorkspaceId={
        workspaces.find((w) => w.id === workspaceId)?.id ??
        (workspaces.length === 1 ? workspaces[0]!.id : '')
      }
      messages={m}
    />
  );
}

function ExportSectionBody({
  locale,
  workspaces,
  initialScope,
  initialWorkspaceId,
  messages: m,
}: {
  locale: 'ar' | 'en';
  workspaces: { id: string; name: string }[];
  initialScope: 'all' | 'workspace';
  initialWorkspaceId: string;
  messages: Messages;
}) {
  const scopeLegendId = useId();
  const [scopeKind, setScopeKind] = useState<'all' | 'workspace'>(initialScope);
  const [workspaceId, setWorkspaceId] = useState(initialWorkspaceId);
  const [status, setStatus] = useState<ExportViewState>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlightRef = useRef(false);
  const transportRetryKeyRef = useRef<string | null>(null);

  const onScopeKindChange = (kind: 'all' | 'workspace') => {
    if (kind !== scopeKind) {
      setScopeKind(kind);
      setStatus('idle');
      setJobId(null);
      transportRetryKeyRef.current = null;
    }
  };

  const onWorkspaceChange = (id: string) => {
    if (id !== workspaceId) {
      setWorkspaceId(id);
      setStatus('idle');
      setJobId(null);
      transportRetryKeyRef.current = null;
    }
  };

  const submit = useCallback(async () => {
    // A request already in flight owns its key: the guard makes a double-click
    // a no-op, so it never issues a second request with a different key.
    // A transport failure (rejection or client-side 'error' with no jobId) may
    // still have enqueued a job server-side, so its key is kept for the retry.
    // Terminal server states (failed/expired) are a new intent with a new key
    // and a new archive (S71-R29 / CR-030-03); S74-412-01.
    if (inFlightRef.current || pending) return;
    const key = transportRetryKeyRef.current ?? generateExportIdempotencyKey();
    transportRetryKeyRef.current = null;
    inFlightRef.current = true;
    setPending(true);

    const scope: ExportScope =
      scopeKind === 'all'
        ? { kind: 'all' }
        : { kind: 'workspace', workspaceId };

    try {
      const result = await requestClientExport(scope, key);
      setStatus(result.status);
      setJobId(result.jobId);
      if (result.status === 'error' && !result.jobId)
        transportRetryKeyRef.current = key;
    } catch {
      setStatus('error');
      transportRetryKeyRef.current = key;
    } finally {
      inFlightRef.current = false;
      setPending(false);
    }
  }, [pending, scopeKind, workspaceId]);

  const polling = status === 'queued' || status === 'running';
  useEffect(() => {
    if (!jobId || !polling) return;
    let attempts = 0;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      attempts += 1;
      try {
        const result = await getClientExportStatus(jobId);
        if (cancelled) return;
        setStatus(result.status);
        if (result.status !== 'queued' && result.status !== 'running')
          window.clearInterval(timer);
      } catch {
        if (!cancelled) {
          setStatus('error');
          window.clearInterval(timer);
        }
      }
      if (attempts >= MAX_POLLS) {
        window.clearInterval(timer);
        if (!cancelled) setStatus('error');
      }
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // A terminal status turns `polling` false and the cleanup clears the timer.
  }, [jobId, polling]);

  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  return (
    <section
      aria-labelledby="export-title"
      lang={locale}
      dir={dir}
      className="grid gap-1"
      data-report-section="export-title"
    >
      <p className="m-0 pb-3 text-footnote font-semibold uppercase tracking-wide text-label-secondary">
        {m['s93.rep.cat.data']}
      </p>
      <header className="grid gap-0.5 pb-2">
        <h2
          id="export-title"
          className="m-0 text-title-3 font-semibold text-label"
        >
          {m['reports.export.title']}
        </h2>
        <p className="m-0 text-subheadline text-label-secondary">
          {m['reports.export.description']}
        </p>
      </header>
      <div className="grid gap-4 border-t border-separator-opaque py-5">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-4">
          <div id={scopeLegendId} className="sr-only">
            {m['reports.export.scope.label']}
          </div>
          <div className="grid max-w-full gap-1.5">
            <span className="text-subheadline text-label-secondary">
              {m['reports.export.scope.label']}
            </span>
            <SegmentedControl
              aria-label={m['reports.export.scope.label']}
              value={scopeKind}
              onValueChange={onScopeKindChange}
              segments={[
                { value: 'all', label: m['reports.export.scope.all'] },
                {
                  value: 'workspace',
                  label: m['reports.export.scope.workspace'],
                },
              ]}
            />
          </div>
          {scopeKind === 'workspace' && (
            <div className="w-full min-w-[12rem] sm:w-60">
              <Select
                triggerClassName="[&>span]:min-w-0 [&>span]:truncate"
                label={m['packages.workspace']}
                closeLabel={m['auth.close']}
                dir={dir}
                value={workspaceId}
                onChange={onWorkspaceChange}
                disabled={workspaces.length === 0}
                data={workspaces.map((workspace) => ({
                  value: workspace.id,
                  label: workspace.name,
                }))}
              />
            </div>
          )}
          <div data-testid="export-action-slot">
            <LoadingButton
              onAction={submit}
              externalStatus={pending ? 'pending' : 'idle'}
              pendingLabel={m['button.loading']}
              disabled={pending || (scopeKind === 'workspace' && !workspaceId)}
            >
              {m['reports.export.action']}
            </LoadingButton>
          </div>
        </div>
        <p className="m-0 text-footnote font-semibold text-label">
          {m['reports.export.confirmScope']}
        </p>
        <p className="m-0 -mt-3 text-footnote text-label-secondary">
          {m['s93.rep.exportHint']}
        </p>
        <div aria-label={m['s93.rep.exportStatus']} role="group">
          <ExportStatusPanel
            status={status}
            jobId={jobId}
            messages={m}
            onRetry={submit}
          />
        </div>
      </div>
    </section>
  );
}
