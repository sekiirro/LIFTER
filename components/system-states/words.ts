import type { Locale } from '../../lib/design/preferences';

/** The six sentences. Cause, then what is safe or possible, then the one act. No guess, no blame, nobody's name. */
type Say = { title: string; body: string; act: string; other?: string };
export type StateWords = {
  lost: Say;
  denied: Say;
  failed: Say;
  offline: Say;
  suspended: Say;
  /** One of several is stopped. Its name isn't known here; the other one's is the reader's own. */
  other: Say;
  none: Say;
  trying: string;
  still: string;
  back: string;
  checking: string;
  stillStopped: string;
  stillNone: string;
  slow: string;
  home: string;
  goBack: string;
  part: string;
  signedIn: string;
};
export const stateWords: Record<Locale, StateWords> = {
  ar: {
    lost: {
      title: 'مفيش صفحة على اللينك ده',
      body: 'ممكن يكون قديم أو ناقص.',
      act: 'كل العملاء',
      other: 'ارجع',
    },
    denied: {
      title: 'صفحة المرتبات مش مفتوحة لحسابك',
      body: 'المرتبات عند إدارة LIFTER. شغل المدربين هتلاقيه في الفريق.',
      act: 'افتح الفريق',
      other: 'ارجع',
    },
    failed: {
      title: 'الصفحة ماتحمّلتش',
      body: 'اللي اتسجّل محفوظ. جرّب تاني.',
      act: 'حاول تاني',
      other: 'الرئيسية',
    },
    offline: {
      title: 'مفيش إنترنت',
      body: 'هنحاول تاني لوحدنا أول ما النت يرجع.',
      act: 'حاول تاني',
      other: 'الرئيسية',
    },
    suspended: {
      title: 'الدخول للجيم متوقف',
      body: 'كل بياناتك محفوظة زي ما هي. إدارة LIFTER هي اللي بترجّع الدخول.',
      act: 'شوف رجع ولا لسه',
      other: 'تسجيل الخروج',
    },
    other: {
      title: 'الدخول للجيم ده متوقف',
      body: 'بياناته محفوظة زي ما هي. الجيم التاني شغّال عادي.',
      act: 'افتح',
      other: 'شوف رجع ولا لسه',
    },
    none: {
      title: 'حسابك مش مربوط بأي جيم',
      body: 'لما LIFTER تربطه، شوف تاني من هنا.',
      act: 'شوف تاني',
      other: 'تسجيل الخروج',
    },
    trying: 'بنحاول…',
    still: 'لسه ماتحمّلتش',
    back: 'النت رجع',
    checking: 'بنشوف…',
    stillStopped: 'لسه متوقف',
    stillNone: 'لسه مش مربوط بجيم',
    slow: 'الصفحة بتاخد وقت أطول من العادي.',
    home: 'الرئيسية',
    goBack: 'ارجع',
    part: 'الجزء ده ماتحمّلش',
    signedIn: 'داخل باسم',
  },
  en: {
    lost: {
      title: 'There’s no page at this link',
      body: 'It may be old or incomplete.',
      act: 'All clients',
      other: 'Go back',
    },
    denied: {
      title: 'Salaries aren’t open to your account',
      body: 'LIFTER’s own team handles salaries. Your coaches’ work is in Team.',
      act: 'Open Team',
      other: 'Go back',
    },
    failed: {
      title: 'This page didn’t load',
      body: 'What you saved is safe. Try again.',
      act: 'Try again',
      other: 'Home',
    },
    offline: {
      title: 'You’re offline',
      body: 'It tries again by itself when the connection returns.',
      act: 'Try again',
      other: 'Home',
    },
    suspended: {
      title: 'Access to your gym is stopped',
      body: 'All your data is kept as it is. LIFTER’s team can turn access back on.',
      act: 'Check again',
      other: 'Sign out',
    },
    other: {
      title: 'Access to this gym is stopped',
      body: 'Its data is kept as it is. Your other gym works as usual.',
      act: 'Open',
      other: 'Check again',
    },
    none: {
      title: 'Your account has no gym yet',
      body: 'Once LIFTER connects one, check again here.',
      act: 'Check again',
      other: 'Sign out',
    },
    trying: 'Trying…',
    still: 'It still didn’t load',
    back: 'Back online',
    checking: 'Checking…',
    stillStopped: 'Still stopped',
    stillNone: 'Still no gym connected',
    slow: 'This page is taking longer than usual.',
    home: 'Home',
    goBack: 'Go back',
    part: 'This part didn’t load',
    signedIn: 'Signed in as',
  },
};
