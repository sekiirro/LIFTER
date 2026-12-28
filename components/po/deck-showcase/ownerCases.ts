/** Invented gyms for /showcase/wo-frame. */
import type { DeckWorkspace } from '../deck/core';

export const OWNER_CASES = [
  'one',
  'twin',
  'orange',
  'same',
  'eleven',
  'red',
  'black',
  'green',
  'pale',
  'plain',
  'long',
  'suspended',
  'failed',
  'slow',
  'empty',
  'trap',
] as const;
export type OwnerCase = (typeof OWNER_CASES)[number];

export const NILE = 'gym-nile';
export const HELIO = 'gym-helio';
type Gym = Omit<DeckWorkspace, 'finish'> & { finish?: number };
const gym = (
  id: string,
  label: string,
  color?: string,
  clients = 48,
  more?: Partial<Gym>,
): Gym => ({
  id,
  label,
  clients,
  since: 2022,
  finish: 1,
  ...(color ? { look: { color } } : {}),
  ...more,
});
const nile = (color?: string) => gym(NILE, 'Nile Strength Club', color);
const helio = (color?: string, more?: Partial<Gym>) =>
  gym(HELIO, 'Nile Strength Club Heliopolis', color, 1200, more);

const TOWNS: readonly (readonly [string, string])[] = [
  ['Maadi Barbell House', '#0F766E'],
  ['Dokki Performance Lab', '#7C3AED'],
  ['أكاديمية الزمالك للأداء الرياضي', '#B45309'],
  ['Smouha Athletics', '#1F7A4D'],
  ['Tanta Training Hall', '#334155'],
  ['Mansoura Movement Co', '#BE185D'],
  ['Hurghada Coastal Fitness', '#0369A1'],
  ['Aswan Strength', '#A16207'],
  ['Nile Strength Club Maadi', '#0071E3'],
];

export function gymsFor(kind: OwnerCase): Gym[] {
  switch (kind) {
    case 'twin':
    case 'slow':
      return [nile('#0071E3'), helio('#E4572E')];
    /* The orange workspace first, the blue one beside it. */
    case 'orange':
      return [helio('#E4572E'), nile('#0071E3')];
    /* Withheld until phase 04 of v2: two branches of one brand, the same colour. */
    case 'same':
      return [helio('#E4572E'), nile('#E4572E')];
    case 'eleven':
      return [
        nile('#0071E3'),
        helio('#E4572E'),
        ...TOWNS.map(([label, color], i) =>
          gym(`gym-${i}`, label, color, 20 + i * 31),
        ),
      ];
    case 'red':
      return [nile('#D70015')];
    case 'black':
      return [nile('#14110F')];
    case 'green':
      return [nile('#1F7A4D')];
    case 'pale':
      return [nile('#FFE08A')];
    case 'plain':
      return [nile()];
    case 'long':
      return [
        gym(NILE, 'Alexandria Performance & Rehabilitation Center', '#1F7A4D'),
        gym(
          HELIO,
          'أكاديمية الزمالك للأداء الرياضي واللياقة البدنية',
          '#7C3AED',
        ),
      ];
    case 'suspended':
      return [
        nile('#0071E3'),
        helio('#E4572E', { status: 'suspended', clients: null }),
      ];
    case 'empty':
      return [gym('gym-nour', 'ستوديو نور', '#0F766E', 0)];
    /* Withheld until phase 04: red like the bell, second gym suspended, counts unreadable. */
    case 'trap':
      return [
        nile('#D70015'),
        helio('#14110F', { status: 'suspended', clients: null }),
      ];
    default:
      return [nile('#0071E3')];
  }
}
