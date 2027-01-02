/** Copy that belongs to the Platform Owner shell. Page names stay in lib/platform-owner/copy.ts. */
import type { Locale } from '../../../lib/design/preferences';

const en = {
  platform: 'LIFTER platform',
  role: 'Platform owner',
  nav: 'Platform navigation',
  navIn: 'Navigation in {name}',
  skip: 'Skip to content',
  search: 'Search',
  searchHint: 'Try “{example}”',
  example: 'payments nile',
  placeholder: 'Page, workspace, or both',
  clear: 'Clear',
  close: 'Close',
  collapse: 'Collapse sidebar',
  expand: 'Expand sidebar',
  inbox: 'Priorities',
  inboxN: 'Priorities, {n} unread',
  switchWs: 'Switch workspace',
  findWs: 'Find a workspace',
  noWs: 'No workspace matches “{q}”.',
  newWs: 'New workspace',
  waiting: '{n} waiting',
  in: 'in',
  across: 'across',
  prevWs: 'Previous workspace',
  nextWs: 'Next workspace',
  here: 'You’re here',
  look: 'Appearance',
  books: 'Plan books',
  home: 'Workspace overview',
  tabHome: 'Home',
  results: '{n} found',
  none: 'Nothing matches “{q}”.',
  noneHint: 'Try a page, a workspace, or both together.',
  secWaiting: 'Waiting for you',
  secRecent: 'Recent',
  secGo: 'Go to',
  secWs: 'Workspaces',
  secDo: 'Do',
  open: 'Open',
  move: 'Move',
  account: 'Account and preferences',
  language: 'Language',
  theme: 'Appearance',
  light: 'Light',
  dark: 'Dark',
  shortcuts: 'Keyboard shortcuts',
  settings: 'Settings',
  signOut: 'Sign out',
  scAnywhere: 'Anywhere',
  scThenLetter: 'Press G, then a letter',
  scSearch: 'Search and go',
  scSidebar: 'Show or hide the sidebar',
  scStep: 'Previous or next workspace, same page',
  scHelp: 'This list',
  scSingle: 'Single-key shortcuts',
  scSingleHint: 'Turn off if they clash with a screen reader or typing tool.',
  more: 'More',
  menu: 'All pages',
  preview: 'Prototype with synthetic data',
  topbar: 'Toolbar',
  everywhere: 'All workspaces',
  wholePlatform: 'Whole platform',
  putBack: 'Back to the whole platform',
  asksWs: 'Asks which workspace',
  chooseWs: 'Choose a workspace',
  whichWs: 'Which workspace?',
  openIn: 'Open {page} in…',
  needsOne: '{page} opens in one workspace.',
  stays: '{page} stays open when you switch.',
  seeAll: 'See all {n} workspaces',
  directory: 'All workspaces',
  onlyWaiting: 'Waiting',
  pin: 'Pin {name}',
  unpin: 'Unpin {name}',
  inside: 'Inside a workspace',
  enterOpens: 'Enter opens {name}',
  swipeHint: 'Switch workspace, now {name}',
  opening: 'Opening',
  stay: 'Stay in {name}',
  nowIn: 'You’re now in {name}',
  undo: 'Go back',
  toDark: 'Use dark appearance',
  toLight: 'Use light appearance',
  toArabic: 'العربية',
  scChoose: 'Choose a workspace',
  unsavedTitle: 'Leave without saving?',
  unsavedBody: 'Your changes in {page} for {name} aren’t saved yet.',
  unsavedStay: 'Keep editing',
  unsavedLeave: 'Discard and leave',
  since: 'Since {year}',
  gOverview: 'Overview',
  gWork: 'Work',
  gExperience: 'Experience',
  gMoney: 'Finance',
  gLibrary: 'Library',
  loadingWs: 'Opening workspace…',
  goneWs: 'Workspace unavailable',
  noWsYet: 'No workspaces yet',
  noWsYetHint: 'Create the first one and its card appears here.',
  wsFailed: 'Workspaces didn’t load.',
  retry: 'Try again',
  offline: 'You’re offline. Nothing here is lost; try again once you’re back.',
  slow: '{page} is taking longer than usual.',
  suspended: 'Suspended',
  archived: 'Archived',
  secClients: 'Clients in {name}',
  searching: 'Searching…',
  searchFailed: 'Some results couldn’t load.',
  signingOut: 'Signing out…',
  signOutFailed: 'Couldn’t sign out. Try again.',
  waitingIn: 'Waiting now',
  nothingWaiting: 'Nothing is waiting in any workspace.',
  countsFailed: 'What’s waiting didn’t load.',
  switchTo: 'Switch to',
  gRegistration: 'Registration',
  gCoaches: 'Coaches',
  waitingYou: '{n} waiting for you',
  /* Heard where only "at least" is known; seen as "7+" (WaitingFigure). */
  atLeast: 'at least {n}',
  withCoaches: '{n} with your coaches',
  cantOpen: '{name} is suspended. Contact LIFTER to open it again.',
};
type DeckCopy = typeof en;

