import {
  buildFxRequestUrl,
  fxRequestWindow,
  isSettled,
  selectFxSnapshot,
  validateFxResponse,
  type FxCurrency,
  type FxProviderKey,
  type FxPublication,
  type FxRequestWindow,
} from '../../../lib/packages/fx-core';
import type { Rpc } from './drain';

export const FX_RESOLVER_BATCH_SIZE = 100;
const FX_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_CHARS = 256 * 1024;

export type PendingFxSnapshot = {
  workspace_id: string;
  payment_event_id: string;
  source_currency: Exclude<FxCurrency, 'EGP'>;
  transaction_at: string;
  provider_key: FxProviderKey;
};

type FxBatch = {
  currency: Exclude<FxCurrency, 'EGP'>;
  provider: FxProviderKey;
  window: FxRequestWindow;
  rows: PendingFxSnapshot[];
};

/** The minute-zero UTC slot is the one deterministic run window each hour. */
export function shouldRunFxSnapshotResolverAt(now: Date): boolean {
  return now.getUTCMinutes() === 0;
}

function readPendingBatch(value: unknown): PendingFxSnapshot[] {
  if (!Array.isArray(value) || value.length > FX_RESOLVER_BATCH_SIZE)
    throw new Error('fx_snapshot_invalid_batch');
  const seen = new Set<string>();
  const rows: PendingFxSnapshot[] = [];
  for (const row of value) {
    if (
      typeof row !== 'object' ||
      row === null ||
      Array.isArray(row) ||
      !('workspace_id' in row) ||
      typeof row.workspace_id !== 'string' ||
      !('payment_event_id' in row) ||
      typeof row.payment_event_id !== 'string' ||
      !('source_currency' in row) ||
      (row.source_currency !== 'USD' && row.source_currency !== 'SAR') ||
      !('transaction_at' in row) ||
      typeof row.transaction_at !== 'string' ||
      !('provider_key' in row) ||
      (row.provider_key !== 'CBE' && row.provider_key !== 'SAMA')
    )
      throw new Error('fx_snapshot_invalid_row');
    const expectedProvider = row.source_currency === 'USD' ? 'CBE' : 'SAMA';
    if (row.provider_key !== expectedProvider)
      throw new Error('fx_snapshot_invalid_provider');
    const key = `${row.workspace_id}:${row.payment_event_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row as PendingFxSnapshot);
  }
  return rows;
}

function batchKey(provider: FxProviderKey, window: FxRequestWindow): string {
  return `${provider}:${window.from}:${window.to}`;
}

function groupPendingRows(rows: PendingFxSnapshot[]): FxBatch[] {
  const groups = new Map<string, FxBatch>();
  for (const row of rows) {
    const window = fxRequestWindow(row.transaction_at);
    const key = batchKey(row.provider_key, window);
    const current = groups.get(key);
    if (current) current.rows.push(row);
    else
      groups.set(key, {
        currency: row.source_currency,
        provider: row.provider_key,
        window,
        rows: [row],
      });
  }
  return [...groups.values()];
}

async function readCapped(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_CHARS)
    throw new Error('fx_response_too_large');
  if (!response.body) {
    const text = await response.text();
    if (text.length > MAX_RESPONSE_CHARS)
      throw new Error('fx_response_too_large');
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_RESPONSE_CHARS) {
      await reader.cancel().catch(() => undefined);
      throw new Error('fx_response_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function fetchPublications(
  batch: FxBatch,
  fetchImpl: typeof fetch,
): Promise<FxPublication[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
  try {
    const response = await fetchImpl(
      buildFxRequestUrl(batch.currency, batch.window),
      {
        method: 'GET',
        headers: { accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(`fx_http_${response.status}`);
    return validateFxResponse(
      batch.currency,
      JSON.parse(await readCapped(response)),
      batch.window,
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveFxSnapshots(options: {
  rpc: Rpc;
  fetchImpl?: typeof fetch;
  now?: Date;
  logError?: (
    event: string,
    provider: FxProviderKey,
    from: string,
    to: string,
  ) => void;
}): Promise<{ batch: number; ready: number; pending: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const logError =
    options.logError ??
    ((event, provider, from, to) => console.error(event, provider, from, to));
  const raw = await options.rpc('list_pending_package_reporting_fx_snapshots', {
    p_limit: FX_RESOLVER_BATCH_SIZE,
  });
  const rows = readPendingBatch(raw);
  const result = { batch: rows.length, ready: 0, pending: 0 };

  for (const batch of groupPendingRows(rows)) {
    let publications: FxPublication[];
    try {
      publications = await fetchPublications(batch, fetchImpl);
    } catch {
      result.pending += batch.rows.length;
      logError(
        'fx_snapshot_provider_failed',
        batch.provider,
        batch.window.from,
        batch.window.to,
      );
      continue;
    }

    for (const row of batch.rows) {
      if (!isSettled(row.transaction_at, publications, now)) {
        result.pending += 1;
        continue;
      }
      const snapshot = selectFxSnapshot({
        transactionAt: row.transaction_at,
        currency: row.source_currency,
        publications,
      });
      if (
        snapshot.status !== 'ready' ||
        snapshot.provider === null ||
        snapshot.provider === 'TYPED' ||
        snapshot.publicationDate === null
      ) {
        result.pending += 1;
        continue;
      }
      try {
        const saved = await options.rpc('save_package_reporting_fx_snapshot', {
          p_workspace_id: row.workspace_id,
          p_payment_event_id: row.payment_event_id,
          p_status: 'ready',
          p_provider_key: snapshot.provider,
          p_rate: snapshot.rate,
          p_publication_date: snapshot.publicationDate,
        });
        if (
          typeof saved === 'object' &&
          saved !== null &&
          'status' in saved &&
          saved.status === 'ready'
        )
          result.ready += 1;
        else result.pending += 1;
      } catch {
        result.pending += 1;
        logError(
          'fx_snapshot_save_failed',
          batch.provider,
          batch.window.from,
          batch.window.to,
        );
      }
    }
  }
  return result;
}
