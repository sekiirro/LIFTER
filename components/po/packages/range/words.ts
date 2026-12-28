/** Every word on the page. Arabic is written on its own, in Egyptian. Package names stay as authored. */
import {
  number,
  type Kind,
  type Locale,
  type Market,
  type Person,
} from './model';

const LTR = (s: string) => `\u2066${s}\u2069`;
const iso = (s: string) => `\u2068${s}\u2069`;
export function money(minor: number, currency: string, sign = false) {
  const n = number(minor % 100 !== 0, sign)
    .format(minor / 100)
    .replace('-', '\u2212');
  return LTR(`${n}\u00a0${currency}`);
}
export { major, number } from './model';
export const pct = (bp: number) => LTR(`${bp / 100}%`);

/** Arabic counts: one, two, three to ten, more. */
const ar = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1
    ? one
    : n === 2
      ? two
      : n % 100 >= 3 && n % 100 <= 10
        ? `${n} ${few}`
        : `${n} ${many}`;
const en = (n: number, one: string, more: string) =>
  `${n} ${n === 1 ? one : more}`;

/** Making one costs more than using it a hundred times, so each is made once. */
const made = new Map<Locale, ReturnType<typeof make>>();
export const dates = (l: Locale) =>
  made.get(l) ?? (made.set(l, make(l)), made.get(l)!);
function make(l: Locale) {
  const loc = l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const how = (o: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(loc, { timeZone: 'Africa/Cairo', ...o });
    return (s: string) =>
      f.format(new Date(s.length === 10 ? `${s}T09:00:00Z` : s));
  };
  return {
    day: how({ day: 'numeric', month: 'short' }),
    full: how({ day: 'numeric', month: 'short', year: 'numeric' }),
    hour: how({
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }),
    month: how({ month: 'short' }),
  };
}

