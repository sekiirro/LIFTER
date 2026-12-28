/** How the studio and the preview frame talk. Same origin only, and never anything a client typed. */
export const RUN_KEY = 'fs-run';
export type RunMessage = {
  from: 'fs-run';
  say: 'ready' | 'sent' | 'again' | 'close';
};
export function runMessage(
  e: MessageEvent,
  source?: Window | null,
): RunMessage | null {
  if (
    e.origin !== window.location.origin ||
    (source !== undefined && e.source !== source)
  )
    return null;
  const m = e.data as Partial<RunMessage> | null;
  return m && typeof m === 'object' && m.from === 'fs-run'
    ? (m as RunMessage)
    : null;
}
