import type { Locale } from '../design/preferences';

/** What a workspace calls itself: published in each language, or its plain name. */
export type WorkspaceNames = { en: string; ar: string; name: string };

/** As the Appearance preview chooses it: this language, the other one, the workspace's name. Null when there is none at all. */
export const nameToShow = (
  names: WorkspaceNames | null,
  locale: Locale,
): string | null =>
  names
    ? names[locale] ||
      names[locale === 'ar' ? 'en' : 'ar'] ||
      names.name ||
      null
    : null;