const ar: DeckCopy = {
  platform: 'منصّة LIFTER',
  role: 'صاحب المنصّة',
  nav: 'تنقّل المنصّة',
  navIn: 'التنقّل في {name}',
  skip: 'روح للمحتوى',
  search: 'دوّر',
  searchHint: 'جرّب «{example}»',
  example: 'مدفوعات nile',
  placeholder: 'صفحة أو مساحة أو الاتنين',
  clear: 'امسح',
  close: 'اقفل',
  collapse: 'صغّر القايمة',
  expand: 'كبّر القايمة',
  inbox: 'الأولويات',
  inboxN: 'الأولويات، {n} مش مقروءة',
  switchWs: 'غيّر المساحة',
  findWs: 'دوّر على مساحة',
  noWs: 'مفيش مساحة اسمها «{q}».',
  newWs: 'مساحة جديدة',
  waiting: '{n} مستنيين',
  in: 'في',
  across: 'في',
  prevWs: 'المساحة اللي قبلها',
  nextWs: 'المساحة اللي بعدها',
  here: 'إنت هنا',
  look: 'الشكل',
  books: 'كتب الخطط',
  home: 'نظرة على المساحة',
  tabHome: 'الرئيسية',
  results: '{n} نتايج',
  none: 'مفيش نتايج لـ «{q}».',
  noneHint: 'جرّب اسم صفحة أو مساحة، أو الاتنين مع بعض.',
  secWaiting: 'مستني قرارك',
  secRecent: 'آخر حاجات',
  secGo: 'روح لـ',
  secWs: 'المساحات',
  secDo: 'اعمل',
  open: 'افتح',
  move: 'اتنقّل',
  account: 'الحساب والتفضيلات',
  language: 'اللغة',
  theme: 'المظهر',
  light: 'فاتح',
  dark: 'غامق',
  shortcuts: 'اختصارات الكيبورد',
  settings: 'الإعدادات',
  signOut: 'تسجيل الخروج',
  scAnywhere: 'في أي مكان',
  scThenLetter: 'دوس G وبعدها الحرف',
  scSearch: 'دوّر وروح',
  scSidebar: 'اظهر أو اخفي القايمة',
  scStep: 'المساحة اللي قبل أو بعد، نفس الصفحة',
  scHelp: 'القايمة دي',
  scSingle: 'اختصارات الحرف الواحد',
  scSingleHint: 'اقفلها لو بتتعارض مع قارئ الشاشة أو أداة الكتابة.',
  more: 'المزيد',
  menu: 'كل الصفحات',
  preview: 'نموذج ببيانات تجريبية',
  topbar: 'شريط الأدوات',
  everywhere: 'كل المساحات',
  wholePlatform: 'المنصّة كلها',
  putBack: 'ارجع للمنصّة كلها',
  asksWs: 'هيسألك أنهي مساحة',
  chooseWs: 'اختيار مساحة',
  whichWs: 'أنهي مساحة؟',
  openIn: 'افتح {page} في…',
  needsOne: 'اختار مساحة عشان تفتح {page}.',
  stays: '{page} هتفضل مفتوحة لما تغيّر المساحة.',
  seeAll: 'شوف كل المساحات ({n})',
  directory: 'كل المساحات',
  onlyWaiting: 'مستني قرار',
  pin: 'ثبّت {name}',
  unpin: 'شيل تثبيت {name}',
  inside: 'جوه مساحة',
  enterOpens: 'Enter هيفتح {name}',
  swipeHint: 'غيّر المساحة، دلوقتي {name}',
  opening: 'بنفتح',
  stay: 'خليك في {name}',
  nowIn: 'إنت دلوقتي في {name}',
  undo: 'رجّعني',
  toDark: 'شغّل المظهر الغامق',
  toLight: 'شغّل المظهر الفاتح',
  toArabic: 'English',
  scChoose: 'اختيار مساحة',
  unsavedTitle: 'تخرج من غير حفظ؟',
  unsavedBody: 'تعديلاتك في {page} لـ {name} لسه ما اتحفظتش.',
  unsavedStay: 'كمّل تعديل',
  unsavedLeave: 'تجاهل التعديلات واخرج',
  since: 'من {year}',
  gOverview: 'نظرة عامة',
  gWork: 'الشغل',
  gExperience: 'التجربة',
  gMoney: 'الفلوس',
  gLibrary: 'المكتبة',
  loadingWs: 'بنفتح المساحة…',
  goneWs: 'المساحة مش متاحة',
  noWsYet: 'لسه مفيش مساحات',
  noWsYetHint: 'اعمل أول مساحة وكارتها هيظهر هنا.',
  wsFailed: 'المساحات ما اتحمّلتش.',
  retry: 'جرّب تاني',
  offline: 'مفيش إنترنت. شغلك هنا محفوظ في الصفحة، جرّب تاني لما النت يرجع.',
  slow: '{page} بتاخد وقت أطول من العادي.',
  suspended: 'موقوفة',
  archived: 'مؤرشفة',
  secClients: 'العملاء في {name}',
  searching: 'بندوّر…',
  searchFailed: 'فيه نتايج ما اتحمّلتش.',
  signingOut: 'بنسجّل خروجك…',
  signOutFailed: 'ما قدرناش نسجّل خروجك. جرّب تاني.',
  waitingIn: 'مستني دلوقتي',
  nothingWaiting: 'مفيش حاجة مستنية في أي مساحة.',
  countsFailed: 'اللي مستني قرارك ما اتحمّلش.',
  switchTo: 'روح لـ',
  gRegistration: 'التسجيل',
  gCoaches: 'المدربين',
  waitingYou: '{n} مستنيينك',
  atLeast: '{n} على الأقل',
  withCoaches: '{n} عند المدربين',
  cantOpen: '{name} موقوفة. كلّم LIFTER عشان ترجع تشتغل.',
};

