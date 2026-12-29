import type { Locale } from '../../../lib/design/preferences';

const list = (l: Locale, items: string[]) =>
  new Intl.ListFormat(l === 'ar' ? 'ar-EG' : 'en', {
    type: 'conjunction',
  }).format([...new Set(items)]);
const iso = (s: string) => `\u2068${s}\u2069`;

const PLACES = {
  en: {
    join: 'registration',
    signin: 'sign-in',
    team: 'team pages',
    app: 'client app',
    wait: 'the waiting screens',
  },
  ar: {
    join: 'التسجيل',
    signin: 'الدخول',
    team: 'صفحات الفريق',
    app: 'تطبيق العميل',
    wait: 'شاشات الانتظار',
  },
};
type Place = keyof (typeof PLACES)['en'];
/** Where each part really shows. */
function reaches(part: string): Place[] {
  if (part === 'colour') return ['join', 'signin', 'team', 'app'];
  if (part === 'corners' || part === 'tone') return ['team', 'app'];
  if (part === 'signin' || part === 'img:login-coach') return ['signin'];
  if (part.startsWith('img:') && part !== 'img:logo' && part !== 'img:banner')
    return ['wait'];
  return ['join'];
}
const reach = (l: Locale, all: string) => (name: string, parts: string[]) => {
  const on = new Set(parts.flatMap(reaches));
  if (on.size >= 4) return `${iso(name)}: ${all}`;
  const words = (Object.keys(PLACES[l]) as Place[])
    .filter((p) => on.has(p))
    .map((p) => PLACES[l][p]);
  return `${iso(name)}: ${list(l, words)}`;
};

/** The same on a phone, where the workspace is already named above and below. */
const reachShort = (l: Locale, all: string) => (parts: string[]) => {
  const on = new Set(parts.flatMap(reaches));
  if (on.size >= 4) return all;
  const said = list(
    l,
    (Object.keys(PLACES[l]) as Place[])
      .filter((p) => on.has(p))
      .map((p) => PLACES[l][p]),
  );
  return said.charAt(0).toUpperCase() + said.slice(1);
};

const EN: Record<string, string> = {
  colour: 'colour',
  corners: 'corners',
  tone: 'background',
  signin: 'sign-in page',
  nameEn: 'English name',
  nameAr: 'Arabic name',
  altEn: 'banner words',
  altAr: 'banner words',
};
const AR: Record<string, string> = {
  colour: 'اللون',
  corners: 'الحواف',
  tone: 'الخلفية',
  signin: 'صفحة الدخول',
  nameEn: 'الاسم الإنجليزي',
  nameAr: 'الاسم العربي',
  altEn: 'وصف البانر',
  altAr: 'وصف البانر',
};
/** The browser says how long ago in formal Arabic; the rest of the sentence is how people here speak. */
const since = (when: string) => when.replace(/^قبل /, 'من ');
const enPart = (p: string) =>
  p.startsWith('img:') ? (p === 'img:logo' ? 'logo' : 'picture') : EN[p]!;
const arPart = (p: string) =>
  p.startsWith('img:') ? (p === 'img:logo' ? 'اللوجو' : 'الصورة') : AR[p]!;

