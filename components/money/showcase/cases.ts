/** busy: one gym. twin: three gyms of one owner, to switch between. */
export const SAMPLE_CASES = ['busy', 'twin'] as const;
export type SampleCase = (typeof SAMPLE_CASES)[number];
export const LOOKS = ['a', 'b', 'c'] as const;
export type Look = (typeof LOOKS)[number];
