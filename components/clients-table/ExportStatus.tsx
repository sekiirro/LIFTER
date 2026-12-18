'use client';

import { X } from 'lucide-react';
import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import { fill } from '../../lib/client-directory/table-copy';
import { triggerDownload, type ExportState } from './use-client-export';

/** Result of the last export: what opened / started downloading, what was skipped, and explicit user-gesture fallbacks. */
export function ExportStatus({
  state,
  copy,
  fmt,
  onDismiss,
}: {
  state: ExportState;
  copy: ClientsActionsCopy;
  fmt: (n: number) => string;
  onDismiss: () => void;
}) {
  if (state.phase === 'idle') return null;
  const lines: string[] = [];
  if (state.phase === 'working') lines.push(copy.export.working);
  else if (state.phase === 'failed') lines.push(copy.export.failed);
  else {
    const { summary } = state;
    if (state.opened > 0)
      lines.push(fill(copy.export.opened, { n: fmt(state.opened) }));
    if (state.downloaded > 0)
      lines.push(
        fill(
          summary.downloads.length > 1
            ? copy.export.downloadsReady
            : copy.export.downloaded,
          { n: fmt(state.downloaded) },
        ),
      );
    if (summary.noPublishedRevision > 0)
      lines.push(
        fill(copy.export.noRevision, { n: fmt(summary.noPublishedRevision) }),
      );
    if (summary.denied > 0)
      lines.push(fill(copy.export.denied, { n: fmt(summary.denied) }));
    if (summary.failedChunks > 0) lines.push(copy.export.failed);
    if (lines.length === 0) lines.push(copy.export.nothingToExport);
  }
  return (
    <div
      className="ct-export-status"
      role="status"
      aria-live="polite"
      data-testid="export-status"
      data-phase={state.phase}
    >
      <div className="ct-export-lines">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {state.phase === 'done' && state.blocked.length > 0 ? (
          <>
            <p>{fill(copy.export.blocked, { n: fmt(state.blocked.length) })}</p>
            <ul>
              {state.blocked.map((tab) => (
                <li key={tab.url}>
                  <a href={tab.url} target="_blank" rel="noreferrer">
                    {fill(copy.export.openTab, {
                      kind: copy.export.kind[tab.kind],
                    })}
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {state.phase === 'done' && state.summary.downloads.length > 1 ? (
          <ul className="ct-export-downloads">
            {state.summary.downloads.map((dl) => (
              <li key={dl.fileName}>
                <button
                  type="button"
                  className="ct-export-dl-btn"
                  onClick={() => triggerDownload(dl)}
                >
                  {fill(copy.export.downloadFile, { name: dl.fileName })}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {state.phase !== 'working' ? (
        <button
          type="button"
          className="ct-export-dismiss"
          onClick={onDismiss}
          aria-label={copy.export.dismiss}
        >
          <X aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