const en = {
  staff: 'Team',
  /** The client app, where five screens stand beside each other on a phone. */
  app: 'App',
  /** The same two states where there is room for one word. */
  short: { live: 'Live', mine: 'Draft' },
  modes: { images: 'Name, pictures', signin: 'Sign-in' },
  part: { name: 'Name', alt: 'Banner words' },
  partOf: enPart,
  chip: {
    colour: 'Colour',
    corners: 'Corners',
    tone: 'Background',
    signin: 'Sign-in page',
    nameEn: 'English name',
    nameAr: 'Arabic name',
    altEn: 'Banner words, English',
    altAr: 'Banner words, Arabic',
  } as Record<string, string>,
  changes: 'Not published yet',
  putBack: (part: string) => `Take back: ${part}`,
  keptWhy: 'Draft saved, only you see it',
  keptShort: 'Only you see it',
  notOut: 'Not published. Your changes are still here.',
  notKept: 'Draft not saved yet. Keep this page open.',
  peek: 'Show what’s live',
  lifterHere: 'LIFTER sets the picture',
  nameAndPictures: 'Name and pictures',
  reset: 'Back to LIFTER’s look',
  lifters:
    'LIFTER sets the corners, the background, the sign-in page and the waiting pictures.',
  by: (who: string, when: string) => `Published by ${iso(who)}, ${when}`,
  reach: reach('en', 'its team and clients'),
  reachShort: reachShort('en', 'Team and clients'),
  /** After ours is out: what somebody else published meanwhile is still there. */
  kept: (who: string, parts: string[]) =>
    `Published. ${iso(who)} also changed the ${list('en', parts.map(enPart))} while this was open, and that is live too.`,
  /** It arrived by itself. */
  came: (who: string, parts: string[]) =>
    `${iso(who)} just changed the ${list('en', parts.map(enPart))}. This is what people see now.`,
  teamNow: 'What the team sees now',
  took: (who: string, parts: string[]) =>
    `Nothing changed. ${iso(who)}’s ${list('en', parts.map(enPart))} stays live.`,
  name: {
    title: 'Name on the registration page',
    why: (name: string) =>
      `One language is enough. Left empty, it says ${iso(name)}.`,
    en: 'English',
    ar: 'Arabic',
  },
  alt: {
    title: 'What the banner shows',
    why: 'Read aloud to people who can’t see it. One language is enough.',
    en: 'English',
    ar: 'Arabic',
    sure: 'It shows the gym only: no prices, offers, links or phone numbers.',
    need: 'Say what the banner shows, then tick the box.',
    go: 'Describe the banner',
    needSure: 'Only the box under the banner is left.',
    goSure: 'Confirm the banner',
  },
  clash: {
    first: 'Choose one first.',
    ask: (who: string, part: string, when: string) =>
      `${iso(who)} published another ${part} ${when}. Which one should people see?`,
    live: 'Live now',
    mine: 'Yours, not published',
    blank: 'No text',
    keep: (who: string) => `Keep ${iso(who.split(' ')[0]!)}’s`,
  },
};
type LookWords = typeof en;
const ar: LookWords = {
  staff: 'الفريق',
  app: 'التطبيق',
  short: { live: 'منشور', mine: 'مسودة' },
  modes: { images: 'الاسم والصور', signin: 'الدخول' },
  part: { name: 'الاسم', alt: 'وصف البانر' },
  partOf: arPart,
  chip: {
    colour: 'اللون',
    corners: 'الحواف',
    tone: 'الخلفية',
    signin: 'صفحة الدخول',
    nameEn: 'الاسم الإنجليزي',
    nameAr: 'الاسم العربي',
    altEn: 'وصف البانر بالإنجليزي',
    altAr: 'وصف البانر بالعربي',
  },
  changes: 'لسه ما اتنشرش',
  putBack: (part) => `رجّع ${part} زي ما كان`,
  keptWhy: 'مسودة محفوظة ليك بس',
  keptShort: 'محدش شايفه غيرك',
  notOut: 'ما اتنشرش. تغييراتك لسه موجودة.',
  notKept: 'المسودة لسه ما اتحفظتش. سيب الصفحة مفتوحة.',
  peek: 'اعرض المنشور دلوقتي',
  lifterHere: 'الصورة بتحددها LIFTER',
  nameAndPictures: 'الاسم والصور',
  reset: 'رجوع لشكل LIFTER',
  lifters: 'الحواف والخلفية وصفحة الدخول وصور الانتظار بتحددها LIFTER.',
  by: (who, when) => `آخر نشر: ${iso(who)}، ${since(when)}`,
  reach: reach('ar', 'الفريق والعملاء'),
  reachShort: reachShort('ar', 'الفريق والعملاء'),
  kept: (who, parts) =>
    `اتنشر. ${iso(who)} كمان غيّر ${list('ar', parts.map(arPart))} والصفحة مفتوحة، والتغيير ده شغال برضه.`,
  came: (who, parts) =>
    `${iso(who)} لسه مغيّر ${list('ar', parts.map(arPart))}. ده اللي الناس شايفاه دلوقتي.`,
  teamNow: 'اللي الفريق شايفه دلوقتي',
  took: (who, parts) =>
    `مفيش حاجة اتغيّرت. ${list('ar', parts.map(arPart))} من ${iso(who)} زي ما هو.`,
  name: {
    title: 'الاسم في صفحة التسجيل',
    why: (name) => `لغة واحدة كفاية. لو فاضي هيظهر ${iso(name)}.`,
    en: 'بالإنجليزي',
    ar: 'بالعربي',
  },
  alt: {
    title: 'البانر فيه إيه',
    why: 'بيتقري بصوت للي مش شايف الصورة. لغة واحدة كفاية.',
    en: 'بالإنجليزي',
    ar: 'بالعربي',
    sure: 'الصورة عن الجيم بس: من غير أسعار أو عروض أو لينكات أو أرقام تليفون.',
    need: 'اكتب البانر فيه إيه، وبعدين علّم على المربع.',
    go: 'وصف البانر',
    needSure: 'فاضل المربع اللي تحت البانر بس.',
    goSure: 'تأكيد البانر',
  },
  clash: {
    first: 'اختار واحد الأول.',
    ask: (who, part, when) =>
      `${iso(who)} نشر تغيير في ${part} ${since(when)}. الناس تشوف أنهي واحد؟`,
    live: 'شغال دلوقتي',
    mine: 'اختيارك، لسه ما اتنشرش',
    blank: 'من غير كلام',
    keep: (who) => `سيب اختيار ${iso(who.split(' ')[0]!)}`,
  },
};
export const lookWords = (l: Locale) => (l === 'ar' ? ar : en);
