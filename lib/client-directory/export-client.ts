/**
 * S91 P04c client-side helpers for the unified Export (CT-EXP-ORT-1) and the row Actions links. Pure: no React, no I/O.
 * The server action (`exportSelectedClientsAction`) accepts at most 50 clients per call and only ever returns the newest
 * root's highest published revision, so this module only chunks, merges and classifies what comes back.
 */
import type { ClientBulkExportItem } from './bulk-export';

export type ExportKind = 'workout' | 'nutrition' | 'both';
export type ExportFormat = 'pdf' | 'excel' | 'both';
export const EXPORT_KINDS: readonly ExportKind[] = [
  'workout',
  'nutrition',
  'both',
];
export const EXPORT_FORMATS: readonly ExportFormat[] = ['pdf', 'excel', 'both'];
export const EXPORT_CHUNK = 50;

export function chunkIds<T>(ids: readonly T[], size = EXPORT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

export type ExportSummary = {
  pdfTabs: { url: string; kind: 'workout' | 'nutrition'; clientId: string }[];
  downloads: {
    fileName: string;
    contentType: string;
    contentBase64: string;
  }[];
  noPublishedRevision: number;
  denied: number;
  /** Chunks the server could not answer (unavailable / invalid / not permitted). */
  failedChunks: number;
};

export const EMPTY_SUMMARY: ExportSummary = {
  pdfTabs: [],
  downloads: [],
  noPublishedRevision: 0,
  denied: 0,
  failedChunks: 0,
};

/** Fold one server answer into the running summary. Drafts never reach here: the server returns published revisions only. */
export function mergeExportResult(
  summary: ExportSummary,
  result:
    { status: 'ok'; results: ClientBulkExportItem[] } | { status: string },
): ExportSummary {
  if (result.status !== 'ok' || !('results' in result))
    return { ...summary, failedChunks: summary.failedChunks + 1 };
  const next: ExportSummary = {
    ...summary,
    pdfTabs: [...summary.pdfTabs],
    downloads: [...summary.downloads],
  };
  for (const item of result.results) {
    if (item.outcome === 'no_published_revision') next.noPublishedRevision += 1;
    if (item.outcome === 'denied') next.denied += 1;
    // A "success" item may still carry only the formats that worked; always collect what is present.
    if (item.printTabUrl)
      next.pdfTabs.push({
        url: item.printTabUrl,
        kind: item.kind,
        clientId: item.clientId,
      });
    if (item.excelDownloadHandle) next.downloads.push(item.excelDownloadHandle);
  }
  return next;
}

/** Print tabs must stay same-origin relative paths produced by the server (defence in depth before window.open). */
export function isSafePrintUrl(url: string): boolean {
  return /^\/(workouts|nutrition)\/print\?/.test(url);
}

export type RowActionTarget =
  'overview' | 'nutrition' | 'workout' | 'notes' | 'checkins';

const TAB: Record<Exclude<RowActionTarget, 'overview'>, string> = {
  nutrition: 'nutrition',
  workout: 'workout',
  notes: 'notes',
  // P05 Client Details deep link for Check-ins (S92 handoff).
  checkins: 'checkins',
};

export function rowActionHref(
  clientId: string,
  target: RowActionTarget,
): string {
  const base = `/clients/${encodeURIComponent(clientId)}`;
  return target === 'overview' ? base : `${base}?tab=${TAB[target]}`;
}
