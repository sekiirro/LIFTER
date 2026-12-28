/*
 * Pages a tour can visit, per portal (P10-4). `path` is the real app route the runtime uses;
 * `preview` is the synthetic showcase page the studio loads for picking and previewing
 * (never real client data). Each portal keeps its own list in `lib/tours/portals/`.
 */
import { EVERY_PORTAL } from '../tours/portals';
import type { Bilingual, Portal } from './releases';

export type TourPage = {
  portal: Portal;
  path: string;
  preview: string | null;
  name: Bilingual;
};

export const TOUR_PAGES: readonly TourPage[] = EVERY_PORTAL.flatMap(
  ({ portal, pages }) =>
    pages.map(({ path, preview, name }) => ({ portal, path, preview, name })),
);

/** Names each page promises to keep, by portal and real route. Everything a page holds is in its captures. */
export const TOUR_ANCHORS: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(
    EVERY_PORTAL.flatMap(({ portal, pages }) =>
      pages.map((p) => [`${portal}:${p.path}`, p.keeps]),
    ),
  );

export const pagesFor = (portal: Portal) =>
  TOUR_PAGES.filter((p) => p.portal === portal);

export function pageFor(portal: Portal, path: string): TourPage | null {
  return TOUR_PAGES.find((p) => p.portal === portal && p.path === path) ?? null;
}

/** The real path a preview URL stands for (the picker reports preview URLs). */
export function realPathFor(
  portal: Portal,
  previewPath: string,
): string | null {
  const clean = (previewPath.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';
  return (
    TOUR_PAGES.find((p) => p.portal === portal && p.preview === clean)?.path ??
    null
  );
}
