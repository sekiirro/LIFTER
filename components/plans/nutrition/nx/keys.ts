/**
 * The keys of the lab. The usual ones are written here once; a coach may give any of them another key. What a press means and
 * which key is free is worked out in lib/nutrition-lab/shortcuts.ts, the same file the Exercise Lab uses, so the same key does
 * the same thing in both: D compact, V the day or one meal, Z only the editor, C calculator, I client, P versions, H this list.
 */
import {
  byPress,
  isSingle,
  keyFor,
  type Chosen,
  type Command,
  type Reserved,
} from '../../../../lib/nutrition-lab/shortcuts';

type Key = Command & { group: 'food' | 'meal' | 'plan' | 'look' };
const key = (
  group: Key['group'],
  id: string,
  usual: string,
  ar: string,
  en: string,
): Key => ({ id, ar, en, group, key: usual });

/** In the order they are read. */
export const KEYS: readonly Key[] = [
  key('food', 'add', 'F', 'زوّد أكلة', 'Add food'),
  key('food', 'swap', 'S', 'بدّلها', 'Swap'),
  key('food', 'alternative', 'A', 'ضيف بديل', 'Add alternative'),
  key('food', 'unit', 'U', 'غيّر الوحدة', 'Change the unit'),
  key('food', 'note', 'N', 'اكتب ملاحظة', 'Write a note'),
  key('food', 'duplicate', 'Ctrl+D', 'كررها', 'Duplicate'),
  key('food', 'scale', 'R', 'كبّر أو صغّر الوجبة', 'Scale the meal'),
  key(
    'food',
    'scale-day',
    'Shift+R',
    'كبّر أو صغّر اليوم كله',
    'Scale the whole day',
  ),
  key('meal', 'new-meal', 'M', 'وجبة جديدة', 'New meal'),
  key('meal', 'training', 'T', 'لأيام التمرين بس', 'Training days only'),
  key(
    'meal',
    'bring',
    'O',
    'من قالب أو خطة عميل',
    'From a template or a client’s plan',
  ),
  key(
    'plan',
    'balance',
    'B',
    'اظبط الكميات على الهدف',
    'Balance amounts to target',
  ),
  key('plan', 'publish', 'Ctrl+Enter', 'راجع وانشر', 'Review and publish'),
  key('plan', 'template', 'Shift+S', 'احفظها قالب', 'Save as template'),
  key('look', 'plans', 'P', 'الخطط والنسخ', 'Plans and versions'),
  key('look', 'client', 'I', 'بيانات العميل', 'Client details'),
  key('look', 'calculator', 'C', 'الحاسبة', 'Calculator'),
  key('look', 'view', 'V', 'اليوم كله أو وجبة وجبة', 'Whole day or one meal'),
  key('look', 'density', 'D', 'عرض مضغوط أو مفصّل', 'Compact or detailed'),
  key('look', 'focus', 'Z', 'وضع التركيز', 'Focus mode'),
  key('look', 'shortcuts', 'H', 'اختصارات الكيبورد', 'Keyboard shortcuts'),
];
/** These stay: they are what every program does, or how a list is walked. */
export const STAY: readonly (readonly [
  combo: string,
  ar: string,
  en: string,
])[] = [
  ['up', 'من أكلة لأكلة', 'From food to food'],
  ['enter', 'عدّل الكمية', 'Edit the amount'],
  ['space', 'اختار الأكلة', 'Select the food'],
  ['shift+down', 'اختار أكتر من أكلة', 'Select several'],
  ['alt+down', 'انقل الأكلة لتحت', 'Move the food down'],
  ['del', 'شيل الأكلة', 'Remove the food'],
  ['1', 'روح للوجبة الأولى', 'Go to the first meal'],
  ['mod+c', 'انسخ', 'Copy'],
  ['mod+v', 'الزق وجبة مكتوبة', 'Paste a written meal'],
  ['mod+z', 'رجّع', 'Undo'],
  ['mod+shift+z', 'عيدها', 'Redo'],
  ['esc', 'ارجع خطوة', 'Step back'],
];
const own = (keys: string[], ar: string, en: string): Reserved[] =>
  keys.map((one) => ({ key: one, ar, en }));
