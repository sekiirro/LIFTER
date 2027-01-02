/* Words of workout program discovery. Egyptian Arabic written first. On integration they move to lib/i18n/messages. */
import { count, days as daysText } from '../../workout-lab/words';
import { YOU, type Locale } from './program';
import {
  PARTS,
  gearName,
  nameOf,
  type Cond,
  type Order,
  type Span,
} from './conds';
import type { Split } from './facts';
import type { Gap } from './rank';

const T = {
  ar: {
    title: 'قوالب التمارين',
    fresh: 'قالب جديد',
    ask: 'اوصف البرنامج اللي محتاجه',
    askLabel: 'دوّر على برنامج',
    try: 'جرّب',
    recent: 'آخر بحث',
    forget: 'امسح آخر بحث',
    programs: 'برامج',
    ideas: 'كمّل بـ',
    enter: 'ثبّت',
    clear: 'امسح الكل',
    undo: 'ارجع',
    filter: 'فلتر',
    remove: 'شيل',
    fixed: (a: string, b: string) => `فهمنا “${a}” على إنها “${b}”`,
    lost: (s: string) => `“${s}” مش واضحة`,
    found: (n: number) =>
      count(n, 'ar', ['برنامج واحد', 'برنامجين', 'برامج', 'برنامج'], ['', '']),
    of: (n: number, all: number) => `${n} من ${all}`,
    order: {
      match: 'الأنسب الأول',
      short: 'الأقصر الأول',
      long: 'الأطول الأول',
      high: 'الأكتر مجموعات الأول',
      low: 'الأقل مجموعات الأول',
      new: 'الأحدث الأول',
      name: 'بالاسم',
    },
    why: {
      match:
        'الترتيب بمجموعات العضلات اللي طلبتها في الأسبوع. لو أكتر من عضلة، البرنامج المتوازن بينهم بيسبق.',
      plus: ' وبعدها مدة التمرينة.',
    },
    minutes: (n: number) => `${n} د`,
    usual: 'التمرينة في المتوسط',
    longest: 'أطول يوم',
    week: 'في الأسبوع',
    sets: 'مجموعة',
    weekly: 'مجموعات الأسبوع',
    setsOf: (n: number) =>
      count(n, 'ar', ['مجموعة', 'مجموعتين', 'مجموعات', 'مجموعة'], ['', '']),
    front: 'قدام',
    back: 'ورا',
    whole: 'الأسبوع كله',
    rest: 'راحة',
    day: (n: number) => `يوم ${n}`,
    emptyDay: 'لسه فاضي',
    press: 'اضغط على عضلة عشان تطلبها',
    asked: 'مطلوبة',
    leftOut: 'مش عايزها',
    more: 'ركّز عليها',
    much: 'فوليوم عالي',
    keep: (n: string) => `${n} مجموعة أو أكتر`,
    twice: 'مرتين في الأسبوع أو أكتر',
    out: 'من غيرها',
    drop: 'سيبها',
    assign: 'مسودة لعميل',
    edit: 'عدّل',
    compare: 'قارن',
    menu: 'أكتر',
    duplicate: 'اعمل نسخة',
    rename: 'غيّر الاسم',
    delete: 'امسح القالب',
    comparing: 'اختار برنامج تاني من القايمة',
    stop: 'اقفل المقارنة',
    swap: 'خلّيه الأساسي',
    against: 'الفرق عن',
    moreOf: 'أكتر',
    lessOf: 'أقل',
    reference: 'المرجع',
    this: 'المختار',
    dayScale: (s: string) => `مجموعات ${s}`,
    showMore: 'برامج أكتر',
    savedIn: 'آخر حفظ',
    previewing: 'معاينة',
    avg: 'د في المتوسط',
    muscles: 'العضلات',
    longestShort: (n: number) => `أطول يوم ${n} د`,
    unsaidNot: 'مش موجود في أي برنامج، فمفيش حاجة تتشال.',
    same: 'نفس الأرقام',
    prevOne: 'البرنامج اللي قبله',
    nextOne: 'البرنامج اللي بعده',
    prev: 'اليوم اللي قبله',
    next: 'اليوم اللي بعده',
    shut: 'اقفل اليوم',
    note: 'ملاحظة القالب',
    by: (s: string) => (s === YOU ? 'إنت اللي حفظته' : `حفظه ${s}`),
    gone: (n: number) =>
      count(
        n,
        'ar',
        [
          'تمرين خرج من المكتبة',
          'تمرينين خرجوا من المكتبة',
          'تمارين خرجت من المكتبة',
          'تمرين خرج من المكتبة',
        ],
        ['', ''],
      ),
    goneTitle: 'مبقاش في المكتبة',
    goneSay:
      'مش هتقدر تعمل منه مسودة غير لما تختار بديل. الاختيار بيتحفظ كنسخة جديدة من القالب.',
    noExercise: 'مفيش تمرين بالاسم ده في المكتبة.',
    openEditor: 'افتح المحرر',
    replaced: 'التمرين اتبدّل، واتحفظت نسخة جديدة',
    replaceFailed: 'البديل ما اتحفظش. القالب زي ما هو.',
    empties: (n: number) =>
      count(
        n,
        'ar',
        ['يوم لسه فاضي', 'يومين لسه فاضيين', 'أيام لسه فاضية', 'يوم لسه فاضي'],
        ['', ''],
      ),
    noneTitle: 'مفيش برنامج فيه كل ده',
    noneSay: 'دي أقرب خطوات ترجّع نتايج:',
    noneOf: 'مفيش خطوة واحدة تكفي. شيل أكتر من شرط.',
    without: (s: string) => `من غير شرط “${s}”`,
    instead: (s: string) => `خلّيها “${s}”`,
    unsaid: (s: string) => `“${s}” مش مكتوبة في أي برنامج`,
    unsaidSay:
      'مبتفلترش. الهدف والمستوى مش محفوظين مع البرامج، فبندوّر عليهم في الاسم والملاحظة بس.',
    hard: 'شرط',
    soft: 'بيرتب',
    levels: { focus: 'تركيز', high: 'فوليوم عالي' },
    levelSay: 'لازم البرنامج يمرّنها، والأكتر بيطلع الأول.',
    least: 'أقل عدد مجموعات في الأسبوع',
    most: 'أكتر عدد مجموعات في الأسبوع',
    often: 'كام مرة في الأسبوع',
    any: 'أي',
    exactly: 'بالظبط',
    orMore: 'أو أكتر',
    each: 'أطول يوم',
    average: 'المتوسط',
    timeSay: {
      each: 'مفيش يوم في البرنامج هيعدّي الوقت ده.',
      average: 'متوسط الأيام. ممكن يوم يعدّي الوقت ده.',
    },
    with: 'فيه',
    withoutIt: 'من غيره',
    only: 'بس',
    matched: (n: number) =>
      count(n, 'ar', ['تمرين واحد', 'تمرينين', 'تمارين', 'تمرين'], ['', '']),
    onlySay: 'تمارين وزن الجسم مسموحة دايماً.',
    split: 'التقسيمة',
    splitSay: 'بنعرفها من اللي كل يوم بيمرّنه أو من اسمه.',
    dayCount: 'أيام التدريب',
    time: 'الوقت',
    gear: 'المعدات',
    gearSay: 'عندنا دول بس',
    orderBy: 'الترتيب',
    savedBy: 'اللي حفظه',
    unfinished: 'فيه أيام فاضية',
    done: 'تمام',
    keys: 'اختصارات الصفحة',
    keysSingle: 'اختصارات بحرف واحد',
    keysSingleSub: 'اقفلها لو بتستخدم قارئ شاشة أو أوامر صوتية.',
    keysAll: 'اختصارات LIFTER كلها',
    body: 'الجسم',
    bodySay: 'العضلات ومجموعات كل واحدة في الأسبوع',
    list: 'البرامج',
    others: 'باقي البرامج',
    selected: (s: string, a: number, b: number) => `${s}، ${a} من ${b}`,
    loading: 'بنحمّل البرامج',
    scale: (n: number) => `من ${n} مجموعة في الأسبوع`,
    key: 'مجموعات في الأسبوع. العضلة اللي بتساعد بتتحسب نص.',
    direct: (a: string, b: string) => `${a} مباشر، ${b} مساعد`,
    onlyA: 'هنا بس',
    turn: 'لفّ الجسم',
    fromBack: 'من ورا',
    fromFront: 'من قدام',
  },
  en: {
    title: 'Workout templates',
    fresh: 'New template',
    ask: 'Describe the program you need',
    askLabel: 'Find a program',
    try: 'Try',
    recent: 'Recent',
    forget: 'Clear recent searches',
    programs: 'Programs',
    ideas: 'Continue with',
    enter: 'Keep',
    clear: 'Clear all',
    undo: 'Undo',
    filter: 'Filter',
    remove: 'Remove',
    fixed: (a: string, b: string) => `“${a}” was read as “${b}”`,
    lost: (s: string) => `“${s}” is not clear`,
    found: (n: number) => (n === 1 ? '1 program' : `${n} programs`),
    of: (n: number, all: number) => `${n} of ${all}`,
    order: {
      match: 'Best match first',
      short: 'Shortest first',
      long: 'Longest first',
      high: 'Most sets first',
      low: 'Fewest sets first',
      new: 'Newest first',
      name: 'By name',
    },
    why: {
      match:
        'Ordered by weekly sets for the muscles you asked for. With more than one muscle, balanced programs come first.',
      plus: ' Session length comes next.',
    },
    minutes: (n: number) => `${n} min`,
    usual: 'Average session',
    longest: 'Longest day',
    week: 'a week',
    sets: 'sets',
    weekly: 'Sets a week',
    setsOf: (n: number) => (n === 1 ? '1 set' : `${n} sets`),
    front: 'Front',
    back: 'Back',
    whole: 'Whole week',
    rest: 'Rest',
    day: (n: number) => `Day ${n}`,
    emptyDay: 'Empty',
    press: 'Press a muscle to ask for it',
    asked: 'Asked for',
    leftOut: 'Left out',
    more: 'Focus on it',
    much: 'High volume',
    keep: (n: string) => `${n} sets or more`,
    twice: 'Twice a week or more',
    out: 'Leave it out',
    drop: 'Stop asking',
    assign: 'Draft for a client',
    edit: 'Edit',
    compare: 'Compare',
    menu: 'More',
    duplicate: 'Duplicate',
    rename: 'Rename',
    delete: 'Delete template',
    comparing: 'Choose another program from the list',
    stop: 'Close comparison',
    swap: 'Make it the first',
    against: 'Compared with',
    moreOf: 'More sets',
    lessOf: 'Fewer sets',
    reference: 'Reference',
    this: 'Selected',
    dayScale: (s: string) => `Sets in ${s}`,
    showMore: 'More programs',
    savedIn: 'Last saved',
    previewing: 'Preview',
    avg: 'min avg',
    muscles: 'Muscles',
    longestShort: (n: number) => `longest ${n} min`,
    unsaidNot: 'No program has it, so nothing is left out.',
    same: 'Same totals',
    prevOne: 'Previous program',
    nextOne: 'Next program',
    prev: 'Day before',
    next: 'Next day',
    shut: 'Close day',
    note: 'Template note',
    by: (s: string) => (s === YOU ? 'Saved by you' : `Saved by ${s}`),
    gone: (n: number) =>
      n === 1
        ? '1 exercise left the library'
        : `${n} exercises left the library`,
    goneTitle: 'No longer in the library',
    goneSay:
      'It cannot be drafted for a client until you choose a replacement. Choosing one saves a new version of the template.',
    noExercise: 'The library has no exercise by this name.',
    openEditor: 'Open the editor',
    replaced: 'Exercise replaced and saved as a new version',
    replaceFailed: 'The replacement was not saved. The template is unchanged.',
    empties: (n: number) =>
      n === 1 ? '1 day is empty' : `${n} days are empty`,
    noneTitle: 'No program has all of this',
    noneSay: 'The closest steps that bring results:',
    noneOf: 'No single step is enough. Remove more than one condition.',
    without: (s: string) => `Without “${s}”`,
    instead: (s: string) => `Make it “${s}”`,
    unsaid: (s: string) => `No program says “${s}”`,
    unsaidSay:
      'It filters nothing. Goals and levels are not saved with programs, so only names and notes are searched.',
    hard: 'Must',
    soft: 'Orders',
    levels: { focus: 'Focus', high: 'High volume' },
    levelSay: 'The program must train it, and more of it comes first.',
    least: 'Fewest sets a week',
    most: 'Most sets a week',
    often: 'Times a week',
    any: 'Any',
    exactly: 'Exactly',
    orMore: 'Or more',
    each: 'Longest day',
    average: 'Average',
    timeSay: {
      each: 'No day of the program goes over this.',
      average: 'The average of its days. One day may go over.',
    },
    with: 'With it',
    withoutIt: 'Without it',
    only: 'Only this',
    matched: (n: number) => (n === 1 ? '1 exercise' : `${n} exercises`),
    onlySay: 'Bodyweight exercises are always allowed.',
    split: 'Split',
    splitSay: 'Read from what each day trains or from its name.',
    dayCount: 'Training days',
    time: 'Time',
    gear: 'Equipment',
    gearSay: 'Only what we have',
    orderBy: 'Order',
    savedBy: 'Saved by',
    unfinished: 'Has empty days',
    done: 'Done',
    keys: 'Shortcuts on this page',
    keysSingle: 'Single-key shortcuts',
    keysSingleSub: 'Turn them off if you use a screen reader or voice control.',
    keysAll: 'All LIFTER shortcuts',
    body: 'Body',
    bodySay: 'Muscles and the weekly sets of each',
    list: 'Programs',
    others: 'Other programs',
    selected: (s: string, a: number, b: number) => `${s}, ${a} of ${b}`,
    loading: 'Loading programs',
    scale: (n: number) => `${n}+ sets a week`,
    key: 'Sets a week. A helping muscle counts half.',
    direct: (a: string, b: string) => `${a} direct, ${b} helping`,
    onlyA: 'Only here',
    turn: 'Turn the body',
    fromBack: 'Seen from behind',
    fromFront: 'Seen from the front',
  },
};
export type Say = (typeof T)['en'];
export const sayOf = (l: Locale): Say => T[l] as Say;

