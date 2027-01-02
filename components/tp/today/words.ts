import { DAY, type Cal, type Item, type Kind } from './model';

export type Lang = 'ar' | 'en';
type Pair = { ar: string; en: string };
const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (t: number) => {
  const m = ((Math.round(t) % DAY) + DAY) % DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
export const num = (n: number) => n.toLocaleString('en-US');
export const first = (name: string) => name.split(' ')[0]!;

/* Sunday first, as JavaScript counts. */
const WD: Pair[] = [
  { ar: 'الأحد', en: 'Sun' },
  { ar: 'الاتنين', en: 'Mon' },
  { ar: 'التلات', en: 'Tue' },
  { ar: 'الأربع', en: 'Wed' },
  { ar: 'الخميس', en: 'Thu' },
  { ar: 'الجمعة', en: 'Fri' },
  { ar: 'السبت', en: 'Sat' },
];
/** As the days are said out loud, short enough for seven in a phone's width. */
const SHORT = ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
const MONTHS: Pair[] = [
  { ar: 'يناير', en: 'Jan' },
  { ar: 'فبراير', en: 'Feb' },
  { ar: 'مارس', en: 'Mar' },
  { ar: 'أبريل', en: 'Apr' },
  { ar: 'مايو', en: 'May' },
  { ar: 'يونيو', en: 'Jun' },
  { ar: 'يوليو', en: 'Jul' },
  { ar: 'أغسطس', en: 'Aug' },
  { ar: 'سبتمبر', en: 'Sep' },
  { ar: 'أكتوبر', en: 'Oct' },
  { ar: 'نوفمبر', en: 'Nov' },
  { ar: 'ديسمبر', en: 'Dec' },
];
const LONG_EN = {
  day: [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ],
  month: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};
/** The date `day` days from today, as plain calendar numbers. */
const dateOf = (cal: Cal, day: number) =>
  new Date(Date.parse(`${cal.today}T00:00:00Z`) + day * 86_400_000);
export const weekday = (cal: Cal, day: number, l: Lang) =>
  WD[dateOf(cal, day).getUTCDay()]![l];
export const dateNo = (cal: Cal, day: number) => dateOf(cal, day).getUTCDate();
export const weekdayShort = (cal: Cal, day: number, l: Lang) =>
  l === 'ar' ? SHORT[dateOf(cal, day).getUTCDay()]! : weekday(cal, day, l);
/** "31 ديسمبر", "Dec 31". */
export const dateShort = (cal: Cal, l: Lang) => {
  const d = dateOf(cal, 0);
  const m = MONTHS[d.getUTCMonth()]![l];
  return l === 'ar' ? `${d.getUTCDate()} ${m}` : `${m} ${d.getUTCDate()}`;
};
/** "الخميس 31 ديسمبر", "Thursday, December 31". */
export const dateLong = (cal: Cal, l: Lang) => {
  const d = dateOf(cal, 0);
  return l === 'ar'
    ? `${WD[d.getUTCDay()]!.ar} ${dateShort(cal, l)}`
    : `${LONG_EN.day[d.getUTCDay()]}, ${LONG_EN.month[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
/** "14:30", "Tomorrow 09:00", "Tue 11:40": the day is named as soon as it is not today. */
export function when(cal: Cal, t: number, l: Lang) {
  const d = Math.floor(t / DAY);
  if (d === 0) return clock(t);
  if (d === 1) return `${l === 'ar' ? 'بكره' : 'Tomorrow'} ${clock(t)}`;
  if (d === -1) return `${l === 'ar' ? 'امبارح' : 'Yesterday'} ${clock(t)}`;
  if (Math.abs(d) < 7) return `${weekday(cal, d, l)} ${clock(t)}`;
  const x = dateOf(cal, d);
  const m = MONTHS[x.getUTCMonth()]![l];
  return l === 'ar' ? `${x.getUTCDate()} ${m}` : `${m} ${x.getUTCDate()}`;
}
/** One date in both languages: "24 ديسمبر", "Dec 24". */
export const dateOn = (cal: Cal, day: number): Pair & { short: string } => {
  const d = dateOf(cal, day);
  const m = MONTHS[d.getUTCMonth()]!;
  return {
    ar: `${d.getUTCDate()} ${m.ar}`,
    en: `${m.en} ${d.getUTCDate()}`,
    /* Day and month as they are written in Egypt, for a panel too narrow for the month's name. */
    short: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
  };
};
/** Minutes that really passed between two times of the wall clock; they differ only across a change of summer time. */
export const gap = (cal: Cal, from: number, to: number) =>
  to -
  from -
  (cal.shifts ?? []).reduce(
    (sum, s) =>
      sum +
      (from < s.at && to >= s.at ? s.by : 0) -
      (to < s.at && from >= s.at ? s.by : 0),
    0,
  );

const AR = {
  m: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
  h: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  d: ['يوم', 'يومين', 'أيام', 'يوم'],
} as const;
const EN = {
  m: ['min', 'min'],
  h: ['hour', 'hours'],
  d: ['day', 'days'],
} as const;
/** A length as number and unit. Arabic says one and two as a word, so then there is no number. */
export function span(min: number, l: Lang): { n: string; unit: string } {
  const a = Math.abs(Math.round(min));
  const [u, v]: ['m' | 'h' | 'd', number] =
    a < 60
      ? ['m', a]
      : a < 2 * DAY
        ? ['h', Math.floor(a / 60)]
        : ['d', Math.floor(a / DAY)];
  if (l === 'en') return { n: String(v), unit: EN[u][v === 1 ? 0 : 1] };
  if (v === 1 || v === 2) return { n: '', unit: AR[u][v - 1]! };
  return { n: String(v), unit: AR[u][v <= 10 && v > 0 ? 2 : 3] };
}
export const long = (min: number, l: Lang) => {
  const s = span(min, l);
  return s.n ? `${s.n} ${s.unit}` : s.unit;
};

export const W = {
  title: { ar: 'النهارده', en: 'Today' },
  noneWait: { ar: 'مفيش حاجة مستنية', en: 'nothing waiting' },
  waiting: { ar: 'مستنيينك', en: 'waiting for you' },
  late: { ar: 'متأخرة', en: 'Overdue' },
  today: { ar: 'ميعادها النهارده', en: 'Due today' },
  todayS: { ar: 'النهارده', en: 'Today' },
  later: { ar: 'بعدين', en: 'Later' },
  done: { ar: 'خلصت', en: 'Done' },
  nextDue: { ar: 'أقرب ميعاد', en: 'Next due' },
  tasksOf: { ar: 'مهام العميل', en: 'What they wait for' },
  oldest: { ar: 'أقدمها من', en: 'oldest by' },
  next: { ar: 'أقربها', en: 'next at' },
  noDue: { ar: 'ملهاش ميعاد', en: 'no deadline' },
  ofThem: { ar: 'منها', en: 'with' },
  last: { ar: 'آخرها', en: 'last at' },
  lineAll: { ar: 'بالدور', en: 'In order' },
  everyone: { ar: 'كل المستنيين', en: 'Everyone waiting' },
  nowBig: { ar: 'دلوقتي', en: 'Now' },
  left: { ar: 'فاضل', en: 'left' },
  behind: { ar: 'متأخرة', en: 'late' },
  since: { ar: 'مستني من', en: 'waiting' },
  sent: { ar: 'اتبعتت', en: 'Sent' },
  yours: { ar: 'بقت عليك من', en: 'Yours since' },
  begun: { ar: 'بدأ ميعادها', en: 'Started' },
  due: { ar: 'آخر ميعاد', en: 'Deadline' },
  dueWas: { ar: 'كان ميعادها', en: 'Was due' },
  answers: { ar: 'أهم الإجابات', en: 'Key answers' },
  note: { ar: 'رسالة العميل', en: 'Client’s note' },
  hideAnswers: { ar: 'اقفل الإجابات', en: 'Hide answers' },
  review: { ar: 'راجع المتابعة', en: 'Review check-in' },
  write: { ar: 'اكتب الخطة', en: 'Write the plan' },
  pick: { ar: 'اختار بديل في الخطة', en: 'Choose in the plan' },
  file: { ar: 'افتح الملف', en: 'Client file' },
  telegram: { ar: 'تيليجرام', en: 'Telegram' },
  noTelegram: {
    ar: 'مفيش يوزر تيليجرام متسجل.',
    en: 'No Telegram username on file.',
  },
  also: { ar: 'وكمان', en: 'Also' },
  before: { ar: 'قبل النهارده', en: 'Before today' },
  after: { ar: 'بعد النهارده', en: 'After today' },
  days: { ar: 'الأيام الجاية', en: 'Coming days' },
  sansCheckin: { ar: 'من غير المتابعات', en: 'without check-ins' },
  sansPlan: { ar: 'من غير الخطط', en: 'without plans' },
  free: { ar: 'مفيش مواعيد اليوم ده', en: 'Nothing due that day' },
  food: { ar: 'طلبات تغيير أكل', en: 'Food change requests' },
  noFood: { ar: 'مفيش طلبات أكل دلوقتي', en: 'No food requests right now' },
  prepared: { ar: 'متحضّر، لسه ما اتنشرش', en: 'Prepared, not published yet' },
  publish: { ar: 'كمّل وانشر', en: 'Finish & publish' },
  owed: { ar: 'محتاجين تكلمهم', en: 'Need a message' },
  owedSub: {
    ar: 'استمارات فات ميعادها عند العميل',
    en: 'Forms overdue on the client’s side',
  },
  must: { ar: 'إجبارية', en: 'required' },
  noOwed: { ar: 'مفيش استمارات متأخرة', en: 'No overdue forms' },
  overdue: { ar: 'فات ميعادها من', en: 'overdue by' },
  all: { ar: 'اعرض الكل', en: 'Show all' },
  more: { ar: 'اللي بعدهم', en: 'Next people' },
  prev: { ar: 'اللي قبلهم', en: 'Previous people' },
  of: { ar: 'من', en: 'of' },
  search: { ar: 'دوّر باسم العميل', en: 'Search by client name' },
  noneOf: { ar: 'مفيش حاجة من النوع ده', en: 'Nothing of this kind' },
  noMatch: { ar: 'مفيش حد بالاسم ده', en: 'Nobody by that name' },
  thenComes: { ar: 'اللي بعدهم', en: 'After them' },
  keyNext: { ar: 'العميل اللي بعده', en: 'Next client' },
  keyPrev: { ar: 'العميل اللي قبله', en: 'Previous client' },
  keyFind: { ar: 'دوّر في المستنيين', en: 'Search who is waiting' },
  allKinds: { ar: 'الكل', en: 'All' },
  wipe: { ar: 'امسح البحث', en: 'Clear search' },
  waitsShort: { ar: 'مستني', en: 'waiting' },
  wants: { ar: 'عايز يغيّر', en: 'Wants to change' },
  close: { ar: 'اقفل', en: 'Close' },
  retry: { ar: 'جرّب تاني', en: 'Try again' },
  trying: { ar: 'بنجرّب…', en: 'Trying…' },
  cantAll: {
    ar: 'مش قادرين نعرض شغلك دلوقتي',
    en: 'We can’t show your work right now',
  },
  restShown: {
    ar: 'اللي ظاهر هنا الباقي بس.',
    en: 'Only the rest is shown here.',
  },
  finished: { ar: 'اللي خلص النهارده', en: 'Finished today' },
  overdueForms: { ar: 'استمارات فات ميعادها', en: 'Overdue forms' },
  cantAnswers: {
    ar: 'مش قادرين نجيب الإجابات.',
    en: 'We couldn’t load the answers.',
  },
  answersDenied: {
    ar: 'مش مسموحلك تشوف إجابات الجيم ده.',
    en: 'You can’t see answers in this gym.',
  },
  answeredAlready: {
    ar: 'المتابعة دي اترد عليها خلاص.',
    en: 'This check-in has already been answered.',
  },
  answersNone: {
    ar: 'مفيش إجابات تتعرض في المتابعة دي.',
    en: 'This check-in has no answers to show.',
  },
  answersGone: {
    ar: 'المتابعة دي مبقتش موجودة.',
    en: 'This check-in is no longer there.',
  },
  doneByYou: { ar: 'خلّصت المهمة دي.', en: 'You’ve finished this one.' },
  notYours: {
    ar: 'المهمة دي مبقتش عليك.',
    en: 'This task is no longer yours.',
  },
  goneTask: {
    ar: 'المهمة دي مبقتش موجودة.',
    en: 'This task is no longer there.',
  },
  cantList: { ar: 'مش قادرين نجيب الباقي', en: 'We can’t load the rest' },
  cantFresh: {
    ar: 'مش قادرين نحدّث الأرقام دلوقتي.',
    en: 'We can’t refresh the numbers right now.',
  },
  cantCheckin: {
    ar: 'مش قادرين نعرض المتابعات',
    en: 'We can’t show check-ins',
  },
  cantPlan: { ar: 'مش قادرين نعرض الخطط', en: 'We can’t show plans' },
  cantFood: {
    ar: 'مش قادرين نعرض طلبات الأكل',
    en: 'We can’t show food requests',
  },
  cantOwed: {
    ar: 'مش قادرين نعرض الاستمارات',
    en: 'We can’t show overdue forms',
  },
  unknown: { ar: 'مش معروف دلوقتي', en: 'unknown right now' },
  atLeast: { ar: 'على الأقل', en: 'at least' },
  clear: { ar: 'مفيش حاجة مستنياك', en: 'Nothing is waiting for you' },
  clearSub: {
    ar: 'خلّصت كل اللي عليك النهارده.',
    en: 'You’ve finished everything due.',
  },
  emptySub: {
    ar: 'أول ما عميل يبعت متابعة هتلاقيها هنا.',
    en: 'When a client sends a check-in, it shows up here.',
  },
  remains: { ar: 'لسه باقي', en: 'still open' },
  mark: { ar: 'علّم إنها اتراجعت', en: 'Mark as reviewed' },
  standIn: {
    ar: 'هنا بتفتح شاشة المراجعة المشتركة زي ما هي.',
    en: 'The shared review opens here, unchanged.',
  },
  workoutPlan: { ar: 'خطة التمرين', en: 'Workout plan' },
  foodPlan: { ar: 'خطة الأكل', en: 'Nutrition plan' },
  delivered: { ar: 'اتسلّمت', en: 'Delivered' },
  missing: { ar: 'لسه', en: 'Not yet' },
  instead: { ar: 'البديل', en: 'Instead' },
  dayRing: { ar: 'يومك بالساعات', en: 'Your day by the hour' },
} satisfies Record<string, Pair>;
export type Word = keyof typeof W;

const KIND: Record<Kind, Pair> = {
  checkin: { ar: 'متابعة', en: 'Check-in' },
  plan: { ar: 'أول خطة', en: 'First plan' },
  food: { ar: 'تغيير أكل', en: 'Food change' },
};
export const kindName = (k: Kind, l: Lang) => KIND[k][l];
const MANY: Record<Kind, Pair> = {
  checkin: { ar: 'متابعات', en: 'check-ins' },
  plan: { ar: 'خطط', en: 'plans' },
  food: { ar: 'طلبات أكل', en: 'food requests' },
};
export const kindMany = (k: Kind, l: Lang) => MANY[k][l];
export const task = (i: Item, l: Lang) =>
  i.kind === 'checkin' && i.week
    ? l === 'ar'
      ? `متابعة أسبوع ${i.week}`
      : `Week ${i.week} check-in`
    : i.kind === 'checkin' && i.on
      ? l === 'ar'
        ? `متابعة ${i.on.ar}`
        : `${i.on.en} check-in`
      : i.kind === 'food' && i.food
        ? l === 'ar'
          ? `تغيير ${i.food.ar}`
          : `Change ${i.food.en}`
        : KIND[i.kind][l];
/** One word for a second task, where a phone has room for no more. */
export const kindShort = (k: Kind, l: Lang) =>
  ({
    checkin: { ar: 'متابعة', en: 'Check-in' },
    plan: { ar: 'خطة', en: 'Plan' },
    food: { ar: 'أكل', en: 'Food' },
  })[k][l];
export const brief = (i: Item, l: Lang) =>
  i.kind === 'checkin' && i.week
    ? l === 'ar'
      ? `أسبوع ${i.week}`
      : `Week ${i.week}`
    : i.kind === 'checkin' && i.on
      ? l === 'ar'
        ? i.on.short
        : i.on.en
      : i.kind === 'food' && l === 'en'
        ? 'Food'
        : KIND[i.kind][l];
/** What the clock says about one item, in one short line. */
export function urgency(i: Item, day: { now: number; cal: Cal }, l: Lang) {
  const since = long(gap(day.cal, i.from, day.now), l);
  if (i.due === null)
    return l === 'ar' ? `${W.since.ar} ${since}` : `waiting ${since}`;
  const off = long(gap(day.cal, i.due, day.now), l);
  if (i.due < day.now) return l === 'ar' ? `${off} تأخير` : `${off} late`;
  return l === 'ar' ? `فاضل ${off}` : `${off} left`;
}

/** Mockup only: what a press would open, said instead of done, so no invented name reaches a real account. */
export const OPENS = {
  telegram: (name: string, l: Lang) =>
    l === 'ar'
      ? `نموذج: هنا بتفتح محادثة ${name} على تيليجرام في نافذة جديدة.`
      : `Mockup: opens the Telegram chat with ${name} in a new window.`,
  file: (name: string, l: Lang) =>
    l === 'ar'
      ? `نموذج: هنا بيفتح ملف ${name}.`
      : `Mockup: opens the file of ${name}.`,
  publish: (name: string, l: Lang) =>
    l === 'ar'
      ? `نموذج: هنا بتفتح خطة أكل ${name} والبديل متحضّر فيها، تراجعه وتنشر.`
      : `Mockup: opens the nutrition plan of ${name} with the replacement in place, to check and publish.`,
  plan: (name: string, l: Lang) =>
    l === 'ar'
      ? `نموذج: هنا بتفتح خطة ${name} على الجزء الناقص.`
      : `Mockup: opens the plan of ${name} at the missing part.`,
  food: (name: string, l: Lang) =>
    l === 'ar'
      ? `نموذج: هنا بتفتح خطة أكل ${name} على الطلب نفسه عشان تختار البديل.`
      : `Mockup: opens the nutrition plan of ${name} at this request, to pick another food.`,
};

const counted = (
  n: number,
  one: string,
  two: string,
  few: string,
  many: string,
) =>
  n === 1
    ? one
    : n === 2
      ? two
      : `${num(n)} ${n % 100 > 2 && n % 100 < 11 ? few : many}`;
/** Tasks and people are two counts: one client may wait for two things. */
export const tasksN = (n: number, l: Lang) =>
  l === 'ar'
    ? counted(n, 'مهمة واحدة', 'مهمتين', 'مهام', 'مهمة')
    : `${num(n)} ${n === 1 ? 'task' : 'tasks'}`;
export const clientsN = (n: number, l: Lang) =>
  l === 'ar'
    ? counted(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')
    : `${num(n)} ${n === 1 ? 'client' : 'clients'}`;
export const formsN = (n: number, l: Lang) =>
  l === 'ar'
    ? counted(n, 'استمارة واحدة', 'استمارتين', 'استمارات', 'استمارة')
    : `${num(n)} ${n === 1 ? 'form' : 'forms'}`;
export const dueN = (n: number, l: Lang) =>
  l === 'ar'
    ? counted(n, 'ميعاد واحد', 'ميعادين', 'مواعيد', 'ميعاد')
    : `${num(n)} ${n === 1 ? 'deadline' : 'deadlines'}`;
/** "23 of 24 hours used": one unit when both share it. */
export function usedOf(gone: number, all: number, l: Lang) {
  const a = span(gone, l);
  const b = span(all, l);
  const same =
    a.n &&
    b.n &&
    (l === 'en'
      ? a.unit.replace(/s$/, '') === b.unit.replace(/s$/, '')
      : gone >= 60 === all >= 60 && gone >= 2 * DAY === all >= 2 * DAY);
  if (l === 'ar') return `راح ${same ? a.n : long(gone, l)} من ${long(all, l)}`;
  return `${same ? a.n : long(gone, l)} of ${long(all, l)} used`;
}

/** Units as they are stored, as they are said. */
export const unitWord = (u: string, l: Lang) =>
  l === 'ar'
    ? (({ kg: 'كجم', cm: 'سم', lb: 'رطل', '%': '%' } as Record<string, string>)[
        u
      ] ?? u)
    : u;
