/** The made-up situations of /showcase/settings. */
export const SCENES = [
  'live',
  'one',
  'none',
  'many',
  'worst',
  'slow',
  'listfails',
  'publishfails',
] as const;
/** The same made-up server for the owner of one workspace or two. */
export const OWN_SCENES = [
  'day',
  'draft',
  'behind',
  'plain',
  'long',
  'single',
  'red',
  'pale',
  'black',
  'green',
  'blue',
  'slowlook',
  'nolook',
  'nopublish',
  'noupload',
  'nokeep',
] as const;
export type OwnScene = (typeof OWN_SCENES)[number];
export type Scene = (typeof SCENES)[number] | OwnScene;
export const isOwnScene = (s: string): s is OwnScene =>
  (OWN_SCENES as readonly string[]).includes(s);
