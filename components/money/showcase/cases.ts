/** busy: one gym. twin: two gyms of one owner, to switch between. part: the payments can't be read the first time. */
export const SAMPLE_CASES = ['busy', 'twin', 'part'] as const;
export type SampleCase = (typeof SAMPLE_CASES)[number];
export const LOOKS = ['a', 'b', 'c'] as const;
export type Look = (typeof LOOKS)[number];
