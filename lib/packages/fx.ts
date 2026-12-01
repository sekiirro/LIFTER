import 'server-only';
import {
  buildFxRequestUrl,
  fxRequestWindow,
  isSettled,
  selectFxSnapshot,
  validateFxResponse,
  type FxCurrency,
  type FxSnapshot,
} from './fx-core';

export * from './fx-core';

export const FX_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_CHARS = 256 * 1024;
const MAX_TIMEOUT_MS = 15_000;

function clampTimeout(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return FX_TIMEOUT_MS;
  return Math.min(ms, MAX_TIMEOUT_MS);
}

/** Reads the body with a byte cap; null when the cap is exceeded. */
async function readCapped(response: Response): Promise<string | null> {
  const body = response.body;
  if (!body) {
    const text = await response.text();
    return text.length > MAX_RESPONSE_CHARS ? null : text;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_RESPONSE_CHARS) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export type FetchFxOptions = {
  transactionAt: string;
  currency: FxCurrency;
  existing?: FxSnapshot | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Injectable clock for the settle rule; defaults to the current time. */
  now?: Date;
};

/**
 * Resolves the immutable EGP snapshot for a line. EGP and an existing ready
 * snapshot make no network call. Every failure (network, timeout, HTTP error,
 * oversize or invalid body, no prior publication) returns `pending` so the
 * caller retries idempotently and excludes the line from converted totals.
 * Never throws.
 */
export async function fetchFxSnapshot(
  options: FetchFxOptions,
): Promise<FxSnapshot> {
  const { transactionAt, currency } = options;
  if (currency === 'EGP')
    return Object.freeze({
      status: 'ready',
      rate: '1',
      publicationDate: null,
      provider: null,
    });
  if (options.existing && options.existing.status === 'ready')
    return Object.freeze({ ...options.existing });
  if (currency !== 'USD' && currency !== 'SAR') return { status: 'pending' };
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    clampTimeout(options.timeoutMs),
  );
  try {
    const window = fxRequestWindow(transactionAt);
    const url = buildFxRequestUrl(currency, window);
    const response = await doFetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) return { status: 'pending' };
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_CHARS)
      return { status: 'pending' };
    const text = await readCapped(response);
    if (text === null) return { status: 'pending' };
    const publications = validateFxResponse(currency, JSON.parse(text), window);
    if (!isSettled(transactionAt, publications, options.now ?? new Date()))
      return { status: 'pending' };
    return selectFxSnapshot({ transactionAt, currency, publications });
  } catch {
    return { status: 'pending' };
  } finally {
    clearTimeout(timer);
  }
}