export const SPLITS: Record<Split, Record<Locale, string>> = {
  ul: { en: 'Upper / Lower', ar: 'علوي / سفلي' },
  ppl: { en: 'Push / Pull / Legs', ar: 'دفع / سحب / رجل' },
  full: { en: 'Full body', ar: 'فول بودي' },
  single: { en: 'One muscle a day', ar: 'عضلة كل يوم' },
};
export const part = (m: string, l: Locale) => PARTS[m]?.[l] ?? m;
export const num = (n: number) => String(Math.round(n * 2) / 2);
const often = (s: Span, l: Locale) => {
  const n = s.min ?? s.max ?? 0,
    more = s.max === null;
  if (s.max !== null && s.min !== s.max)
    return s.min === null
      ? l === 'ar'
        ? `لحد ${n} مرات في الأسبوع`
        : `up to ${n}× a week`
      : l === 'ar'
        ? `${n} لـ ${s.max} مرات في الأسبوع`
        : `${n} to ${s.max}× a week`;
  if (l === 'ar') {
    const t = n === 1 ? 'مرة' : n === 2 ? 'مرتين' : `${n} مرات`;
    return `${t} في الأسبوع${more ? ' أو أكتر' : ''}`;
  }
  return `${n}×${more ? ' or more' : ''} a week`;
};
const setsText = ({ min, max }: Span, l: Locale) => {
  const ar = l === 'ar';
  if (max === null) return ar ? `${num(min!)}+ مجموعة` : `${num(min!)}+ sets`;
  if (min === null)
    return ar ? `لحد ${num(max)} مجموعة` : `up to ${num(max)} sets`;
  return ar
    ? `${num(min)} لـ ${num(max)} مجموعة`
    : `${num(min)} to ${num(max)} sets`;
};
/** A condition, in as few words as say it. */
export function condText(c: Cond, l: Locale): string {
  const ar = l === 'ar';
  switch (c.k) {
    case 'split': {
      const s = c.v.map((v) => SPLITS[v][l]).join(ar ? ' أو ' : ' or ');
      return c.not ? (ar ? `مش ${s}` : `Not ${s}`) : s;
    }
    case 'days': {
      const { min, max } = c.v;
      if (min === max) return daysText(min ?? 0, l);
      if (max === null)
        return ar ? `${daysText(min!, l)} أو أكتر` : `${min}+ days`;
      if (min === null)
        return ar ? `لحد ${daysText(max, l)}` : `Up to ${max} days`;
      return ar ? `${min} لـ ${max} أيام` : `${min} to ${max} days`;
    }
    case 'time': {
      const { min, max } = c.v;
      const n =
        max === null
          ? ar
            ? `${min} د أو أكتر`
            : `${min}+ min`
          : min === null
            ? ar
              ? `لحد ${max} د`
              : `Up to ${max} min`
            : ar
              ? `${min} لـ ${max} د`
              : `${min} to ${max} min`;
      if (c.per === 'each' && min !== null)
        return ar ? `أطول يوم ${n}` : `Longest day ${n}`;
      if (c.per === 'each')
        return ar
          ? `كل يوم ${n}`
          : `Every day ${n[0]!.toLowerCase()}${n.slice(1)}`;
      return `${n}${c.per === 'average' ? (ar ? ' في المتوسط' : ' on average') : ''}`;
    }
    case 'muscle': {
      const m = part(c.m, l),
        more = [
          c.level === 'high'
            ? ar
              ? 'فوليوم عالي'
              : 'high volume'
            : c.level === 'low'
              ? ar
                ? 'فوليوم قليل'
                : 'low volume'
              : '',
          c.sets ? setsText(c.sets, l) : '',
          c.times ? often(c.times, l) : '',
        ].filter(Boolean);
      return more.length
        ? `${m}${ar ? '، ' : ', '}${more.join(ar ? '، ' : ', ')}`
        : ar
          ? `تركيز ${m}`
          : `${m} focus`;
    }
    case 'total': {
      const n = setsText(c.v, l);
      return ar
        ? `${n} في الأسبوع`
        : `${n[0]!.toUpperCase()}${n.slice(1)} a week`;
    }
    case 'skip':
      return ar ? `من غير ${part(c.m, l)}` : `No ${part(c.m, l).toLowerCase()}`;
    case 'exercise': {
      const n = nameOf(c.ids, c.said, l);
      return c.not
        ? ar
          ? `من غير ${n}`
          : `No ${n}`
        : ar
          ? `فيه ${n}`
          : `Has ${n}`;
    }
    case 'gear': {
      const n = c.v.map((g) => gearName(g, l)).join(ar ? ' و' : ' + ');
      return c.how === 'only'
        ? ar
          ? `${n} بس`
          : `${n} only`
        : c.how === 'not'
          ? ar
            ? `من غير ${n}`
            : `No ${n.toLowerCase()}`
          : ar
            ? `فيه ${n}`
            : `Has ${n.toLowerCase()}`;
    }
    case 'order':
      return T[l].order[c.v as Order];
    case 'text':
      return c.not ? (ar ? `من غير “${c.v}”` : `Not “${c.v}”`) : `“${c.v}”`;
    case 'by':
      return T[l].by(c.v);
    case 'saved':
      return ar
        ? `محفوظ آخر ${c.v === 7 ? '7 أيام' : `${c.v} يوم`}`
        : `Saved in the last ${c.v} days`;
    case 'unfinished':
      return T[l].unfinished;
  }
}
export function gapText(g: Gap, l: Locale): string {
  const ar = l === 'ar',
    n = num(Math.abs(g.by)),
    up = g.by > 0;
  if (g.m === 'time')
    return ar
      ? `${n} د ${up ? 'أطول' : 'أقصر'}`
      : `${n} min ${up ? 'longer' : 'shorter'}`;
  if (g.m === 'days')
    return ar
      ? `${daysText(Math.abs(g.by), l)} ${up ? 'زيادة' : 'أقل'}`
      : `${n} ${Math.abs(g.by) === 1 ? 'day' : 'days'} ${up ? 'more' : 'fewer'}`;
  const m =
    g.m === 'sets'
      ? ''
      : ar
        ? ` ${part(g.m, l)}`
        : ` ${part(g.m, l).toLowerCase()}`;
  return ar
    ? `${n} مجموعة${m} ${up ? 'زيادة' : 'أقل'}`
    : `${n} ${up ? 'more' : 'fewer'}${m} ${n === '1' ? 'set' : 'sets'}`;
}
