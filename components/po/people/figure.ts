/**
 * Who somebody looks like: which Open Peeps parts, which paint, which ground. Drawings by Pablo Stanley, CC0.
 * Only parts that suit work are offered: no weapons, no gym kit, no anger.
 */
import type { Look } from '../../../lib/platform-owner/look';

export type Figure = Look;
export type Paint = 'mono' | 'colour';
export type Grounds = 'hues' | 'blues';

export const HEADS = [
  'Short 1',
  'Short 2',
  'Short 4',
  'Short 5',
  'Short 3',
  'Short 4 b',
  'Flat Top',
  'Flat Top Long',
  'Pomp',
  'Shaved 1',
  'Shaved 2',
  'Shaved 3',
  'Twists',
  'Twists 2',
  'Hijab',
  'Turban',
  'hat-beanie',
  'hat-hip',
  'Afro',
  'Dreads 1',
  'Dreads 2',
  'Long Afro',
  'Long Curly',
  'Bantu Knots',
  'Medium 1',
  'Medium 2',
  'Medium 3',
  'Medium Bangs',
  'Medium Bangs 3',
  'Medium Bangs 2',
  'Medium Straight',
  'Bangs',
  'Bangs 2',
  'Long',
  'Long Bangs',
  'Bun',
  'Bun b',
  'Bun 2',
  'Buns',
  'Cornrows',
  'Cornrows 2',
  'Gray Short',
  'Gray Medium',
  'Gray Bun',
  'No Hair 1',
  'No Hair 2',
  'No Hair 3',
  'Mohawk',
] as const;
export const FACES = [
  'Smile',
  'Cute',
  'Calm',
  'Cheeky',
  'Smile Big',
  'Smile Teeth Gap',
  'Eating Happy',
  'Driven',
  'Explaining',
  'Old',
  'Contempt',
  'Serious',
  'Suspicious',
  'Blank',
  'Awe',
] as const;
export const BODIES = [
  'Tee 1',
  'Tee 2',
  'Striped Tee',
  'Striped Pocket Tee',
  'Tee Arms Crossed',
  'Whatever',
  'Button Shirt 1',
  'Button Shirt 2',
  'Coffee',
  'Macbook',
  'Hoodie',
  'Turtleneck',
  'Sweater',
  'Sweater Dots',
  'Polo and Sweater',
  'Paper',
  'Pointing Up',
  'Device',
  'Explaining',
  'Dress',
  'Blazer Black Tee',
  'Shirt and Coat',
  'jacket',
  'jacket-polka-dots',
] as const;
export const BEARDS = [
  'Moustache 1',
  'Moustache 9',
  'Moustache 7',
  'Moustache 6',
  'Moustache 5',
  'Moustache 4',
  'Moustache 2',
  'Goatee 1',
  'Goatee 2',
  'Chin',
  'Full',
  'Full 2',
  'Full 3',
  'Full 4',
] as const;
export const GLASSES = [
  'Glasses',
  'Glasses 2',
  'Glasses 3',
  'Glasses 5',
  'Glasses 5 b',
  'Glasses 4',
  'Sunglasses',
  'Sunglasses 2',
] as const;

/* Paint for the coloured set. Quieter than the pack's own, so twenty people together stay calm. */
export const SKINS = ['#f8d9bb', '#ecbd92', '#d79a6c', '#b57648', '#8f5b3c'];
export const HAIRS = [
  '#e9e4e2',
  '#e8cf9d',
  '#c99055',
  '#a85f3b',
  '#8d6a4f',
  '#6f7f98',
];
export const WEARS = [
  '#6386cc',
  '#cd7661',
  '#7da38b',
  '#dfb35a',
  '#b18fbb',
  '#6fa5b6',
  '#d597a3',
  '#4f5f7d',
  '#ece5da',
];
/** Hues at one lightness and one strength, so no person is louder than the next. */
export const HUES = [250, 55, 288, 165, 215, 22, 92, 268, 232, 40, 312];
export const BLUES = [248, 276, 228, 262, 214, 290, 240, 270, 222, 256, 284];

/** Drawn almost all in ink: a colour would not show on them. */
export const INKY = new Set([
  'Tee 2',
  'Striped Pocket Tee',
  'Tee Arms Crossed',
  'Whatever',
  'Turtleneck',
  'Sweater Dots',
  'Polo and Sweater',
  'Paper',
  'Pointing Up',
  'Dress',
]);
const BEARDY = new Set([
  'Short 1',
  'Short 2',
  'Short 4',
  'Short 5',
  'Short 3',
  'Flat Top',
  'Pomp',
  'Shaved 1',
  'Shaved 2',
  'Turban',
  'hat-beanie',
  'No Hair 1',
  'No Hair 2',
  'Gray Short',
  'Twists',
  'Twists 2',
]);
type Short = [
  head: string,
  face: string,
  body: string,
  beard?: string,
  glasses?: string,
  skin?: number,
  hair?: number,
  wear?: number,
];
const of = (
  [head, face, body, beard, glasses, skin = 1, hair = 0, wear = 0]: Short,
  ground: number,
): Figure => ({
  head,
  face,
  body,
  ...(beard ? { beard } : {}),
  ...(glasses ? { glasses } : {}),
  skin,
  hair,
  wear,
  ground,
});

