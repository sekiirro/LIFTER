/** Situations the showcase opens in. Everything in them is made up. */
export const BOOK_SCENES = [
  'live',
  'draft',
  'new',
  'earlier',
  'own',
  'slow',
  'savefail',
  'conflict',
  'publishfail',
  'readfail',
  'nologo',
  'whitelogo',
  'worst',
  'empty',
  'archived',
] as const;
export type BookScene = (typeof BOOK_SCENES)[number];
