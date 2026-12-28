/** What kind of meal a name means, only to pick its picture. Never changes the plan. */
import { normalizeName } from './text';

export type MealKind =
  | 'breakfast'
  | 'lunch'
  | 'dinner'
  | 'snack'
  | 'pre'
  | 'post'
  | 'suhoor'
  | 'iftar'
  | 'meal';

const RULES: [RegExp, MealKind][] = [
  [/قبل (ال)?(تمرين|تمرينه|جيم)|pre ?(workout|training|gym)/, 'pre'],
  [/بعد (ال)?(تمرين|تمرينه|جيم)|post ?(workout|training|gym)/, 'post'],
  [/سحور|suhoor|sohour/, 'suhoor'],
  [/(مغرب|افطار رمضان|iftar)/, 'iftar'],
  [/فطار|افطار|فطور|breakfast|صبح/, 'breakfast'],
  [/غدا|غداء|lunch|ضهر/, 'lunch'],
  [/عشا|عشاء|dinner|supper|ليل/, 'dinner'],
  [/سناك|تصبيره|خفيف|snack|بين الوجبات/, 'snack'],
];

export function mealKind(name: { ar: string; en: string }): MealKind {
  for (const text of [normalizeName(name.ar), normalizeName(name.en)])
    for (const [pattern, kind] of RULES) if (pattern.test(text)) return kind;
  return 'meal';
}