export const RESERVED: readonly Reserved[] = [
  ...own(
    ['W', 'G', '/', 'Shift+/', '[', ']', 'Ctrl+K', 'Ctrl+B'],
    'باقي البرنامج',
    'the rest of the app',
  ),
  ...own(
    [
      ...['Tab', 'Shift+Tab', 'Enter', 'Shift+Enter', 'Escape', 'Space'],
      ...['Delete', 'Backspace', 'Shift+Space', 'Shift+Backspace'],
      ...['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].flatMap((way) => [
        way,
        `Shift+${way}`,
        `Alt+${way}`,
      ]),
      ...['Z', 'Shift+Z', 'Y', 'A', 'C', 'V', 'X'].map((one) => `Ctrl+${one}`),
      ...'0123456789',
    ],
    'الحركة والكتابة',
    'moving and writing',
  ),
];

export type KeySettings = { singleKeys: boolean; keys?: Chosen };
export const meant = (settings: KeySettings) =>
  byPress(KEYS, settings.keys ?? {}, settings.singleKeys);

const SHORT: Record<string, string> = {
  Ctrl: 'mod',
  Delete: 'del',
  Escape: 'esc',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
/** "Ctrl+Shift+Z" as the lab writes it on its buttons: "mod+shift+z". */
export const comboOf = (one: string) =>
  one
    .split('+')
    .map((part) => SHORT[part] ?? part.toLowerCase())
    .join('+');
const BY_COMBO = new Map(KEYS.map((entry) => [comboOf(entry.key), entry]));
/** A usual key, as this coach has it now. null when it has none, or when letters on their own are off. */
export function comboNow(combo: string, settings: KeySettings): string | null {
  const entry = BY_COMBO.get(combo);
  if (!entry) return combo;
  const now = keyFor(entry, settings.keys ?? {});
  return now && (settings.singleKeys || !isSingle(now)) ? comboOf(now) : null;
}
/** The same keys do the same work on a template. Only what they are called differs. */
const ON_TEMPLATE: Readonly<Record<string, { ar: string; en: string }>> = {
  publish: { ar: 'احفظ القالب', en: 'Save the template' },
  template: { ar: 'احفظه قالب جديد', en: 'Save as a new template' },
  plans: { ar: 'نسخ القالب', en: 'Versions of the template' },
  client: { ar: 'بيانات القالب', en: 'About the template' },
  calculator: { ar: 'المقاس ويساوي كام', en: 'Size and equivalents' },
  balance: { ar: 'كبّره أو صغّره لسعرات', en: 'Resize to calories' },
  bring: {
    ar: 'من قالب تاني أو خطة عميل',
    en: 'From another template or a client’s plan',
  },
  discard: { ar: 'أرشف القالب', en: 'Archive the template' },
  revert: {
    ar: 'ارجع لآخر نسخة محفوظة',
    en: 'Back to the last saved version',
  },
};
export const wordsOf = (
  entry: { id: string; ar: string; en: string },
  template: boolean,
): { ar: string; en: string } =>
  (template && ON_TEMPLATE[entry.id]) || { ar: entry.ar, en: entry.en };
/** What the lab says about a plan, said about a template. Kept in one place, by the English of it. */
const SAID: Readonly<Record<string, readonly [string, string]>> = {
  'The plan is in.': ['القالب اتملى.', 'The template is filled in.'],
  'The plan was replaced.': [
    'أكل القالب اتبدّل.',
    'The food of the template was replaced.',
  ],
  'It is the only day in the plan': [
    'ده اليوم الوحيد في القالب',
    'It is the only day in the template',
  ],
  'Note on the plan': ['ملاحظة على القالب', 'Note on the template'],
  'The plan note changed': [
    'ملاحظة القالب اتغيرت',
    'The template note changed',
  ],
  'The plan name changed': ['اسم القالب اتغير', 'The template name changed'],
  'This plan was edited elsewhere': [
    'القالب اتحفظ من مكان تاني',
    'This template was saved elsewhere',
  ],
  'From a template or a client’s plan': [
    'من قالب تاني أو خطة عميل',
    'From another template or a client’s plan',
  ],
  Plan: ['القالب', 'Template'],
  'Client and calculator': ['القالب والمقاس', 'Template and size'],
  'the client and calculator': ['القالب والمقاس', 'the template and size'],
};
export const sayOf = (
  ar: string,
  en: string,
  template: boolean,
): readonly [string, string] =>
  (template && Object.hasOwn(SAID, en) && SAID[en]) || [ar, en];
const BY_ID = new Map(KEYS.map((entry) => [entry.id, entry]));
/** What a command and its key share: its name, where it belongs and its usual key. */
export function keyed(id: string) {
  const { ar, en, group, key: usual } = BY_ID.get(id)!;
  return { id, ar, en, group, combo: comboOf(usual) };
}