const EN = {
  unit: (months: number | null, days: number): string =>
    months === null
      ? days === 1
        ? 'day'
        : 'days'
      : months === 1
        ? 'month'
        : 'months',
  addHere: (level: string, len: string) => `Add ${iso(level)}, ${len}`,
  worksOut: 'Monthly equivalent',
  stillOn: (n: number) => (n ? `${n} still on it` : 'nobody on it'),
  leftDays: (n: number) =>
    n === 0
      ? 'Last day to sell'
      : `Can be sold for ${en(n, 'more day', 'more days')}`,
  opensIn: (n: number) => `Opens in ${en(n, 'day', 'days')}`,
  openAlways: 'Can be sold at any time',
  seasonOver: 'Selling days are over',
  changeDays: 'Change days',
  nobodyYet: 'Nobody yet',
  nobodyPays: 'Nobody pays this now',
  ifTheyRenew: (n: number) => `${n} would pay this if they renew`,
  payThis: (n: number) =>
    n === 1 ? '1 person at this price' : `${n} people at this price`,
  today: 'Price today',
  nowSince: (d: string) => `Price since ${d}`,
  offSince: 'Not on sale. Price',
  span: (a: string, b: string) => `${a} to ${b}`,
  pull: 'New price. Drag, or use the arrow keys',
  ifPublished: 'New price, not published',
  byMuch: (m: string, p: number, up: boolean) =>
    `${m} ${up ? 'more' : 'less'}, ${LTR(`${p}%`)}`,
  stepsSay: (m: string, d: string, n: number) =>
    `The price is ${m} since ${d}. ${n} subscribed.`,
  forLength: (len: string) => `for ${len}, paid as one price`,
  divided: (m: string) => `Equal to ${m} a month`,
  lifterGets: (m: string, p: string) => `LIFTER gets ${m} (${p}) of each sale`,
  compare: 'Compare',
  compareWith: 'Compare',
  pickFirst: 'Pick the first package',
  pickNext: (n: string) => `${iso(n)}, compared with which one?`,
  editPrice: 'Change price or details',
  history: 'What changed',
  subscribers: 'Subscribers and requests',
  slide: 'Look ahead',
  slideNow:
    'Today. Everyone pays the price they bought at. Move the date to see what each one would pay if they renew.',
  slideSay: (d: string, n: number, all: number, m: string) =>
    n
      ? `By ${d}, ${n} of ${all} ${n === 1 ? 'has' : 'have'} reached a renewal date. Whoever chooses to renew would pay ${m}.`
      : `By ${d}, nobody has reached a renewal date yet.`,
  slideOff: 'This package is not on sale, so nobody can renew on it.',
  both: 'The same in both',
  differ: (n: number) => (n === 1 ? 'One thing differs' : `${n} things differ`),
  moreBy: (m: string) => `${m} more`,
  sameFor: (s: string) => s,
  sameLevel: (s: string) => iso(s),
  sameGroup: (s: string) => s,
  samePrice: (m: string) => m,
  sameShare: (m: string) => `LIFTER gets ${m}`,
  sameSale: 'On sale',
  sameOff: 'Not on sale',
  sameMonth: (m: string) => `${m} a month`,
  row: {
    price: 'Price',
    month: 'Monthly equivalent',
    share: 'LIFTER gets',
    length: 'Length',
    level: 'Level',
    group: 'Sold in',
    gets: 'Client gets',
    sale: 'On sale',
  },
  none1: 'Not included',
  noCompare: 'Other currency',
  only: 'only here',
  swap: 'Choose another package',
  empty0: 'Nothing here yet',
  found: (n: number) => (n ? `${n} found` : 'none'),
  nothingFound: (q: string) =>
    `Nothing matches “${iso(q)}”. Try another name, level or price.`,
  where: 'Where it goes',
  whereHint: 'Pick an empty place. Filled ones are packages you already have.',
  previewAs: 'As the client will see it',
  noPrice: 'Price',
  noName: 'Name',
  otherLength: 'Another length, in days',
  group4: 'Sold to',
  offShort: 'Not on sale',
  showing: 'Show on each package',
  perSale: 'LIFTER per sale',
  putSale: 'Put on sale',
  pickPlace: 'Pick an empty place first',
  pullHint: 'Drag sideways, or press and type',
  unseen: (n: number) =>
    `${n === 1 ? '1 more person holds' : `${n} more people hold`} an older price that is not drawn here. The list below has everyone.`,
  pullSay:
    'Drag along the strip, or press the number and type. The marks are the packages you already sell here.',
  evenWith: (s: string) => `The same as ${s}.`,
  above: (s: string) => `More than ${s}.`,
  below: (s: string) => `Less than ${s}.`,
  words: 'What it says',
  getsHints: { en: 'One thing on each line', ar: 'كل حاجة في سطر' },
  shareSame: 'The same as the rest of this workspace.',
  notKept:
    'Not saved. The names are still as they were. Check the connection and try again.',
  aMonthTag: 'a month',
  saleTag: 'per sale',
  whatIf: 'What if',
  whatIfNote:
    'A what-if only. Nobody is committed to renew, and none of this counts as money coming in.',
  restored: (m: string) => `Back at ${m}. New clients pay it from now on.`,
  keysTitle: 'Shortcuts on this page',
  keysAll: 'All shortcuts',
  keys: {
    find: 'Search packages',
    make: 'New package',
    compare: 'Compare two packages',
    shows: 'Full price, a month, LIFTER’s share',
    levels: 'Level names',
    groups: 'Go to a group',
    move: 'Move between packages',
    enter: 'Open the package',
    edit: 'Change price or details',
    sale: 'Focus the on-sale switch',
    save: 'Publish or save',
    back: 'Back or cancel',
    step: 'Raise or lower a number',
    step10: 'Ten steps at once',
    here: 'This list',
  },
  noPlace: 'Pick its place',
  aMonthShort: (m: string) => `${m} a month`,
  lifterShort: (m: string) => `LIFTER ${m}`,
  onShort: (n: number) => `${n} on sale`,
  opens: (d: string) => `Can be sold from ${d}`,
  over: 'Selling days are over',
  waits: (all: number) => en(all, 'package', 'packages'),
  shows: { price: 'Full price', month: 'A month', share: 'LIFTER’s share' },
  season: (
    a: string | null,
    b: string | null,
    day: (s: string) => string,
    today: string,
  ): string =>
    b && b < today
      ? 'over'
      : a && a > today
        ? `opens ${day(a)}`
        : b
          ? `until ${day(b)}`
          : '',
  slideRest: (n: number) =>
    `${n} more ${n === 1 ? 'has' : 'have'} not started, so ${n === 1 ? 'has' : 'have'} no renewal date yet.`,
  way: 'Left to right',
  title: 'Packages',
  add: 'New package',
  counts: (all: number, sale: number) =>
    all === sale
      ? `${en(all, 'package', 'packages')}, all on sale`
      : `${en(all, 'package', 'packages')}, ${sale} on sale`,
  keeps: (p: string) => `LIFTER keeps ${p}`,
  keepsHere: (p: string, m: string) => `LIFTER keeps ${p}, ${m}`,
  all: 'All',
  find: 'Name, level or price',
  show: 'Show',
  none: (q: string) => `No package matches “${iso(q)}”`,
  clear: 'Clear search',
  market: { Egypt: 'Egypt', International: 'International' } as Record<
    Market,
    string
  >,
  kind: { 'Year-round': 'Year-Round', Promotional: 'Promotional' } as Record<
    Kind,
    string
  >,
  h: {
    name: 'Package',
    level: 'Level',
    length: 'Length',
    people: 'Subscribed',
    month: 'A month',
    price: 'Price',
    so: 'Price so far',
    then: 'Renewals',
  },
  length: (months: number | null, days: number) =>
    months === null ? en(days, 'day', 'days') : en(months, 'month', 'months'),
  aMonth: (m: string) => `${m} a month`,
  subs: (n: number) => (n ? en(n, 'person', 'people') : 'Nobody yet'),
  next: (d: string) => `next renewal ${d}`,
  off: 'Not on sale',
  on: 'On sale',
  open: (n: string) => `Open ${n}`,
  /* comparing */
  pick: (n: string) => `Compare ${n}`,
  picked: (n: string) => `Comparing ${iso(n)}. Tick another one.`,
  how: 'Tick two packages to see only what differs.',
  stop: 'Stop comparing',
  more: (s: string) => `${s} longer`,
  less: (s: string) => `${s} shorter`,
  otherMoney: 'Other currency',
  two: 'What differs',
  same: 'The same in both',
  sameAll: 'These two have the same terms.',
  with: 'Compare with',
  change1: 'First package',
  change2: 'Second package',
  gets: 'What the client gets',
  getsNone: 'Nothing written yet',
  onlyHere: 'Only in this one',
  notHere: 'Not in this one',
  share: 'LIFTER’s share',
  sale: 'On sale?',
  who: 'Subscribed now',
  sum: (longer: string, m: string | null, per: string | null) =>
    [longer, m, per].filter(Boolean).join(' '),
  comma: ', ',
  sumLonger: (n: string, by: string) => `${iso(n)} runs ${by} longer`,
  sumSameLength: (n: string) => `${iso(n)} runs just as long`,
  costs: (m: string, up: boolean) => `and costs ${m} ${up ? 'more' : 'less'}`,
  costsSame: 'and costs the same',
  permonth: (m: string, up: boolean) =>
    `in all, ${m} ${up ? 'more' : 'less'} for each month`,
  noSum: 'Different currencies, so the prices are not compared.',
  close: 'Close',
  textIn: 'Language of the description',
  /* one package */
  offNote: (n: number) =>
    `Not on sale: no new links${n ? `, and its ${n === 1 ? 'subscriber' : `${n} subscribers`} cannot renew on it` : ''}.`,
  back: 'All packages',
  since: (d: string) => `Since ${d}`,
  edit: 'Change price or details',
  selling: 'On sale',
  lineNow: 'Now',
  lineToday: 'Today',
  lineRenew: 'Renewals',
  lineRenewTo: (m: string) => `Renewals pay ${m}`,
  lineSays: (m: string, d: string, n: number, next: string | null) =>
    `The price has been ${m} since ${d}. ${n ? `${en(n, 'person is', 'people are')} subscribed.` : 'Nobody is subscribed.'}${next ? ` The next renewal is ${next}.` : ''}`,
  lineDraft: (a: string, b: string) =>
    `If you publish, the price moves from ${a} to ${b} today. Each subscriber keeps what they bought until it ends.`,
  nameIn: { en: 'Name in English', ar: 'Name in Arabic' },
  getsIn: {
    en: 'What the client gets, in English',
    ar: 'What the client gets, in Arabic',
  },
  inAr: 'In Arabic',
  inEn: 'In English',
  noAr: 'No Arabic text yet. Arabic readers see nothing here.',
  noEn: 'No English text yet. English readers see nothing here.',
  people: 'Who is on it',
  peopleNone: 'Nobody has bought it yet.',
  is: {
    link: 'Link sent',
    waiting: 'Waiting for approval',
    ready: 'Not started yet',
    on: 'Subscribed',
    ended: 'Ended, not renewed',
  } as Record<Person['is'], string>,
  sums: (on: number, w: number, l: number, e: number) =>
    [
      on && `${on} subscribed`,
      w && `${w} waiting`,
      l && `${l} ${l === 1 ? 'link' : 'links'} sent`,
      e && `${e} ended`,
    ]
      .filter(Boolean)
      .join(', '),
  ends: (d: string) => `Ends ${d}`,
  endedOn: (d: string) => `Ended ${d}`,
  until: (d: string) => `Open until ${d}`,
  noEnd: 'No end date until they start',
  pays: (m: string) => `bought at ${m}`,
  then: (m: string) => `then ${m}`,
  seeAll: (n: number) => `Show all ${n}`,
  seeLess: 'Show fewer',
  before: 'What changed',
  current: 'In force',
  first: 'First version',
  wasPrice: (a: string, b: string) => `Price ${a} to ${b}`,
  wasName: 'New name',
  wasGets: 'New description',
  wasShare: (a: string, b: string) => `LIFTER ${a} to ${b}`,
  again: 'Use these again',
  /* changing */
  editing: 'Details',
  price: 'Price',
  currency: 'Currency',
  oneCurrency: 'Egypt packages are in EGP',
  reset: 'Put back',
  was: (s: string) => `Was ${s}`,
  affects: 'Who pays what, and when',
  affectsSame:
    'The price stays the same for everyone. Change it and you see here who pays the new one, and when.',
  toNew: 'New clients',
  toNewWhen: 'as soon as you publish',
  toNewOff: 'once it is back on sale',
  toLinks: (n: number) => en(n, 'link already sent', 'links already sent'),
  toLinksWhen: (d: string) => `works at the price it was sent with, until ${d}`,
  toWait: (n: number) => `${n} waiting for approval`,
  toWaitWhen: 'approved at the price they registered with',
  toOn: (n: number) => en(n, 'subscriber', 'subscribers'),
  toOnWhen: 'nothing changes until their subscription ends',
  toRenew: (n: number) =>
    `The ${n === 1 ? 'subscriber' : `${n} subscribers`}, if they renew`,
  toRenewWhen: (d: string | null) =>
    d ? `each one on their own date, the first on ${d}` : 'whenever they renew',
  toRenewOff: 'only once it is back on sale',
  noRenew: 'cannot renew here',
  shortOff: (m: string) => `Nobody pays ${m} until it is back on sale.`,
  toBack: (n: number) => `${n} ended, not renewed`,
  toBackWhen: 'if they come back',
  keep: 'stays',
  each: 'Show each person',
  eachLess: 'Hide the list',
  nameNote:
    'People who already bought it keep seeing the old name in their app.',
  shareNote: (a: string, b: string) =>
    `LIFTER keeps ${b} of new sales and renewals. What was already sold stays at ${a}.`,
  shareOther: (p: string) => `The rest of this workspace is at ${p}.`,
  publish: 'Publish',
  publishAt: (m: string) => `Publish at ${m}`,
  review: 'See who pays what',
  publishing: 'Publishing',
  cancel: 'Cancel',
  nothing: 'Change something first. These are the terms in force.',
  /** On a phone, next to the button. */
  short: (n: number, m: string) =>
    n
      ? `New clients pay ${m}. So ${n === 1 ? 'does 1 subscriber' : `do ${n} subscribers`} if they renew.`
      : `Only new clients pay ${m}.`,
  shortSame: 'The price stays the same',
  done: (m: string) => `Published at ${m}. New clients pay it from now on.`,
  goBack: (m: string) => `Go back to ${m}`,
  hide: 'Hide this message',
  farQ: (m: string) => `Publish at ${m}?`,
  farBody: (m: string, was: string, p: string, up: boolean) =>
    `That is ${p} ${up ? 'more' : 'less'} than today’s ${was}. Links made after you publish keep ${m} for 24 hours, even if you correct it.`,
  doneSame: 'Published. New clients see the new terms from now on.',
  failed:
    'Not published. Nothing changed for anyone and your text is still here. Check the connection and try again.',
  leave: 'Leave without publishing?',
  leaveBody: 'What you typed is lost. Nothing changes for any client.',
  leaveNewBody: 'What you typed is lost. No package is added.',
  stay: 'Keep editing',
  go: 'Leave',
  /* sale */
  stopQ: (n: string) => `Stop selling ${iso(n)}?`,
  stopA: 'No new registration links can be made for it.',
  stopLinks: (n: number) =>
    `${en(n, 'link', 'links')} already sent still ${n === 1 ? 'works' : 'work'} until ${n === 1 ? 'it ends' : 'they end'}.`,
  stopOn: (n: number, d: string | null) =>
    `${en(n, 'subscriber finishes', 'subscribers finish')} as normal${d ? `, the first on ${d}` : ''}. ${n === 1 ? 'They' : 'None of them'} ${n === 1 ? 'cannot' : 'can'} renew on this package. The team picks another one for them.`,
  stopNone: 'Nobody is subscribed to it.',
  stopWait: (n: number) => `${n} waiting for approval can still be approved.`,
  stopBack: 'You can put it back on sale at any time.',
  stopYes: 'Stop selling',
  stopNo: 'Keep selling',
  sold: 'On sale. New links can be made for it.',
  soldLater: (d: string) => `On sale, but this group opens on ${d}.`,
  soldOver: 'On sale, but this group’s period is over.',
  unsold: 'No longer on sale.',
  saleFailed: 'That did not go through. It is still as it was. Try again.',
  saleUnsure:
    'No answer came back, so it may or may not have changed. Try again: it is safe.',
  saleChanged:
    'Another price went out meanwhile. Look at it first, then put it on sale.',
  linkBy: (n: string) => (n ? `Sent by ${iso(n)}` : 'Registration link'),
  noPersonName: 'No name',
  frozen: 'Subscribed, paused',
  trouble: {
    changed: (m: string) =>
      `Not published: another version went out while you were writing, and the price in force is now ${m}. Your text is still here. Check it, then publish again.`,
    taken:
      'Not saved: somebody added a package in this place meanwhile. Your text is still here. Pick another place.',
    refused:
      'Not accepted. Check the names, the text and the price, then try again.',
    denied:
      'You are signed out, or this workspace does not allow it. Nothing changed.',
    unsure:
      'No answer came back, so it may or may not have gone through. What you typed is still here. Trying again is safe: it cannot be done twice.',
  },
  /* new */
  newTitle: 'New package',
  newWhere: 'Who can buy it',
  newWhen: 'When',
  newLength: 'Length',
  otherDays: 'Other',
  days: 'Days',
  newLevel: 'Level',
  fixed:
    'These stay as they are once it is saved. Another length or level is another package.',
  taken: (n: string) => `This place is taken by ${iso(n)}.`,
  takenGo: 'Open it',
  takenTag: 'taken',
  nameHint: { en: 'Strength Foundations', ar: 'أساسيات القوة' },
  getsHint: 'One thing on each line',
  preview: 'What the client reads',
  previewNone: 'Name and price appear here as you type.',
  putOn: 'Put it on sale now',
  putOnNo: 'Saved, but nobody can buy it until you put it on sale.',
  putOnYes: 'New registration links can use it right away.',
  promoWhen: (w: string) => `Promotional packages here can be sold: ${w}.`,
  promoShut: 'New links cannot use it today, only on those days.',
  oneTongue: {
    en: 'No English text yet. Clients who read English will not see what they get.',
    ar: 'No Arabic text yet. Clients who read Arabic will not see what they get.',
  },
  nameEmpty: 'Enter a name',
  save: 'Save package',
  saveOn: 'Save and put on sale',
  saving: 'Saving',
  saved: (n: string) => `${iso(n)} is saved.`,
  savedOn: (n: string) => `${iso(n)} is on sale.`,
  saveFailed:
    'Not saved. What you typed is still here. Check the connection and try again.',
  wrong: {
    price: 'Enter a price above 0, with up to two decimals',
    en: 'Use up to 120 characters',
    ar: 'Use up to 120 characters',
    getsEn: 'Use plain text, up to 1,000 characters',
    getsAr: 'Use plain text, up to 1,000 characters',
    share: 'Enter a percentage from 0 to 100',
    days: 'Enter whole days, from 1 to 3,650',
    place: 'Choose another length or level',
  },
  /* group and levels */
  period: (a: string | null, b: string | null) =>
    a && b ? `${a} to ${b}` : a ? `From ${a}` : b ? `Until ${b}` : 'Any time',
  periodQ: (m: string) => `When ${m} promotional packages can be sold`,
  periodBody:
    'Outside these days no new link can be made. Links already sent and renewals are not affected.',
  from: 'First day',
  to: 'Last day',
  open1: 'Leave a day empty for no limit.',
  periodWrong: 'The last day must come after the first day',
  periodNot: 'not open now',
  saveDays: 'Save days',
  levels: 'Level names',
  levelsBody:
    'Only the names change, in this workspace, everywhere at once. The order from first to third stays.',
  levelN: (n: number, l: Locale) =>
    `${['First', 'Second', 'Third'][n - 1]} level in ${l === 'ar' ? 'Arabic' : 'English'}`,
  saveNames: 'Save names',
  settled: 'Saved.',
  /* states */
  emptyTitle: 'No packages yet',
  emptyBody:
    'A package is what a client buys: a price, a length and what they get. Add the first one and registration links can use it.',
  loadFailed: 'The packages did not load',
  loadFailedBody: 'Nothing was changed. Check the connection and try again.',
  retry: 'Try again',
  proto: 'Prototype with made-up packages and people. Nothing is saved.',
  state: 'Sample',
};
export type Words = typeof EN;

