'use client';

/*
 * P04c unified Export (CT-EXP-ORT-1): one runner for the row Actions menu and the selection bar. The server action returns only
 * the newest root's highest published revision (never drafts) and re-authorises every client; this hook chunks the request
 * (<= 50 clients), opens the authorised print tabs, starts the Excel downloads and reports what was skipped.
 */
import { useCallback, useRef, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { exportSelectedClientsAction } from '../../app/(app)/clients/actions';
import {
  EMPTY_SUMMARY,
  chunkIds,
  isSafePrintUrl,
  mergeExportResult,
  type ExportFormat,
  type ExportKind,
  type ExportSummary,
} from '../../lib/client-directory/export-client';

export type ExportState =
  | { phase: 'idle' }
  | { phase: 'working' }
  | { phase: 'failed' }
  | {
      phase: 'done';
      summary: ExportSummary;
      opened: number;
      downloaded: number;
      blocked: ExportSummary['pdfTabs'];
    };

function base64ToBlob(base64: string, type: string): Blob {
  const bytes = atob(base64);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) out[i] = bytes.charCodeAt(i);
  return new Blob([out], { type });
}

export function triggerDownload(download: ExportSummary['downloads'][number]) {
  const url = URL.createObjectURL(
    base64ToBlob(download.contentBase64, download.contentType),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = download.fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function useClientExport({
  workspaceId,
  locale,
  resolveWorkspaceId,
}: {
  workspaceId: string | null;
  locale: Locale;
  resolveWorkspaceId?: (clientId: string) => string | undefined;
}) {
  const [state, setState] = useState<ExportState>({ phase: 'idle' });
  const running = useRef(false);

  const run = useCallback(
    async (
      clientIds: readonly string[],
      kind: ExportKind,
      format: ExportFormat,
    ) => {
      if (running.current || clientIds.length === 0) return;
      const byWorkspace = new Map<string, string[]>();
      for (const id of clientIds) {
        const wsId = workspaceId ?? resolveWorkspaceId?.(id);
        if (!wsId) continue;
        const list = byWorkspace.get(wsId);
        if (list) list.push(id);
        else byWorkspace.set(wsId, [id]);
      }
      if (byWorkspace.size === 0) return;
      running.current = true;
      setState({ phase: 'working' });
      try {
        let summary: ExportSummary = EMPTY_SUMMARY;
        for (const [wsId, wsClientIds] of byWorkspace) {
          for (const ids of chunkIds(wsClientIds)) {
            const result = await exportSelectedClientsAction({
              workspaceId: wsId,
              clientIds: ids,
              kind,
              format,
              locale,
            });
            summary = mergeExportResult(summary, result);
          }
        }
        const blocked: ExportSummary['pdfTabs'] = [];
        let opened = 0;
        for (const tab of summary.pdfTabs) {
          const handle = isSafePrintUrl(tab.url)
            ? window.open(tab.url, '_blank')
            : null;
          if (handle) opened += 1;
          else blocked.push(tab);
        }
        for (const download of summary.downloads) triggerDownload(download);
        if (
          summary.failedChunks > 0 &&
          summary.pdfTabs.length + summary.downloads.length === 0
        )
          setState({ phase: 'failed' });
        else
          setState({
            phase: 'done',
            summary,
            opened,
            downloaded: summary.downloads.length,
            blocked,
          });
      } catch {
        setState({ phase: 'failed' });
      } finally {
        running.current = false;
      }
    },
    [locale, resolveWorkspaceId, workspaceId],
  );

  const dismiss = useCallback(() => setState({ phase: 'idle' }), []);
  return { state, run, dismiss };
}
