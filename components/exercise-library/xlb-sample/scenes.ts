/** seed: the owner's 134 records. The others bend the same page into states real data should never be bent into. */
export const SCENES = [
  'seed',
  'coach',
  'empty',
  'one',
  'thousand',
  'worst',
  'failing',
  'conflict',
  'slow',
  'down',
] as const;
export type Scene = (typeof SCENES)[number];
