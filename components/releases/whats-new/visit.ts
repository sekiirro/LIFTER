/*
 * One visit: from the moment somebody opens the app until they have been away for half an hour. In one visit at most one
 * update opens by itself. Kept per person and per tab, so a second person on the same computer starts their own.
 */
const KEY = 'lifter:whats-new:visit';
export const AWAY = 30 * 60_000;
type Visit = { who: string; at: number; opened: boolean };

export function readVisit(who: string, now = Date.now()): Visit {
  try {
    const v = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? 'null',
    ) as Visit | null;
    if (v && v.who === who && now - v.at < AWAY) return v;
  } catch {}
  return { who, at: now, opened: false };
}
/** Still here; `opened` says that one has opened by itself in this visit. */
export function keepVisit(
  who: string,
  opened?: boolean,
  now = Date.now(),
): Visit {
  const v = { ...readVisit(who, now), at: now };
  if (opened) v.opened = true;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
  return v;
}

/** Pages where somebody is in the middle of something that must not be covered. */
const HOLD =
  /^\/(?:forms\/[^/]+|welcome|subscription-expired|account\/status)|\/(?:print|nutrition-print)$/;
export function busy(portal: string, path: string): boolean {
  if (portal === 'client' && HOLD.test(path)) return true;
  if (document.visibilityState === 'hidden') return true;
  const at = document.activeElement;
  if (
    at instanceof HTMLElement &&
    (at.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(at.tagName))
  )
    return true;
  return Boolean(
    document.querySelector(
      'dialog[open], [aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"], [role="menu"], [role="listbox"]',
    ),
  );
}
