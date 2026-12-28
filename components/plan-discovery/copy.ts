/**
 * Words of the plan discovery interface. Egyptian Arabic written first. On integration these move to
 * lib/i18n/messages with the owner's approval (F18-FR-021).
 */
import type { NumberField, Trait, Which } from '../../lib/plan-discovery/types';
import type { SuggestionKind } from '../../lib/plan-discovery/suggest';

export type Locale = 'ar' | 'en';
const n = new Intl.NumberFormat('en-US');
export const num = (value: number) => n.format(Math.round(value));
export const signed = (value: number) =>
  value > 0 ? `+${num(value)}` : value < 0 ? `−${num(Math.abs(value))}` : '0';

const arCount = (
  value: number,
  one: string,
  two: string,
  few: string,
  many: string,
) =>
  value === 1
    ? one
    : value === 2
      ? two
      : value >= 3 && value <= 10
        ? `${num(value)} ${few}`
        : `${num(value)} ${many}`;

const ar = {
  title: 'قوالب التغذية',
  templates: 'القوالب',
  clients: 'خطط العملاء',
  plans: (v: number) => arCount(v, 'خطة واحدة', 'خطتين', 'خطط', 'خطة'),
  fieldLabel: 'دوّر بالهدف والسعرات والوجبات والأكل',
  clear: 'امسح الكلام',
  tryThis: 'جرّب',
  next: 'زوّد على كلامك',
  kinds: {
    goal: 'الهدف',
    kcal: 'السعرات',
    meals: 'الوجبات',
    food: 'فيها',
    without: 'من غير',
    kind: 'نوعها',
  } satisfies Record<SuggestionKind, string>,
  kcal: 'سعرة',
  g: 'جم',
  protein: 'بروتين',
  carbs: 'كارب',
  fat: 'دهون',
  meals: (v: number) => arCount(v, 'وجبة واحدة', 'وجبتين', 'وجبات', 'وجبة'),
  days: (v: number) => arCount(v, 'يوم واحد', 'يومين', 'أيام', 'يوم'),
  near: (v: string) => `قريب من ${v}`,
  nearTarget: (name: string, kcal: string, protein: string | null) =>
    `جوه هدف ${name}: ${kcal} سعرة${protein ? ` و${protein} جم بروتين` : ''}`,
  results: 'النتايج',
  recent: 'آخر حاجة استخدمتها',
  widerPlain: 'أبعد شوية',
  widerTarget: 'قريبة من الهدف، بس فيها رقم أبعد شوية',
  noGoal: 'نفس الرقم، بس لسه من غير هدف',
  noGoalMark: (goal: string) => `دي ${goal}`,
  byName: 'الرقم في الاسم، بس مجموع الأكل غير كده',
  someDays: 'مش كل أيامها جوه الحد',
  brokenDay: (day: string, value: string) => `${day}: ${value}`,
  show: 'اعرضهم',
  more: (v: number) => `اعرض ${num(v)} كمان`,
  which: (w: Which) =>
    w.kind === 'rest'
      ? 'يوم الراحة'
      : w.kind === 'training'
        ? 'يوم التمرين'
        : w.kind === 'average'
          ? 'المتوسط'
          : w.kind === 'one-day'
            ? `يوم ${w.index + 1}`
            : '',
  version: (v: number) => `إصدار ${v}`,
  oldVersion: (v: number, now: string) => `إصدار ${v}، والحالي ${now} سعرة`,
  used: (times: number, when: string) =>
    times
      ? `اتستخدمت ${arCount(times, 'مرة', 'مرتين', 'مرات', 'مرة')}، آخرها ${when}`
      : 'لسه ماتستخدمتش',
  updated: (when: string) => `آخر إصدار ${when}`,
  noneTitle: 'مفيش خطة فيها كل ده مع بعض',
  noneOne: 'مفيش خطة كده',
  noneBody: 'شيل كلمة وهتلاقي:',
  noneBodyMany: 'كلمة واحدة مش كفاية. شيل دول وهتلاقي:',
  noneAll: 'امسح الكل وابدأ من جديد',
  without: (word: string) => `من غير «${word}»`,
  emptyTitle: 'لسه مفيش قوالب',
  emptyBody:
    'افتح أي خطة عملتها لعميل واحفظها قالب. الاسم والسعرات والوجبات بيتكتبوا لوحدهم.',
  emptyAction: 'اعمل قالب جديد',
  emptyClients: 'لسه مفيش خطط منشورة لعملاء هنا',
  fromClients: 'دوّر في خطط العملاء',
  loading: 'بنجيب الخطط',
  errorTitle: 'الخطط ماوصلتش',
  errorBody: 'النت قطع أو السيرفر مردش. كلامك لسه مكتوب زي ما هو.',
  retry: 'جرّب تاني',
  deniedTitle: 'خطط العملاء مش متاحة ليك',
  deniedBody: 'محتاج صلاحية شغل التدريب في المساحة دي. اطلبها من صاحب المساحة.',
  unreadable: 'فيها أكلة اتشالت من المكتبة، فمجموعها مش معروف',
  unreadableShort: 'المجموع مش معروف',
  goalNone: 'من غير هدف',
  setGoal: 'حدد الهدف',
  target: (name: string) => `هدف ${name}`,
  fromTarget: 'عن الهدف',
  writtenTarget: (v: string) => `الهدف المكتوب في الخطة ${v}`,
  alternatives: (v: number) => arCount(v, 'بديل', 'بديلين', 'بدايل', 'بديل'),
  trainingOnly: 'أيام التمرين بس',
  dislikes: (name: string, food: string) => `${food} مش على ذوق ${name}`,
  excludedAlt: (food: string) => `${food} لسه موجود في البدايل`,
  use: 'حط الخطة',
  useDay: 'زوّد اليوم كله',
  useMeals: (v: number) =>
    `زوّد ${arCount(v, 'وجبة', 'وجبتين', 'وجبات', 'وجبة')}`,
  useAdjust: 'حطها واظبطها',
  mealsHint: 'عايز وجبات بس؟ علّم عليها',
  copyOfTemplate: 'نسخة مستقلة، والقالب مش هيتغيّر.',
  copyOfClient: (name: string, kept: number) =>
    kept
      ? `الأكل والكميات، و${arCount(kept, 'ملاحظة واحدة اخترتها', 'ملاحظتين اخترتهم', 'ملاحظات اخترتهم', 'ملاحظة اخترتهم')}. الباقي بيفضل عند ${name}.`
      : `الأكل والكميات بس. ملاحظات ${name} وأهداف الخطة مش هيتنقلوا.`,
  adjustHint: 'هتشوف الكميات المقترحة الأول، ومفيش حاجة هتتغير غير بموافقتك.',
  draftNote: 'المسودة فيها أكل. اللي هتختاره هيتزوّد عليها، ومفيش حاجة هتتمسح.',
  pickMeals: 'اختار الوجبات',
  notesLeft: (v: number, name: string) =>
    v === 1
      ? `ملاحظة واحدة تخص ${name}، مش هتتنقل`
      : `${arCount(v, '', 'ملاحظتين', 'ملاحظات', 'ملاحظة')} تخص ${name}، مش هيتنقلوا`,
  notesKeep: 'علّم على اللي ينفع يتنقل',
  notesPrivate: 'أهداف الخطة وعنوانها كمان مش هيتنقلوا.',
  noteOf: { plan: 'ملاحظة الخطة', day: 'يوم', meal: '', food: '' },
  edit: 'عدّل',
  assign: 'استخدمها مع عميل',
  duplicate: 'اعمل نسخة',
  rename: 'الاسم والهدف والوسوم',
  sortBy: 'الترتيب',
  archive: 'أرشِف',
  restore: 'رجّعها',
  tags: 'الوسوم',
  favourite: 'ضيفها للمفضلة',
  unfavourite: 'شيلها من المفضلة',
  saveTemplate: 'احفظها قالب',
  actions: 'اختيارات تانية',
  newTemplate: 'قالب جديد',
  archived: 'الأرشيف',
  backToAll: 'ارجع للقوالب',
  archivedDone: (name: string) => `«${name}» راحت الأرشيف`,
  restoredDone: (name: string) => `«${name}» رجعت للقوالب`,
  undo: 'تراجع',
  selected: (v: number) =>
    `اخترت ${arCount(v, 'قالب', 'قالبين', 'قوالب', 'قالب')}`,
  select: 'اختار',
  done: 'خلاص',
  sort: {
    closest: 'الأقرب',
    recent: 'آخر استخدام',
    used: 'الأكتر استخدام',
    name: 'الاسم',
    kcal: 'السعرات',
  },
  removeWord: 'شيل الكلمة',
  asText: 'اقراها كلام عادي',
  assumed: 'خمّنّا إنها',
  corrected: (word: string) => `قريناها «${word}»`,
  about: 'حوالي',
  under: 'أقل من',
  over: 'أكتر من',
  exact: 'بالظبط',
  range: (a: string, b: string) => `من ${a} لـ ${b}`,
  has: 'فيها',
  hasNot: 'من غيرها',
  rule: {
    'high-protein': (v: number) => `${v} جم بروتين أو أكتر لكل 1,000 سعرة`,
    'low-carb': (v: number) => `${v} جم كارب أو أقل لكل 1,000 سعرة`,
  } as Partial<Record<Trait, (v: number) => string>>,
  tagRule: 'وسم حطه مدرب. مش ضمان حساسية.',
  foodRule: 'بنبص على أكل الخطة نفسها. ده مش ضمان حساسية.',
  field: {
    kcal: 'سعرة',
    protein: 'بروتين',
    carbs: 'كارب',
    fat: 'دهون',
    meals: 'وجبات',
    days: 'أيام',
  } satisfies Record<NumberField, string>,
  save: {
    title: 'احفظها قالب',
    details: 'اسم القالب وهدفه',
    update: 'احفظ',
    name: 'الاسم',
    goal: 'الهدف',
    goalFrom: (name: string) => `من هدف ${name}`,
    tags: 'وسوم، لو حابب',
    addTag: 'وسم جديد',
    knows: 'اتقرا من الخطة',
    fromClient: (name: string, kept: number) =>
      kept
        ? `هيتحفظ معاه ${arCount(kept, 'ملاحظة واحدة اخترتها', 'ملاحظتين اخترتهم', 'ملاحظات اخترتهم', 'ملاحظة اخترتهم')}. اسم ${name} وباقي الملاحظات والأهداف لأ.`
        : `اسم ${name} والملاحظات والأهداف مش هيتحفظوا في القالب.`,
    submit: 'احفظ القالب',
    saved: 'اتحفظ',
    open: 'افتحه',
  },
  keys: {
    move: 'تنقّل',
    use: 'حط',
    assign: 'استخدمها',
    word: 'كمّل',
    source: 'بدّل المصدر',
    actions: 'اختيارات',
    close: 'اقفل',
  },
  close: 'اقفل',
  back: 'ارجع',
  slots: {
    breakfast: 'الفطار',
    snack: 'سناك',
    lunch: 'الغدا',
    training: 'حوالين التمرين',
    dinner: 'العشا',
    suhoor: 'السحور',
  },
  fitting: {
    dayOf: (name: string) => `يوم ${name}`,
    newDay: 'يوم جديد',
    takeAll: 'خد اليوم كله',
    taken: 'واخد اليوم كله',
    emptySlot: 'اختار من الصف',
    from: (name: string) => `من ${name}`,
    remaining: (v: string) => `فاضل ${v}`,
    over: (v: string) => `زيادة ${v}`,
    onTarget: 'مظبوط على الهدف',
    onAsked: (v: string) => `مظبوط على ${v}`,
    short: (v: string) => `ناقص ${v} جم بروتين`,
    extra: (v: string) => `زيادة ${v} جم بروتين`,
    noTarget: 'حدد سعرات عشان تشوف الفاضل',
    clear: 'فضّي اليوم',
    apply: 'حط اليوم',
    applyFit: 'حطه واظبطه',
    use: 'استخدمها مع عميل',
    howTo: 'دوس على أي وجبة وابني يوم جديد من أكتر من قالب',
    wholePlan: (v: number) =>
      v === 2
        ? 'حط اليومين'
        : `حط الـ${num(v)} ${v <= 10 ? 'أيام' : 'يوم'} كلهم`,
    saveDay: 'احفظ اليوم قالب',
    saveShort: 'احفظه قالب',
    shelf: 'القوالب على السعرات',
    lighter: 'أخف',
    heavier: 'أتقل',
    nothing: 'مفيش',
    shuffle: 'رجّع كله لنفس الخطة',
    lock: 'ثبّتها',
    locked: 'متثبتة',
    order: 'الأقرب الأول',
    swipe: 'اسحب أي وجبة عشان تبدّلها',
    includes: 'تدخل في اليوم',
  },
};

