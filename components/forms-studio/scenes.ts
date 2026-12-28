/** Sample situations the showcase can open in. `day` is an ordinary morning. */
export const SCENES = [
  'day',
  'empty',
  'loading',
  'error',
  'savefail',
  'extreme',
] as const;
export type Scene = (typeof SCENES)[number];
