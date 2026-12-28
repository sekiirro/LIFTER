/** Ten colours far enough apart to choose between, once around the wheel. Each reads clearly with white text on it. */
import type { Hex } from '../../../lib/design/color';
import type { Locale } from '../../../lib/design/preferences';

export const PALETTE: {
  id: string;
  color: Hex;
  name: Record<Locale, string>;
}[] = [
  {
    id: 'lifter',
    color: '#0071E3',
    name: { en: 'LIFTER Blue', ar: 'أزرق LIFTER' },
  },
  { id: 'violet', color: '#533AFD', name: { en: 'Violet', ar: 'بنفسجي' } },
  { id: 'plum', color: '#8E3FB0', name: { en: 'Plum', ar: 'برقوقي' } },
  { id: 'rose', color: '#C2316F', name: { en: 'Rose', ar: 'وردي' } },
  { id: 'crimson', color: '#C8263A', name: { en: 'Crimson', ar: 'أحمر' } },
  { id: 'ember', color: '#C2410C', name: { en: 'Ember', ar: 'برتقالي' } },
  { id: 'brass', color: '#8A6A00', name: { en: 'Brass', ar: 'نحاسي' } },
  { id: 'forest', color: '#2E7D4F', name: { en: 'Forest', ar: 'أخضر' } },
  { id: 'nile', color: '#0F766E', name: { en: 'Nile', ar: 'نيلي مخضر' } },
  { id: 'graphite', color: '#3A3A3C', name: { en: 'Graphite', ar: 'جرافيت' } },
];