const plural = (value: number, one: string, many: string) =>
  `${num(value)} ${value === 1 ? one : many}`;
const en: typeof ar = {
  title: 'Nutrition templates',
  templates: 'Templates',
  clients: 'Client plans',
  plans: (v) => plural(v, 'plan', 'plans'),
  fieldLabel: 'Search by goal, calories, meals or food',
  clear: 'Clear the words',
  tryThis: 'Try',
  next: 'Add to your words',
  kinds: {
    goal: 'Goal',
    kcal: 'Calories',
    meals: 'Meals',
    food: 'With',
    without: 'Without',
    kind: 'Kind',
  },
  kcal: 'kcal',
  g: 'g',
  protein: 'Protein',
  carbs: 'Carbs',
  fat: 'Fat',
  meals: (v) => plural(v, 'meal', 'meals'),
  days: (v) => plural(v, 'day', 'days'),
  near: (v) => `Near ${v}`,
  nearTarget: (name, kcal, protein) =>
    `Inside ${name}’s target: ${kcal} kcal${protein ? `, ${protein} g protein` : ''}`,
  results: 'Results',
  recent: 'Last used',
  widerPlain: 'A little further',
  widerTarget: 'Close to the target, with one number a little further',
  noGoal: 'Same number, no goal set yet',
  noGoalMark: (goal) => `Mark as ${goal}`,
  byName: 'The number is in the name, but the food adds up to something else',
  someDays: 'Not every day stays inside the limit',
  brokenDay: (day, value) => `${day}: ${value}`,
  show: 'Show',
  more: (v) => `Show ${num(v)} more`,
  which: (w) =>
    w.kind === 'rest'
      ? 'Rest day'
      : w.kind === 'training'
        ? 'Training day'
        : w.kind === 'average'
          ? 'Average'
          : w.kind === 'one-day'
            ? `Day ${w.index + 1}`
            : '',
  version: (v) => `Version ${v}`,
  oldVersion: (v, now) => `Version ${v}, now ${now} kcal`,
  used: (times, when) =>
    times
      ? `Used ${plural(times, 'time', 'times')}, last ${when}`
      : 'Not used yet',
  updated: (when) => `Last version ${when}`,
  noneTitle: 'No plan has all of that together',
  noneOne: 'No plan like that',
  noneBody: 'Drop a word and you get:',
  noneBodyMany: 'One word is not enough. Drop these and you get:',
  noneAll: 'Clear everything and start again',
  without: (word) => `Without “${word}”`,
  emptyTitle: 'No templates yet',
  emptyBody:
    'Open any plan you made for a client and save it as a template. Its name, calories and meals fill in by themselves.',
  emptyAction: 'Create a template',
  emptyClients: 'No published client plans here yet',
  fromClients: 'Search client plans',
  loading: 'Loading plans',
  errorTitle: 'Unable to load plans',
  errorBody:
    'The connection dropped or the server did not answer. Your words are still here.',
  retry: 'Try again',
  deniedTitle: 'Client plans are not available to you',
  deniedBody:
    'You need coaching access in this workspace. Ask the workspace owner for it.',
  unreadable:
    'One of its foods was removed from the library, so the total is unknown',
  unreadableShort: 'Total unknown',
  goalNone: 'No goal',
  setGoal: 'Set the goal',
  target: (name) => `${name}’s target`,
  fromTarget: 'from target',
  writtenTarget: (v) => `Target written in the plan: ${v}`,
  alternatives: (v) => plural(v, 'alternative', 'alternatives'),
  trainingOnly: 'Training days only',
  dislikes: (name, food) => `${name} dislikes ${food}`,
  excludedAlt: (food) => `${food} is still among the alternatives`,
  use: 'Use this plan',
  useDay: 'Add the whole day',
  useMeals: (v) => `Add ${plural(v, 'meal', 'meals')}`,
  useAdjust: 'Use and fit',
  mealsHint: 'Only want some meals? Tick them',
  copyOfTemplate: 'A separate copy. The template does not change.',
  copyOfClient: (name, kept) =>
    kept
      ? `Food, amounts and ${plural(kept, 'note', 'notes')} you ticked. The rest stays with ${name}.`
      : `Food and amounts only. Notes and targets of ${name} stay behind.`,
  adjustHint:
    'You review the suggested amounts first. Nothing changes without your approval.',
  draftNote:
    'The draft already has food. What you choose is added to it. Nothing is removed.',
  pickMeals: 'Choose meals',
  notesLeft: (v, name) =>
    `${plural(v, 'private note', 'private notes')} about ${name} will not be copied`,
  notesKeep: 'Tick the ones that are fine to copy',
  notesPrivate: 'The client’s targets and plan title also stay with them.',
  noteOf: { plan: 'Plan note', day: 'Day', meal: '', food: '' },
  edit: 'Edit',
  assign: 'Use with a client',
  duplicate: 'Duplicate',
  rename: 'Name, goal and tags',
  sortBy: 'Sort',
  archive: 'Archive',
  restore: 'Restore',
  tags: 'Tags',
  favourite: 'Add to favourites',
  unfavourite: 'Remove from favourites',
  saveTemplate: 'Save as template',
  actions: 'More actions',
  newTemplate: 'New template',
  archived: 'Archive',
  backToAll: 'Back to templates',
  archivedDone: (name) => `“${name}” archived`,
  restoredDone: (name) => `“${name}” restored`,
  undo: 'Undo',
  selected: (v) => `${plural(v, 'template', 'templates')} selected`,
  select: 'Select',
  done: 'Done',
  sort: {
    closest: 'Closest',
    recent: 'Last used',
    used: 'Most used',
    name: 'Name',
    kcal: 'Calories',
  },
  removeWord: 'Remove',
  asText: 'Read as plain text',
  assumed: 'Assumed',
  corrected: (word) => `Read as “${word}”`,
  about: 'About',
  under: 'Under',
  over: 'Over',
  exact: 'Exactly',
  range: (a, b) => `${a} to ${b}`,
  has: 'With',
  hasNot: 'Without',
  rule: {
    'high-protein': (v) => `${v} g of protein or more per 1,000 kcal`,
    'low-carb': (v) => `${v} g of carbs or less per 1,000 kcal`,
  },
  tagRule: 'A tag added by a coach. Not an allergy guarantee.',
  foodRule: 'Checks the food in the plan itself. Not an allergy guarantee.',
  field: {
    kcal: 'kcal',
    protein: 'protein',
    carbs: 'carbs',
    fat: 'fat',
    meals: 'meals',
    days: 'days',
  },
  save: {
    title: 'Save as template',
    details: 'Name, goal and tags',
    update: 'Save',
    name: 'Name',
    goal: 'Goal',
    goalFrom: (name) => `From ${name}’s goal`,
    tags: 'Tags, if you like',
    addTag: 'New tag',
    knows: 'Read from the plan',
    fromClient: (name, kept) =>
      kept
        ? `Keeps ${plural(kept, 'note', 'notes')} you ticked. The name ${name}, other notes and targets are left out.`
        : `The name ${name}, notes and targets are not saved in the template.`,
    submit: 'Save template',
    saved: 'Saved',
    open: 'Open it',
  },
  keys: {
    move: 'move',
    use: 'use',
    assign: 'use',
    word: 'complete',
    source: 'switch source',
    actions: 'actions',
    close: 'close',
  },
  close: 'Close',
  back: 'Back',
  slots: {
    breakfast: 'Breakfast',
    snack: 'Snack',
    lunch: 'Lunch',
    training: 'Around training',
    dinner: 'Dinner',
    suhoor: 'Suhoor',
  },
  fitting: {
    dayOf: (name) => `${name}’s day`,
    newDay: 'New day',
    takeAll: 'Take the whole day',
    taken: 'Whole day taken',
    emptySlot: 'Choose from the row',
    from: (name) => `From ${name}`,
    remaining: (v) => `${v} left`,
    over: (v) => `${v} over`,
    onTarget: 'On target',
    onAsked: (v) => `On ${v}`,
    short: (v) => `${v} g protein short`,
    extra: (v) => `${v} g protein extra`,
    noTarget: 'Set calories to see what is left',
    clear: 'Empty the day',
    apply: 'Use this day',
    applyFit: 'Use and fit',
    use: 'Use with a client',
    howTo: 'Press any meal to build a new day from several templates',
    wholePlan: (v) => `Use all ${num(v)} days`,
    saveDay: 'Save day as template',
    saveShort: 'Save',
    shelf: 'Templates by calories',
    lighter: 'Lighter',
    heavier: 'Heavier',
    nothing: 'None',
    shuffle: 'Back to one plan',
    lock: 'Keep',
    locked: 'Kept',
    order: 'Closest first',
    swipe: 'Swipe any meal to change it',
    includes: 'Part of the day',
  },
};

export type Copy = typeof ar;
export const discoveryCopy = (locale: Locale): Copy =>
  locale === 'ar' ? ar : en;

/** "من 3 أيام", counted in days so it reads like speech. `now` keeps samples and tests stable. */
export function sinceWords(
  iso: string | null,
  locale: Locale,
  now: number,
): string {
  if (!iso) return '';
  const days = Math.max(0, Math.round((now - Date.parse(iso)) / 86_400_000));
  if (locale === 'ar') {
    if (days === 0) return 'النهارده';
    if (days === 1) return 'إمبارح';
    if (days < 14) return `من ${arCount(days, 'يوم', 'يومين', 'أيام', 'يوم')}`;
    if (days < 60)
      return `من ${arCount(Math.round(days / 7), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوع')}`;
    return `من ${arCount(Math.round(days / 30), 'شهر', 'شهرين', 'شهور', 'شهر')}`;
  }
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}
