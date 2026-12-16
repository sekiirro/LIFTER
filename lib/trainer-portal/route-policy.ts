/**
 * Trainer route policy (Decisions B and C). UI-side closure only: the backend capability for
 * registration links still includes trainers (TP-BG-04, release-blocking) and payment hardening is
 * tracked as TP-BG-05. Renewal confirmation lives in Client Details → Subscription (Decision E).
 */
const CLOSED_PREFIXES = ['/registration-links', '/payments'] as const;

export function isTrainerClosedRoute(pathname: string): boolean {
  const path = (pathname.split(/[?#]/)[0] ?? '/').replace(/\/+$/, '') || '/';
  return CLOSED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