const AR: Words = {
  unit: (months, days) =>
    months === null
      ? days >= 3 && days <= 10
        ? 'أيام'
        : 'يوم'
      : months === 1 || months > 10
        ? 'شهر'
        : 'شهور',
  addHere: (level, len) => `ضيف ${iso(level)} ${len}`,
  worksOut: 'بيساوي في الشهر',
  stillOn: (n) =>
    n
      ? `${ar(n, 'مشترك واحد مكمّل', 'مشتركين مكمّلين', 'مشتركين مكمّلين', 'مشترك مكمّلين')}`
      : 'محدش مشترك',
  leftDays: (n) =>
    n === 0
      ? 'آخر يوم للبيع النهارده'
      : `متاحة للبيع ${ar(n, 'يوم كمان', 'يومين كمان', 'أيام كمان', 'يوم كمان')}`,
  opensIn: (n) => `البيع يفتح بعد ${ar(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  openAlways: 'متاحة للبيع في أي وقت',
  seasonOver: 'أيام البيع خلصت',
  changeDays: 'تعديل الأيام',
  nobodyYet: 'لسه محدش',
  nobodyPays: 'محدش بيدفعه دلوقتي',
  ifTheyRenew: (n) =>
    `${ar(n, 'واحد هيدفعه', 'اتنين هيدفعوه', 'هيدفعوه', 'هيدفعوه')} لو ${n === 1 ? 'جدد' : 'جددوا'}`,
  payThis: (n) =>
    ar(n, 'واحد بالسعر ده', 'اتنين بالسعر ده', 'بالسعر ده', 'بالسعر ده'),
  today: 'السعر النهارده',
  nowSince: (d) => `السعر من ${d}`,
  offSince: 'مش متاحة للبيع. السعر',
  span: (a, b) => `من ${a} لـ ${b}`,
  pull: 'السعر الجديد. اسحب أو استخدم الأسهم',
  ifPublished: 'السعر الجديد، لسه ما اتنشرش',
  byMuch: (m, p, up) => `${up ? 'أعلى' : 'أقل'} بـ ${m}، ${LTR(`${p}%`)}`,
  stepsSay: (m, d, n) => `السعر ${m} من ${d}. عدد المشتركين ${n}.`,
  forLength: (len) => `سعر واحد لمدة ${len}`,
  divided: (m) => `يعني ${m} في الشهر`,
  lifterGets: (m, p) => `نصيب ${LTR('LIFTER')} من كل عملية بيع ${m} (${p})`,
  compare: 'مقارنة',
  compareWith: 'مقارنة',
  pickFirst: 'اختار أول باقة',
  pickNext: (n) => `هتقارن ${iso(n)} بأنهي باقة؟`,
  editPrice: 'تعديل السعر أو التفاصيل',
  history: 'سجل التغييرات',
  subscribers: 'المشتركين والطلبات',
  slide: 'بص لقدام',
  slideNow:
    'النهارده كل واحد بيدفع السعر اللي اشترك بيه. حرّك التاريخ وشوف كل واحد هيدفع كام لو جدد.',
  slideSay: (d, n, all, m) =>
    n
      ? `لحد ${d} هيكون ميعاد التجديد جه لـ ${n} من ${all}. اللي يختار يجدد هيدفع ${m}.`
      : `لحد ${d} لسه مفيش ميعاد تجديد جه.`,
  slideOff: 'بيع الباقة متوقف، فمحدش يقدر يجدد عليها.',
  both: 'متطابق في الباقتين',
  differ: (n) => ar(n, 'فرق واحد', 'فرقين', 'فروق', 'فرق'),
  moreBy: (m) => `${m} زيادة`,
  sameFor: (s) => s,
  sameLevel: (s) => iso(s),
  sameGroup: (s) => s,
  samePrice: (m) => m,
  sameShare: (m) => `نصيب ${LTR('LIFTER')} ${m}`,
  sameSale: 'متاحة للبيع',
  sameOff: 'مش متاحة للبيع',
  sameMonth: (m) => `${m} في الشهر`,
  row: {
    price: 'السعر',
    month: 'بيساوي في الشهر',
    share: `نصيب ${LTR('LIFTER')}`,
    length: 'المدة',
    level: 'المستوى',
    group: 'المجموعة',
    gets: 'العميل بياخد',
    sale: 'البيع',
  },
  none1: 'مش موجود',
  noCompare: 'عملة مختلفة',
  only: 'هنا بس',
  swap: 'اختار باقة تانية',
  empty0: 'لسه مفيش حاجة هنا',
  found: (n) => (n ? `${n} مطابقة` : 'مفيش'),
  nothingFound: (q) =>
    `مفيش نتيجة لـ «${iso(q)}». جرّب اسم أو مستوى أو سعر تاني.`,
  where: 'مكانها',
  whereHint: 'اختار مكان فاضي. الأماكن المليانة باقات موجودة عندك.',
  previewAs: 'زي ما العميل هيشوفها',
  noPrice: 'السعر',
  noName: 'الاسم',
  otherLength: 'مدة تانية بالأيام',
  group4: 'بتتباع في',
  offShort: 'مش للبيع',
  showing: 'الرقم الظاهر على كل باقة',
  perSale: `نصيب ${LTR('LIFTER')} من البيعة`,
  putSale: 'اعرضها للبيع',
  pickPlace: 'اختار مكان فاضي الأول',
  pullHint: 'اسحب بالعرض، أو اضغط واكتب',
  unseen: (n) =>
    `${ar(n, 'واحد كمان على سعر', 'اتنين كمان على أسعار', 'كمان على أسعار', 'كمان على أسعار')} أقدم مش مرسومة هنا. كلهم في القايمة تحت.`,
  pullSay:
    'اسحب على الشريط، أو اضغط على الرقم واكتبه. العلامات هي باقاتك الموجودة هنا.',
  evenWith: (s) => `نفس سعر ${s}.`,
  above: (s) => `أغلى من ${s}.`,
  below: (s) => `أرخص من ${s}.`,
  words: 'الاسم والتفاصيل',
  getsHints: { en: 'One thing on each line', ar: 'كل حاجة في سطر' },
  shareSame: 'زي باقي مساحة العمل دي.',
  notKept: 'ما اتحفظتش. الأسماء لسه زي ما هي. اتأكد من النت وجرّب تاني.',
  aMonthTag: 'في الشهر',
  saleTag: 'من كل بيعة',
  whatIf: 'لو حصل',
  whatIfNote: 'ده افتراض بس. محدش ملزم يجدد، ومفيش حاجة هنا محسوبة فلوس جاية.',
  restored: (m) => `رجعت لـ ${m}. العملاء الجداد هيدفعوه من دلوقتي.`,
  keysTitle: 'اختصارات الصفحة دي',
  keysAll: 'كل الاختصارات',
  keys: {
    find: 'دوّر في الباقات',
    make: 'باقة جديدة',
    compare: 'قارن بين باقتين',
    shows: 'السعر كامل، في الشهر، نصيب LIFTER',
    levels: 'أسماء المستويات',
    groups: 'روح لمجموعة',
    move: 'اتنقل بين الباقات',
    enter: 'افتح الباقة',
    edit: 'تعديل السعر أو التفاصيل',
    sale: 'ركّز على مفتاح البيع',
    save: 'انشر أو احفظ',
    back: 'ارجع أو الغي',
    step: 'زوّد أو قلّل الرقم',
    step10: 'عشر خطوات مرة واحدة',
    here: 'القايمة دي',
  },
  noPlace: 'اختار مكانها',
  aMonthShort: (m) => `${m} في الشهر`,
  lifterShort: (m) => `نصيب ${LTR('LIFTER')} ${m}`,
  onShort: (n) => `${n} للبيع`,
  opens: (d) => `متاحة للبيع من ${d}`,
  over: 'أيام البيع خلصت',
  waits: (all) => ar(all, 'باقة واحدة', 'باقتين', 'باقات', 'باقة'),
  shows: {
    price: 'السعر كامل',
    month: 'في الشهر',
    share: `نصيب ${LTR('LIFTER')}`,
  },
  season: (a, b, day, today) =>
    b && b < today
      ? 'خلصت'
      : a && a > today
        ? `بتفتح ${day(a)}`
        : b
          ? `لحد ${day(b)}`
          : '',
  slideRest: (n) =>
    `وفيه ${ar(n, 'واحد لسه ما بدأش، فملوش ميعاد تجديد', 'اتنين لسه ما بدأوش، فملهمش ميعاد تجديد', 'لسه ما بدأوش، فملهمش ميعاد تجديد', 'لسه ما بدأوش، فملهمش ميعاد تجديد')}.`,
  way: 'من اليمين للشمال',
  title: 'الباقات',
  add: 'باقة جديدة',
  counts: (all, sale) => {
    const n = ar(all, 'باقة واحدة', 'باقتين', 'باقات', 'باقة');
    return all === sale
      ? `${n}، ${all === 1 ? 'معروضة' : 'كلهم معروضين'} للبيع`
      : `${n}، منهم ${sale} للبيع`;
  },
  keeps: (p) => `نصيب ${LTR('LIFTER')} ${p}`,
  keepsHere: (p, m) => `نصيب ${LTR('LIFTER')} ${p}، يعني ${m}`,
  all: 'الكل',
  find: 'اسم أو مستوى أو سعر',
  show: 'اعرض',
  none: (q) => `مفيش باقة فيها «${iso(q)}»`,
  clear: 'امسح البحث',
  market: { Egypt: 'مصر', International: 'دولي' },
  kind: { 'Year-round': 'طول السن\u0640ة', Promotional: 'وقت الع\u0640روض' },
  h: {
    name: 'الباقة',
    level: 'المستوى',
    length: 'المدة',
    people: 'مشتركين',
    month: 'في الشهر',
    price: 'السعر',
    so: 'السعر لحد دلوقتي',
    then: 'التجديدات',
  },
  length: (months, days) =>
    months === null
      ? ar(days, 'يوم واحد', 'يومين', 'أيام', 'يوم')
      : ar(months, 'شهر', 'شهرين', 'شهور', 'شهر'),
  aMonth: (m) => `${m} في الشهر`,
  subs: (n) =>
    n ? ar(n, 'مشترك واحد', 'اتنين', 'مشتركين', 'مشترك') : 'لسه محدش',
  next: (d) => `أقرب تجديد ${d}`,
  off: 'مش متاحة للبيع',
  on: 'للبيع',
  open: (n) => `افتح ${n}`,
  pick: (n) => `قارن ${n}`,
  picked: (n) => `بتقارن ${iso(n)}. علّم على باقة تانية.`,
  how: 'علّم على باقتين وشوف الفرق بينهم بس.',
  stop: 'وقّف المقارنة',
  more: (s) => `أطول بـ ${s}`,
  less: (s) => `أقصر بـ ${s}`,
  otherMoney: 'عملة تانية',
  two: 'الفرق بينهم',
  same: 'متطابق في الباقتين',
  sameAll: 'الباقتين شروطهم واحدة.',
  with: 'قارن مع',
  change1: 'الباقة الأولى',
  change2: 'الباقة التانية',
  gets: 'العميل بياخد إيه',
  getsNone: 'لسه مفيش حاجة مكتوبة',
  onlyHere: 'هنا بس',
  notHere: 'مش موجودة هنا',
  share: `نصيب ${LTR('LIFTER')}`,
  sale: 'معروضة للبيع؟',
  who: 'مشتركين دلوقتي',
  sum: (longer, m, per) => [longer, m, per].filter(Boolean).join(' '),
  comma: '، ',
  sumLonger: (n, by) => `${iso(n)} أطول بـ ${by}`,
  sumSameLength: (n) => `${iso(n)} نفس المدة`,
  costs: (m, up) => `و${up ? 'أغلى' : 'أرخص'} بـ ${m}`,
  costsSame: 'وبنفس السعر',
  permonth: (m, up) => `يعني ${up ? 'أغلى' : 'أوفر'} بـ ${m} في الشهر`,
  noSum: 'العملتين مختلفين، فالأسعار مش متقارنة.',
  close: 'اقفل',
  textIn: 'لغة الوصف',
  offNote: (n) =>
    `مش للبيع: مفيش روابط جديدة${n ? `، و${ar(n, 'المشترك اللي عليها مش هينفع يجدد', 'المشتركين الاتنين مش هينفع يجددوا', 'مشتركين مش هينفع يجددوا', 'مشترك مش هينفع يجددوا')} عليها` : ''}.`,
  back: 'كل الباقات',
  since: (d) => `من ${d}`,
  edit: 'تعديل السعر أو التفاصيل',
  selling: 'متاحة للبيع',
  lineNow: 'دلوقتي',
  lineToday: 'النهارده',
  lineRenew: 'التجديدات',
  lineRenewTo: (m) => `التجديد بـ ${m}`,
  lineSays: (m, d, n, next) =>
    `السعر ${m} من ${d}. ${n ? `فيه ${ar(n, 'مشترك واحد', 'اتنين مشتركين', 'مشتركين', 'مشترك')}.` : 'محدش مشترك.'}${next ? ` أقرب تجديد يوم ${next}.` : ''}`,
  lineDraft: (a, b) =>
    `لو نشرت، السعر هيتغير من ${a} لـ ${b} النهارده. كل مشترك مكمّل باللي اشتراه لحد ما يخلص.`,
  nameIn: { en: 'الاسم بالإنجليزي', ar: 'الاسم بالعربي' },
  getsIn: {
    en: 'العميل بياخد إيه، بالإنجليزي',
    ar: 'العميل بياخد إيه، بالعربي',
  },
  inAr: 'بالعربي',
  inEn: 'بالإنجليزي',
  noAr: 'لسه مفيش كلام بالعربي. اللي بيقرا عربي مش هيشوف حاجة هنا.',
  noEn: 'لسه مفيش كلام بالإنجليزي. اللي بيقرا إنجليزي مش هيشوف حاجة هنا.',
  people: 'المشتركين والطلبات',
  peopleNone: 'لسه محدش اشتراها.',
  is: {
    link: 'رابط متبعت',
    waiting: 'مستني الموافقة',
    ready: 'لسه ما بدأش',
    on: 'مشترك',
    ended: 'اشتراك منتهي',
  },
  sums: (on, w, l, e) =>
    [
      on && ar(on, 'مشترك واحد', 'اتنين مشتركين', 'مشتركين', 'مشترك'),
      w && ar(w, 'واحد مستني', 'اتنين مستنيين', 'مستنيين', 'مستنيين'),
      l && ar(l, 'رابط متبعت', 'رابطين متبعتين', 'روابط متبعتة', 'رابط متبعت'),
      e &&
        ar(
          e,
          'اشتراك منتهي',
          'اشتراكين منتهيين',
          'اشتراكات منتهية',
          'اشتراك منتهي',
        ),
    ]
      .filter(Boolean)
      .join('، '),
  ends: (d) => `بيخلص ${d}`,
  endedOn: (d) => `خلص ${d}`,
  until: (d) => `مفتوح لحد ${d}`,
  noEnd: 'المدة بتبدأ لما يبدأ',
  pays: (m) => `اشترى بـ ${m}`,
  then: (m) => `وبعدها ${m}`,
  seeAll: (n) => `اعرض الـ ${n} كلهم`,
  seeLess: 'اعرض أقل',
  before: 'سجل التغييرات',
  current: 'الحالية',
  first: 'أول إصدار',
  wasPrice: (a, b) => `السعر من ${a} لـ ${b}`,
  wasName: 'اسم جديد',
  wasGets: 'وصف جديد',
  wasShare: (a, b) => `نصيب ${LTR('LIFTER')} من ${a} لـ ${b}`,
  again: 'استخدمها تاني',
  editing: 'التفاصيل',
  price: 'السعر',
  currency: 'العملة',
  oneCurrency: 'باقات مصر بالجنيه بس',
  reset: 'رجّعها',
  was: (s) => `كان ${s}`,
  affects: 'مين هيدفع إيه، وإمتى',
  affectsSame: 'السعر زي ما هو للكل. غيّره وهتشوف هنا مين هيدفع الجديد وإمتى.',
  toNew: 'العملاء الجداد',
  toNewWhen: 'أول ما تنشر',
  toNewOff: 'لما ترجع للبيع',
  toLinks: (n) =>
    ar(n, 'رابط متبعت', 'رابطين متبعتين', 'روابط متبعتة', 'رابط متبعت'),
  toLinksWhen: (d) => `شغال بالسعر اللي اتبعت بيه لحد ${d}`,
  toWait: (n) =>
    ar(
      n,
      'واحد مستني الموافقة',
      'اتنين مستنيين الموافقة',
      'مستنيين الموافقة',
      'مستنيين الموافقة',
    ),
  toWaitWhen: 'الموافقة بالسعر اللي سجّلوا بيه',
  toOn: (n) => ar(n, 'مشترك واحد', 'اتنين مشتركين', 'مشتركين', 'مشترك'),
  toOnWhen: 'مفيش حاجة هتتغير لحد نهاية الاشتراك الحالي',
  toRenew: (n) =>
    ar(
      n,
      'المشترك الحالي لو جدد',
      'المشتركين الاتنين لو جددوا',
      'مشتركين حاليين لو جددوا',
      'مشترك حالي لو جددوا',
    ),
  toRenewWhen: (d) => (d ? `كل واحد في معاده، وأولهم ${d}` : 'وقت ما يجددوا'),
  toRenewOff: 'لما ترجع للبيع بس',
  noRenew: 'مش هينفع يجدد هنا',
  shortOff: (m) => `محدش هيدفع ${m} غير لما ترجع للبيع.`,
  toBack: (n) =>
    ar(
      n,
      'اشتراك منتهي من غير تجديد',
      'اشتراكين منتهيين من غير تجديد',
      'اشتراكات منتهية من غير تجديد',
      'اشتراك منتهي من غير تجديد',
    ),
  toBackWhen: 'لو حصل اشتراك جديد',
  keep: 'زي ما هو',
  each: 'اعرضهم بالاسم',
  eachLess: 'اخفي الأسماء',
  nameNote: 'اللي اشتروها قبل كده هيفضلوا شايفين الاسم القديم في التطبيق.',
  shareNote: (a, b) =>
    `نصيب ${LTR('LIFTER')} هيبقى ${b} من المبيعات الجديدة والتجديدات. اللي اتباع قبل كده فاضل على ${a}.`,
  shareOther: (p) => `باقي مساحة العمل على ${p}.`,
  publish: 'انشر',
  publishAt: (m) => `انشر بـ ${m}`,
  review: 'شوف مين هيدفع كام',
  publishing: 'بينشر',
  cancel: 'إلغاء',
  nothing: 'لسه مفيش أي تعديل.',
  short: (n, m) =>
    n
      ? `العملاء الجداد هيدفعوا ${m}، وكمان ${ar(n, 'مشترك واحد لو جدد', 'اتنين مشتركين لو جددوا', 'مشتركين لو جددوا', 'مشترك لو جددوا')}.`
      : `العملاء الجداد بس هيدفعوا ${m}.`,
  shortSame: 'السعر زي ما هو',
  done: (m) => `اتنشرت بـ ${m}. العملاء الجداد هيدفعوه من دلوقتي.`,
  goBack: (m) => `ارجع لـ ${m}`,
  hide: 'اخفي الرسالة',
  farQ: (m) => `تنشر بـ ${m}؟`,
  farBody: (m, was, p, up) =>
    `ده ${up ? 'أغلى' : 'أرخص'} بـ ${p} من سعر النهارده ${was}. الروابط اللي هتتعمل بعد النشر هتفضل بـ ${m} لمدة 24 ساعة حتى لو صلّحته.`,
  doneSame: 'اتنشرت. العملاء الجداد هيشوفوا الشروط الجديدة من دلوقتي.',
  failed:
    'ما اتنشرتش. مفيش حاجة اتغيرت عند حد وكلامك لسه موجود. اتأكد من النت وجرّب تاني.',
  leave: 'تخرج من غير ما تنشر؟',
  leaveBody: 'اللي كتبته هيروح. مفيش حاجة هتتغير عند أي عميل.',
  leaveNewBody: 'اللي كتبته هيروح. مفيش باقة هتتضاف.',
  stay: 'كمّل تعديل',
  go: 'اخرج',
  stopQ: (n) => `توقّف بيع ${iso(n)}؟`,
  stopA: 'مش هينفع يتعمل لها روابط تسجيل جديدة.',
  stopLinks: (n) =>
    `${ar(n, 'الرابط المتبعت', 'الرابطين المتبعتين', 'روابط متبعتة', 'رابط متبعت')} لسه ${n === 1 ? 'شغال' : 'شغالين'} لحد ما ${n === 1 ? 'ينتهي' : 'ينتهوا'}.`,
  stopOn: (n, d) =>
    `${ar(n, 'مشترك واحد هيكمّل', 'اتنين مشتركين هيكمّلوا', 'مشتركين هيكمّلوا', 'مشترك هيكمّلوا')} عادي${d ? `، وأول واحد بيخلص ${d}` : ''}. بس مش هينفع ${n === 1 ? 'يجدد' : 'يجددوا'} على الباقة دي، والفريق هيختار ${n === 1 ? 'له' : 'لهم'} باقة تانية.`,
  stopNone: 'محدش مشترك فيها.',
  stopWait: (n) =>
    `${ar(n, 'واحد مستني الموافقة ينفع يتوافق عليه', 'اتنين مستنيين الموافقة ينفع يتوافق عليهم', 'مستنيين الموافقة ينفع يتوافق عليهم', 'مستنيين الموافقة ينفع يتوافق عليهم')} عادي.`,
  stopBack: 'تقدر ترجّعها للبيع في أي وقت.',
  stopYes: 'وقّف البيع',
  stopNo: 'سيبها للبيع',
  sold: 'بقت للبيع. ينفع يتعمل لها روابط جديدة.',
  soldLater: (d) => `بقت للبيع، بس المجموعة دي بتفتح يوم ${d}.`,
  soldOver: 'بقت للبيع، بس فترة المجموعة دي خلصت.',
  unsold: 'ما بقتش للبيع.',
  saleFailed: 'ما اتنفذتش. لسه زي ما هي. جرّب تاني.',
  saleUnsure: 'مفيش رد رجع، فمش متأكدين اتغيرت ولا لأ. جرّب تاني من غير قلق.',
  saleChanged: 'السعر اتغير من مكان تاني. بص عليه الأول وبعدين اعرضها للبيع.',
  linkBy: (n) => (n ? `من ${iso(n)}` : 'رابط تسجيل'),
  noPersonName: 'من غير اسم',
  frozen: 'مشترك، موقوف مؤقتًا',
  trouble: {
    changed: (m) =>
      `ما اتنشرتش: فيه تعديل تاني نزل وأنت بتكتب، والسعر دلوقتي ${m}. كلامك لسه موجود. راجعه وانشر تاني.`,
    taken:
      'ما اتحفظتش: فيه باقة اتضافت في المكان ده دلوقتي. كلامك لسه موجود. اختار مكان تاني.',
    refused: 'ما اتقبلتش. راجع الأسماء والكلام والسعر وجرّب تاني.',
    denied: 'خرجت من حسابك، أو مساحة العمل دي مش مسموح فيها. مفيش حاجة اتغيرت.',
    unsure:
      'مفيش رد رجع، فمش متأكدين نزلت ولا لأ. كلامك لسه موجود. جرّب تاني من غير قلق، مش هتتكرر.',
  },
  newTitle: 'باقة جديدة',
  newWhere: 'مين يقدر يشتريها',
  newWhen: 'إمتى',
  newLength: 'المدة',
  otherDays: 'مدة تانية',
  days: 'عدد الأيام',
  newLevel: 'المستوى',
  fixed: 'المكان والمدة والمستوى مش بيتغيروا بعد الحفظ.',
  taken: (n) => `المكان ده فيه ${iso(n)}.`,
  takenGo: 'افتحها',
  takenTag: 'موجودة',
  nameHint: { en: 'Strength Foundations', ar: 'أساسيات القوة' },
  getsHint: 'كل حاجة في سطر',
  preview: 'العميل هيقرا إيه',
  previewNone: 'الاسم والسعر هيظهروا هنا وأنت بتكتب.',
  putOn: 'اعرضها للبيع دلوقتي',
  putOnNo: 'هتتحفظ، بس محدش يقدر يشتريها لحد ما تعرضها للبيع.',
  putOnYes: 'روابط التسجيل الجديدة تقدر تستخدمها على طول.',
  promoWhen: (w) => `باقات العروض هنا بتتباع ${w}.`,
  promoShut: 'الروابط الجديدة مش هتستخدمها النهارده، في الأيام دي بس.',
  oneTongue: {
    en: 'لسه مفيش كلام بالإنجليزي. اللي بيقرا إنجليزي مش هيعرف بياخد إيه.',
    ar: 'لسه مفيش كلام بالعربي. اللي بيقرا عربي مش هيعرف بياخد إيه.',
  },
  nameEmpty: 'اكتب الاسم',
  save: 'احفظ الباقة',
  saveOn: 'احفظ واعرض للبيع',
  saving: 'بيحفظ',
  saved: (n) => `${iso(n)} اتحفظت.`,
  savedOn: (n) => `${iso(n)} بقت للبيع.`,
  saveFailed: 'ما اتحفظتش. كلامك لسه موجود. اتأكد من النت وجرّب تاني.',
  wrong: {
    price: 'اكتب سعر أكبر من 0، وبحد أقصى رقمين بعد العلامة',
    en: 'الاسم لحد 120 حرف',
    ar: 'الاسم لحد 120 حرف',
    getsEn: 'اكتب كلام عادي لحد 1,000 حرف',
    getsAr: 'اكتب كلام عادي لحد 1,000 حرف',
    share: 'اكتب نسبة من 0 لـ 100',
    days: 'اكتب عدد أيام من 1 لـ 3,650',
    place: 'اختار مدة أو مستوى تاني',
  },
  period: (a, b) =>
    a && b ? `من ${a} لـ ${b}` : a ? `من ${a}` : b ? `لحد ${b}` : 'في أي وقت',
  periodQ: (m) => `إمتى باقات العروض تتباع: ${m}`,
  periodBody:
    'برة الأيام دي مش هينفع يتعمل رابط جديد. الروابط المتبعتة والتجديدات مش بتتأثر.',
  from: 'أول يوم',
  to: 'آخر يوم',
  open1: 'سيب اليوم فاضي لو مفيش حد.',
  periodWrong: 'آخر يوم لازم يبقى بعد أول يوم',
  periodNot: 'مقفولة دلوقتي',
  saveDays: 'احفظ الأيام',
  levels: 'أسماء المستويات',
  levelsBody:
    'الأسماء بس هي اللي بتتغير، في مساحة العمل دي، وفي كل مكان مرة واحدة. الترتيب من الأول للتالت ثابت.',
  levelN: (n, l) =>
    `المستوى ${['الأول', 'التاني', 'التالت'][n - 1]} ${l === 'ar' ? 'بالعربي' : 'بالإنجليزي'}`,
  saveNames: 'احفظ الأسماء',
  settled: 'اتحفظ.',
  emptyTitle: 'لسه مفيش باقات',
  emptyBody:
    'الباقة هي اللي العميل بيشتريه: سعر ومدة وبياخد إيه. ضيف أول واحدة وروابط التسجيل تقدر تستخدمها.',
  loadFailed: 'الباقات ما حمّلتش',
  loadFailedBody: 'مفيش حاجة اتغيرت. اتأكد من النت وجرّب تاني.',
  retry: 'جرّب تاني',
  proto: 'نموذج بباقات وناس مش حقيقيين. مفيش حاجة بتتحفظ.',
  state: 'العينة',
};
export const words = (l: Locale): Words => (l === 'ar' ? AR : EN);
