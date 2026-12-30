import type { Locale } from '../../lib/design/preferences';

/** The six sentences. Cause, then what is safe or possible, then the one act. No guess, no blame, nobody's name. */
type Say = { title: string; body: string; act: string; other?: string };
export type StateWords = {
  lost: Say;
  denied: Say;
  failed: Say;
  offline: Say;
  suspended: Say;
  /** One of the reader's own gyms is stopped, another is open. `stopped`: the title once the server has given its name. */
  other: Say;
  none: Say;
  /** Under the stopped gym's own name. */
  stopped: string;
  /** On a dead link to a client, inside a frame that has a search. */
  find: string;
  /** The same, where no frame stands around it. */
  outside: string;
  outsideHome: string;
  /** Tried twice, and it still isn't there. */
  later: string;
  /** When it was last tried: the one new thing a fruitless try can tell. */
  tried: string;
  /** Where only waiting helps: coming back to this page asks again. */
  itself: string;
  trying: string;
  still: string;
  back: string;
  moment: string;
  checking: string;
  stillStopped: string;
  stillNone: string;
  stillOff: string;
  slow: string;
  home: string;
  part: string;
  kept: string;
  signedIn: string;
  /** The question itself didn't get through: nothing is claimed about the gym. */
  unsure: string;
  /** Pressed without a net: the page underneath is as it was left. */
  stay: string;
  leaving: string;
  notOut: string;
  contact: string;
  newTab: string;
  /** Any page that isn't open to this account; salaries have their own sentence above. */
  closed: Say;
};
export const stateWords: Record<Locale, StateWords> = {
  ar: {
    lost: {
      title: 'مفيش صفحة على اللينك ده',
      body: 'ممكن يكون قديم أو ناقص.',
      act: 'كل العملاء',
      other: 'الرئيسية',
    },
    denied: {
      title: 'صفحة المرتبات مش متاحة لحسابك',
      body: 'المرتبات بتديرها LIFTER. مدربينك ومتابعتهم في صفحة الفريق.',
      act: 'افتح الفريق',
      other: 'الرئيسية',
    },
    failed: {
      title: 'الصفحة مافتحتش',
      body: 'كل اللي اتسجّل قبل كده محفوظ.',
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
      body: 'الفريق والعملاء كمان مش هيعرفوا يدخلوا. كل البيانات محفوظة، وإدارة LIFTER هي اللي بترجّع الدخول.',
      act: 'شوف رجع ولا لسه',
      other: 'تسجيل الخروج',
    },
    other: {
      title: 'الدخول للجيم ده متوقف',
      body: 'بياناته محفوظة، وإدارة LIFTER هي اللي بترجّع الدخول.',
      act: 'كمّل في',
      other: 'شوف رجع ولا لسه',
    },
    none: {
      title: 'حسابك مش مربوط بأي جيم',
      body: 'أول ما LIFTER تربطه هيفتح من هنا. ولو ليك حساب تاني، اخرج وادخل بيه.',
      act: 'شوف تاني',
      other: 'تسجيل الخروج',
    },
    stopped: 'الدخول ليه متوقف',
    find: 'دوّر على العميل',
    outside: 'جرّب تاني. لو فضلت كده، ارجع للرئيسية.',
    outsideHome: 'جرّب تاني. لو فضلت كده، ارجع بعد شوية.',
    later: '. سيبها شوية، أو كمّل من الرئيسية.',
    tried: '، آخر محاولة',
    itself: 'وكل ما ترجع للصفحة دي هنتأكد لوحدنا.',
    trying: 'بنحاول…',
    still: 'لسه مافتحتش',
    back: 'شكل النت رجع',
    moment: 'لحظة واحدة.',
    checking: 'بنشوف…',
    stillStopped: 'لسه متوقف',
    stillNone: 'لسه مش مربوط بجيم',
    stillOff: 'لسه مفيش إنترنت',
    slow: 'لسه بتفتح، واخدة وقت أطول.',
    home: 'الرئيسية',
    part: 'الجزء ده ماظهرش',
    kept: 'باقي الصفحة شغّال.',
    signedIn: 'داخل باسم',
    unsure: 'ماعرفناش نتأكد',
    stay: 'ارجع للصفحة',
    leaving: 'بنخرج…',
    notOut: 'الخروج ماتمّش. جرّب تاني.',
    contact: 'كلّم LIFTER على واتساب',
    newTab: 'بيفتح في صفحة جديدة',
    closed: {
      title: 'الصفحة دي مش متاحة لحسابك',
      body: 'باقي صفحاتك شغّالة من الرئيسية.',
      act: 'الرئيسية',
    },
  },
  en: {
    lost: {
      title: 'There’s no page at this link',
      body: 'It may be old or incomplete.',
      act: 'All clients',
      other: 'Home',
    },
    denied: {
      title: 'Salaries aren’t open to your account',
      body: 'LIFTER’s team runs salaries. Your coaches and their follow-ups are in Team.',
      act: 'Open Team',
      other: 'Home',
    },
    failed: {
      title: 'This page didn’t load',
      body: 'Everything you’d already saved is safe.',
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
      body: 'Coaches and clients can’t sign in either. All data is kept, and LIFTER’s team can turn access back on.',
      act: 'Check again',
      other: 'Sign out',
    },
    other: {
      title: 'Access to this gym is stopped',
      body: 'Its data is kept, and LIFTER’s team can turn access back on.',
      act: 'Continue in',
      other: 'Check again',
    },
    none: {
      title: 'Your account has no gym yet',
      body: 'It opens here once LIFTER connects one. If you have another account, sign out and use that.',
      act: 'Check again',
      other: 'Sign out',
    },
    stopped: 'Access is stopped',
    find: 'Search for the client',
    outside: 'Try again. If it stays like this, go back to Home.',
    /** On Home itself there is nowhere to go back to. */
    outsideHome:
      'Try again. If it stays like this, come back in a little while.',
    later: '. Give it a little while, or carry on from Home.',
    tried: ', last tried',
    itself: 'We also check whenever you come back.',
    trying: 'Trying…',
    still: 'It still didn’t load',
    back: 'Looks like you’re back online',
    moment: 'One moment.',
    checking: 'Checking…',
    stillStopped: 'Still stopped',
    stillNone: 'Still no gym connected',
    stillOff: 'Still offline',
    slow: 'Still loading. It’s taking longer than usual.',
    home: 'Home',
    part: 'This part didn’t load',
    kept: 'The rest of the page works.',
    signedIn: 'Signed in as',
    unsure: 'We couldn’t check',
    stay: 'Back to the page',
    leaving: 'Signing out…',
    notOut: 'You’re still signed in. Try again.',
    contact: 'Message LIFTER on WhatsApp',
    newTab: 'opens in a new tab',
    closed: {
      title: 'This page isn’t open to your account',
      body: 'Your other pages open from Home.',
      act: 'Home',
    },
  },
};
