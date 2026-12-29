export const LOOKS = ['was', 'a', 'b', 'c'] as const;
export type Look = (typeof LOOKS)[number];
export const SCENES = [
  'lost',
  'denied',
  'failed',
  'waiting',
  'suspended',
  'none',
  'empty',
  'root',
] as const;
export type Scene = (typeof SCENES)[number];
export { SampleStates } from './Sample';
