/*
 * The sample pages a tour is built and previewed on: the real portals on made-up data.
 * Links inside them point at the real app, so the stage translates every press before the browser follows it.
 */
import type { Portal } from '../platform-owner/releases';
import { TOUR_PAGES, type TourPage } from '../platform-owner/tour-pages';
import { samePath } from './engine';
import { EVERY_PORTAL } from './portals';

export type SampleLook = {
  locale: 'en' | 'ar';
  theme: 'light' | 'dark';
  brand?: string | null;
};

/** Sample addresses that stand for another one: a sample's own menu may link to them. */
const OLD: Readonly<Record<string, string>> = Object.fromEntries(
  EVERY_PORTAL.flatMap(({ pages }) =>
    pages.flatMap((p) =>
      (p.previewAlso ?? []).map((also) => [also, p.preview ?? also]),
    ),
  ),
);

const clean = (path: string) =>
  (path.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';

/** The tour page an address inside a sample stands for, whether it is a sample address or a real one. */
export function pageAt(portal: Portal, address: string): TourPage | null {
  const path = OLD[clean(address)] ?? clean(address);
  return (
    TOUR_PAGES.find(
      (p) =>
        p.portal === portal && (p.preview === path || samePath(p.path, path)),
    ) ?? null
  );
}

/** Address of a sample page in one language and theme, without touching the viewer's own choice. */
export function samplePathFor(
  portal: Portal,
  path: string,
  look: SampleLook,
): string | null {
  const page = TOUR_PAGES.find(
    (p) => p.portal === portal && samePath(p.path, path),
  );
  if (!page?.preview) return null;
  const query = new URLSearchParams({
    'sample-locale': look.locale,
    'sample-theme': look.theme,
  });
  if (look.brand) query.set('brand', look.brand);
  return `${page.preview}?${query}`;
}
