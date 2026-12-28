/*
 * The parts of LIFTER a product tour can point at, in words people use (PC-TOUR-1), from every portal's own file in
 * `lib/tours/portals/`.
 *
 * The key is the element's stable `data-tour` name. A name that is not listed there can still be explained; it is
 * called by what is written on it and can never be a "press this" step.
 */
import type { Bilingual, Portal, Tour } from '../platform-owner/releases';
import { EVERY_PORTAL, PORTAL_TOURS, type Place } from './portals';

export type { Place, Press } from './portals';

/** A page may hold a part of another portal's file: trainers and owners share the clients table. */
export const PLACES: Readonly<Record<string, Place>> = Object.assign(
  {},
  ...EVERY_PORTAL.map((p) => p.places),
) as Record<string, Place>;

/** Names whose job another part does now. Offered as a likely match, never applied by themselves. */
export const MOVED: Readonly<Record<string, string>> = Object.assign(
  {},
  ...EVERY_PORTAL.map((p) => p.replaced),
) as Record<string, string>;

const RENAMED = Object.assign(
  {},
  ...EVERY_PORTAL.map((p) => p.renamed),
) as Record<string, string>;

/** What a part is called today. A redesign that gave the same part a new name says so in its portal's file. */
export function nameNow(
  anchor: string,
  renamed: Readonly<Record<string, string>> = RENAMED,
): string {
  let now = anchor;
  // Renamed more than once is followed to the end; a circle ends where it began.
  for (let i = 0; i < 8 && renamed[now] && renamed[now] !== anchor; i++)
    now = renamed[now]!;
  return now;
}

/** The same tour with every part under its name of today. The very same object when nothing was renamed. */
export function upToDate<T extends Tour>(
  tour: T,
  renamed: Readonly<Record<string, string>> = RENAMED,
): T {
  if (
    !tour.steps.some((s) => s.anchor && nameNow(s.anchor, renamed) !== s.anchor)
  )
    return tour;
  return {
    ...tour,
    steps: tour.steps.map((s) =>
      s.anchor ? { ...s, anchor: nameNow(s.anchor, renamed) } : s,
    ),
  };
}

/** What a place is called; an unlisted one is called by the words on it, or by a plain description. */
export function placeName(
  anchor: string,
  locale: 'en' | 'ar',
  written?: string | null,
): string {
  const known = PLACES[anchor];
  if (known) return known.name[locale];
  const words = written?.replace(/\s+/g, ' ').trim();
  if (words) return words.length > 40 ? `${words.slice(0, 38)}…` : words;
  const plain = anchor.replace(/^(tp|wo|cp|sales|po)-/, '').replace(/-/g, ' ');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** May a step wait for the person to press this? Only what is on the allow-list. */
export const canPress = (anchor: string | null): boolean =>
  anchor !== null && PLACES[anchor]?.press !== undefined;

/** The page a press leads to, when it leads to one. */
export function pressLeadsTo(anchor: string | null): string | null {
  const press = anchor ? PLACES[anchor]?.press : undefined;
  return press && press !== 'here' ? press.to : null;
}

/* A control whose words promise a change of real data. Used only to explain; the allow-list is what protects. */
const CHANGES_EN =
  /\b(delete|remove|decline|reject|approve|accept|pay|record|refund|send|submit|save|publish|confirm|cancel|archive|suspend|freeze|sign ?out|log ?out|mark|add|create|edit|upload|invite|assign|renew|turn (?:on|off))\b|^new\b/i;
const CHANGES_AR =
  /(امسح|احذف|شيل|ارفض|وافق|اقبل|ادفع|سجّل|سجل|رجّع|ابعت|احفظ|انشر|أكّد|اكد|الغي|أرشف|وقّف|جمّد|اخرج|تسجيل الخروج|راجعت|ضيف|أضف|^جديد|عدّل|ارفع|جدّد|اقفل)/;

export function changesData(el: Element): boolean {
  const control = el.closest(
    'button, a, [role="button"], input, select, textarea, summary',
  );
  if (!control) return false;
  if (control.matches('input, select, textarea')) return false;
  if (
    control.matches(
      '[type="submit"], [data-variant="danger"], [data-tone="destructive"]',
    )
  )
    return true;
  return [control.getAttribute('aria-label'), control.textContent].some(
    (words) => {
      const said = (words ?? '').trim();
      return CHANGES_EN.test(said) || CHANGES_AR.test(said);
    },
  );
}

export const PORTAL_NAMES = Object.fromEntries(
  EVERY_PORTAL.map((p) => [p.portal, p.name]),
) as Readonly<Record<Portal, Bilingual>>;

/** The screen a portal's people use most. */
export const homeOf = (portal: Portal) => PORTAL_TOURS[portal].home;
