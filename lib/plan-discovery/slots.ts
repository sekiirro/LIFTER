/** Lines meals of different plans up with each other: breakfast beside breakfast. */
import { normalizeName, stemWord } from '../nutrition-lab/text';

export type Slot =
  'breakfast' | 'lunch' | 'dinner' | 'snack' | 'training' | 'suhoor';
export const SLOTS: readonly Slot[] = [
  'breakfast',
  'snack',
  'lunch',
  'training',
  'dinner',
  'suhoor',
];

const NAMES: [Slot, RegExp][] = [
  ['training', /(تمرين|workout|training|gym|جيم)/],
  ['suhoor', /(سحور|suhoor)/],
  ['breakfast', /(فطار|افطار|فطور|صبح|breakfast)/],
  ['lunch', /(غدا|غداء|lunch)/],
  ['dinner', /(عشا|عشاء|dinner|supper)/],
  ['snack', /(سناك|تصبيره|snack|خفيف)/],
];

/** A library says "الفطار" a thousand times. It is read once. */
const said = new Map<string, Slot | null>();
function slotNamed({ ar, en }: { ar: string; en: string }): Slot | null {
  const key = `${ar} ${en}`;
  let known = said.get(key);
  if (known === undefined) {
    const name = normalizeName(key).split(' ').map(stemWord).join(' ');
    known = NAMES.find(([, pattern]) => pattern.test(name))?.[0] ?? null;
    if (said.size > 2000) said.clear();
    said.set(key, known);
  }
  return known;
}
/** Reads the meal's name; numbered or unnamed meals fall back to their place in the day. */
export function slotOf(
  meal: { name: { ar: string; en: string } },
  index: number,
  count: number,
): Slot {
  const named = slotNamed(meal.name);
  if (named) return named;
  if (index === 0) return 'breakfast';
  if (index === count - 1 && count > 2) return 'dinner';
  return index === Math.floor((count - 1) / 2) || count === 2
    ? 'lunch'
    : 'snack';
}