export const deckCopy = (locale: Locale): DeckCopy =>
  locale === 'ar' ? ar : en;
export const deckCopies = { en, ar };
export type { DeckCopy };

/** Decision sentences. Arabic count words follow 1 / 2 / 3–10 / 11+. */
export function decisionText(kind: string, n: number, locale: Locale): string {
  if (locale === 'en') {
    const s = n === 1;
    switch (kind) {
      case 'registration':
        return s
          ? '1 registration to approve'
          : `${n} registrations to approve`;
      case 'fx_pending':
        return s ? '1 payment needs a rate' : `${n} payments need a rate`;
      case 'capacity':
        return 'Client seats are full';
      case 'payroll':
        return s
          ? '1 payroll month to approve'
          : `${n} payroll months to approve`;
      case 'overdue':
        return s ? '1 overdue installment' : `${n} overdue installments`;
      case 'smaller':
        return s ? '1 package change due' : `${n} package changes due`;
      default:
        return 'Release scheduled';
    }
  }
  const c = (one: string, two: string, few: string, many: string) =>
    n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
  switch (kind) {
    case 'registration':
      return `${c('تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل')} محتاجين موافقة`;
    case 'fx_pending':
      return `${c('دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')} من غير سعر صرف`;
    case 'capacity':
      return 'أماكن العملاء خلصت';
    case 'payroll':
      return `${c('شهر واحد', 'شهرين', 'شهور', 'شهر')} مرتبات للاعتماد`;
    case 'overdue':
      return `${c('قسط واحد', 'قسطين', 'أقساط', 'قسط')} متأخر`;
    case 'smaller':
      return `${c('تغيير باقة واحد', 'تغييرين باقة', 'تغييرات باقات', 'تغيير باقة')} جه ميعاده`;
    default:
      return 'تحديث متجدول';
  }
}

/** A count as the frame writes it: Western digits and a separator from 1,000 in both languages. */
const figures = new Intl.NumberFormat('en');
export const figure = (n: number) => figures.format(n);

export function clientsText(n: number, locale: Locale): string {
  if (locale === 'en') return n === 1 ? '1 client' : `${figure(n)} clients`;
  if (n === 1) return 'عميل واحد';
  if (n === 2) return 'عميلين';
  const tail = n % 100;
  return `${figure(n)} ${tail >= 3 && tail <= 10 ? 'عملاء' : 'عميل'}`;
}

export function workspacesText(n: number, locale: Locale): string {
  if (locale === 'en')
    return n === 1 ? '1 workspace' : `${figure(n)} workspaces`;
  if (n === 1) return 'مساحة واحدة';
  if (n === 2) return 'مساحتين';
  const tail = n % 100;
  return `${figure(n)} ${tail >= 3 && tail <= 10 ? 'مساحات' : 'مساحة'}`;
}
