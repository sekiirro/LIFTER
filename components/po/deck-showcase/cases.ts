export const DECK_CASES = [
  'demo',
  'zero',
  'one',
  'fifty',
  'many',
  'worst',
  'quiet',
  'failed',
  'slow',
  'far',
] as const;
export type DeckCase = (typeof DECK_CASES)[number];
