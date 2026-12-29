/**
 * busy: one gym. twin: two gyms of one owner, to switch between. part: a list can't be read the first time. answers: every first
 * recording gets another answer than yes, one after the other. empty: opened yesterday. failed: nothing can be read at first.
 * odd: seldom things in one month. quiet: nothing came in, in a gym without a colour of its own.
 */
export const SAMPLE_CASES = [
  'busy',
  'twin',
  'part',
  'answers',
  'empty',
  'failed',
  'odd',
  'quiet',
] as const;
export type SampleCase = (typeof SAMPLE_CASES)[number];
export const LOOKS = ['a'] as const;
export type Look = (typeof LOOKS)[number];
