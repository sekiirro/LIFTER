/*
 * What each sample page looked like when it was last captured, in the words the studio needs: which places it holds,
 * where they are, and its picture. The captures themselves are in captures.ts.
 */
import type { Bilingual, Portal } from '../../../lib/platform-owner/releases';
import type { Rect, Size } from '../../../lib/tours/engine';
import type { Part } from '../../../lib/tours/find';
import type { Census, Device, Known } from '../../../lib/tours/health';
import { homeOf, placeName } from '../../../lib/tours/places';
import { entryOf as entry } from './captures';

export const FRAME = {
  desktop: { width: 1280, height: 1000 },
  phone: { width: 390, height: 780 },
} as const;

export const slugOf = (portal: Portal, path: string) =>
  `${portal === 'workspace_owner' ? 'owner' : portal}-${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}`;

export type Look = { locale: 'en' | 'ar'; theme: 'light' | 'dark' };

/** The photograph of a page, or null for a page that was removed or never photographed. */
export const pictureOf = (
  portal: Portal,
  path: string,
  device: Device,
  look: Look,
  /** Looking further down, where the bar at the bottom of the window does not belong. */
  down = false,
) => {
  const e = entry(portal, path, device);
  return e
    ? `/platform-owner/tours/${slugOf(portal, path)}.${device}.${look.locale}.${look.theme}${down && e.bare ? '.bare' : ''}.webp?v=${e.v}`
    : null;
};

/** How tall the picture of a page is. */
export const heightOf = (
  portal: Portal,
  path: string,
  device: Device,
  locale: 'en' | 'ar',
) => entry(portal, path, device)?.h?.[locale] ?? FRAME[device].height;

export function placeRect(
  portal: Portal,
  path: string,
  device: Device,
  locale: 'en' | 'ar',
  anchor: string,
): Rect | null {
  const r = entry(portal, path, device)?.[locale]?.[anchor];
  if (!r) return null;
  const [x = 0, y = 0, width = 0, height = 0] = r;
  const tall = heightOf(portal, path, device, locale);
  const wide = FRAME[device].width;
  // Tables may be wider than the screen that scrolls them.
  return y >= tall
    ? null
    : {
        x,
        y,
        width: Math.min(width, wide - x),
        height: Math.min(height, tall - y),
      };
}

export const known: Known = (portal, path, device) => {
  const list = entry(portal, path, device)?.en;
  if (!list) return null;
  return Object.fromEntries(
    Object.entries(list).map(([name, r]) => [name, r ? (r[4] ?? 1) : 0]),
  ) as Census;
};

/** The same knowledge with some names gone or changed, for the redesign scene. */
export const knownWithout =
  (
    gone: Readonly<Record<string, readonly string[]>>,
    adds: Readonly<Record<string, Readonly<Record<string, string>>>>,
  ): Known =>
  (portal, path, device) => {
    const base = known(portal, path, device);
    if (!base || !gone[path]) return base;
    const next: Record<string, number> = {};
    for (const [name, n] of Object.entries(base)) {
      const now = adds[path]?.[name];
      if (now) next[now] = n;
      if (!gone[path].includes(name)) next[name] = n;
    }
    return next;
  };

/** The screen a portal's people use most, so a tour opens on it. */
export const homeDevice = (portal: Portal): Device => homeOf(portal);

/** What is written on a part, for one that has no name in its portal's file. */
export const writtenOn = (
  portal: Portal,
  path: string,
  anchor: string,
): Bilingual | null =>
  entry(portal, path, 'desktop')?.said?.[anchor] ??
  entry(portal, path, 'phone')?.said?.[anchor] ??
  null;

/** What a part of a page is called. */
export const partName = (
  portal: Portal,
  path: string,
  anchor: string,
  locale: 'en' | 'ar',
) => placeName(anchor, locale, writtenOn(portal, path, anchor)?.[locale]);

/** Everything a tour can point at on a page, where its photograph shows it. */
export const partsOf = (
  portal: Portal,
  path: string,
  device: Device,
  locale: 'en' | 'ar',
): Part[] =>
  Object.keys(entry(portal, path, device)?.[locale] ?? {}).flatMap((anchor) => {
    const rect = placeRect(portal, path, device, locale, anchor);
    return rect ? [{ anchor, rect }] : [];
  });

export type Mode = 'awake' | 'close' | 'play';
const MARGIN = 14;

/**
 * How big a page is inside a stage, and how it sits there when all of it is in view. The page asleep, the page awake
 * and the page being played share it, so going from one to the other moves nothing.
 */
export function viewOf(size: Size, device: Device, mode: Mode) {
  const { width, height } = size;
  if (!width || !height)
    return {
      W: FRAME[device].width,
      H: FRAME[device].height,
      whole: 1,
      x: 0,
      y: 0,
    };
  if (device === 'phone') {
    if (width <= 520) return { W: width, H: height, whole: 1, x: 0, y: 0 };
    const room = mode === 'play' ? 20 : MARGIN;
    const whole = Math.min(1, (height - room * 2) / FRAME.phone.height);
    const H =
      mode === 'play' && whole === 1
        ? Math.min(844, height - room * 2)
        : FRAME.phone.height;
    return {
      W: 390,
      H,
      whole,
      x: (width - 390 * whole) / 2,
      y: (height - H * whole) / 2,
    };
  }
  if (mode === 'play') {
    const W = Math.max(1024, width);
    const whole = width / W;
    return { W, H: height / whole, whole, x: 0, y: 0 };
  }
  const m = width <= 520 ? 0 : MARGIN;
  const whole = (width - m * 2) / FRAME.desktop.width;
  const H = Math.min(
    FRAME.desktop.height * 1.3,
    Math.max(720, (height - m * 2) / whole),
  );
  return { W: FRAME.desktop.width, H, whole, x: m, y: m };
}