/** Ready-made people for a new account. */
const CAST: Short[] = [
  ['Short 1', 'Smile', 'Button Shirt 1', 'Moustache 1', '', 1, 0, 5],
  ['Hijab', 'Cute', 'Paper', '', '', 1, 0, 0],
  ['Long Bangs', 'Smile', 'Tee 1', '', '', 0, 0, 1],
  ['Flat Top Long', 'Calm', 'Striped Pocket Tee', '', '', 3, 0, 0],
  ['Buns', 'Smile Teeth Gap', 'Sweater', '', '', 2, 0, 3],
  ['Short 4 b', 'Cheeky', 'Polo and Sweater', '', 'Glasses', 0, 1, 2],
  ['Medium Bangs 3', 'Calm', 'Coffee', '', 'Glasses 5', 1, 0, 6],
  ['No Hair 2', 'Old', 'Blazer Black Tee', 'Moustache 5', '', 1, 0, 7],
  ['Afro', 'Smile Big', 'Hoodie', '', '', 3, 0, 1],
  ['Turban', 'Smile', 'Button Shirt 2', 'Full', '', 2, 0, 3],
  ['Bun 2', 'Eating Happy', 'Device', '', '', 0, 0, 5],
  ['Shaved 2', 'Driven', 'jacket', 'Goatee 1', '', 1, 0, 0],
  ['Medium Straight', 'Cute', 'Explaining', '', 'Glasses 3', 1, 0, 4],
  ['Twists 2', 'Smile', 'Turtleneck', '', 'Glasses 2', 3, 0, 0],
  ['Gray Medium', 'Calm', 'Shirt and Coat', '', '', 0, 0, 6],
  ['Hijab', 'Smile Big', 'Striped Tee', '', 'Glasses', 2, 0, 0],
  ['Short 3', 'Contempt', 'Whatever', '', '', 1, 0, 0],
  ['Cornrows', 'Smile', 'Tee Arms Crossed', '', '', 3, 3, 0],
  ['Bangs', 'Cheeky', 'Dress', '', '', 0, 1, 0],
  ['hat-hip', 'Smile', 'Sweater Dots', 'Full 2', '', 1, 0, 0],
  ['Medium Bangs 2', 'Smile', 'Macbook', '', '', 1, 2, 2],
  ['Pomp', 'Smile Teeth Gap', 'Pointing Up', 'Full', 'Glasses 5', 2, 0, 0],
];
/* Neighbours on the wall never share a ground. */
const SPREAD = [0, 3, 2, 5, 8, 1, 4, 10, 6, 7, 9];

const roll = (seed: string) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
};
const any = <T>(list: readonly T[], r: () => number): T =>
  list[Math.floor(r() * list.length)]!;
export function anyone(r: () => number = Math.random): Figure {
  const head = any(HEADS.slice(0, 47), r);
  return {
    head,
    face: any(FACES.slice(0, 9), r),
    body: any(BODIES, r),
    ...(BEARDY.has(head) && r() < 0.5 ? { beard: any(BEARDS, r) } : {}),
    ...(r() < 0.26 ? { glasses: any(GLASSES.slice(0, 5), r) } : {}),
    skin: Math.floor(r() * SKINS.length),
    hair: Math.floor(r() * HAIRS.length),
    wear: Math.floor(r() * WEARS.length),
    ground: Math.floor(r() * HUES.length),
  };
}
/** What somebody is first drawn as, when nobody has chosen yet. It is kept as soon as it has been seen, so it never changes by itself. */
export const figureFor = (id: string, i: number): Figure => ({
  ...anyone(roll(id)),
  ground: SPREAD[i % SPREAD.length]!,
});
/** `n` ready-made people nobody in the team looks like yet. */
export function cast(
  n: number,
  taken: readonly Figure[],
  round: number,
): Figure[] {
  const free = CAST.filter(
    (c) =>
      !taken.some((t) => t.head === c[0] && t.face === c[1] && t.body === c[2]),
  );
  return Array.from({ length: n }, (_, i) =>
    of(
      free[(round * n + i) % free.length]!,
      SPREAD[(i + round * 3) % SPREAD.length]!,
    ),
  );
}
