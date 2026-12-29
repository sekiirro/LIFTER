export const LOOKS = ['was', 'v2'] as const;
export type Look = (typeof LOOKS)[number];
export const SCENES = [
  'lost',
  'denied',
  'failed',
  'journey',
  'waiting',
  'suspended',
  'other',
  'none',
  'part',
  'empty',
  'root',
  'crash',
  'left',
] as const;
export type Scene = (typeof SCENES)[number];
export { SampleStates } from './Sample';
