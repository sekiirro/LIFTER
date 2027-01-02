export const SCENES = [
  'day',
  'slow',
  'failed',
  'flaky',
  'empty',
  'lost',
  'lostno',
  'blind',
  'meanwhile',
  'refused',
  'long',
] as const;
/**
 * day: the usual one. slow: every answer takes 2.5 s. failed: the list can't be read. flaky: the first page is there and later
 * answers fail until Retry. empty: a gym opened yesterday. For a client's file: lost = it was done and the answer never came, lostno = it
 * never arrived, blind = done, no answer, and the next look fails too, meanwhile = a colleague was faster, refused = the server fails.
 * long: the longest states, package and coach names on the first page.
 */
export type Scene = (typeof SCENES)[number];
export const isScene = (x: string): x is Scene =>
  (SCENES as readonly string[]).includes(x);
/** `po` is the Platform Owner; `coach…` a coach of two gyms; the others are one gym owner in a gym with that colour. */
export const READERS = [
  'po',
  'orange',
  'ember',
  'blue',
  'plain',
  'green',
  'red',
  'pale',
  'black',
  'coach',
  'coach-green',
  'coach-pale',
  'coach-plain',
] as const;
export type Reader = (typeof READERS)[number];
export const isCoach = (reader: Reader) => reader.startsWith('coach');
export const isReader = (x: string): x is Reader =>
  (READERS as readonly string[]).includes(x);
export const COLOUR: Record<Exclude<Reader, 'po'>, string | undefined> = {
  orange: '#E4572E',
  /* The same orange on the small gym, where every state of a client has its own person. */
  ember: '#E4572E',
  blue: '#0071E3',
  plain: undefined,
  green: '#1F7A4D',
  red: '#D70015',
  pale: '#FFE08A',
  black: '#14110F',
  coach: '#E4572E',
  'coach-green': '#1F7A4D',
  'coach-pale': '#FFE08A',
  'coach-plain': undefined,
};
export const DONE = 'lifter_sample_done';
export const settledIn = (cookie: string | undefined): ReadonlySet<string> =>
  new Set((cookie ?? '').split('.').filter(Boolean));
