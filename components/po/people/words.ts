/** Words of one person's page. Egyptian Arabic is written, not translated, and never guesses anybody's gender. */
import type { Locale } from '../../../lib/design/preferences';
import type { DisputeWhy, Role } from '../../../lib/platform-owner/people';

const en = {
  look: 'Change look',
  lookTitle: 'How should {name} look?',
  lookNew: 'How should they look?',
  lookSaved: '{name}’s new look is saved',
  saveLook: 'Save look',
  done: 'Done',
  shuffle: 'Surprise me',
  pick: 'Pick a character',
  more: 'Show others',
  own: 'Make your own',
  none: 'None',
  kept: 'You can change it any time.',
  head: 'Hair',
  face: 'Face',
  body: 'Clothes',
  beard: 'Beard',
  glasses: 'Glasses',
  ground: 'Background',
  colours: 'Colours',
  skin: 'Skin',
  hair: 'Hair',
  wear: 'Clothes',
  nth: '{what} {n}',
  at: '{ws} +{n}',
  joined: '{name} just joined',
  former: '{n} left the team',
  start: 'In the team since',
  was: 'Was in {ws} until {d}.',
  account: 'Account',
  title: 'Add someone',
  newest: 'The newest {n} are shown',
  minLeft: '{n} min left',
  team: 'The team',
  hasClients: '{n} here',
  /* name */
  nameShort: 'Write 2 letters or more',
  nameLeft: '{n} letters left',
  nameHint: 'Enter saves, Esc puts it back',
  /* head */
  here: 'Signed in {ago}',
  roleOf: '{role}. See what this role can do',
  /* invitation */
  madeOn: 'Account made',
  linkSent: 'Link sent',
  linkSentN: 'Link sent {n} times',
  firstIn: 'First sign-in',
  waitingFor: 'Waiting for {name}',
  linkGone: 'This link stopped working {ago}',
  linkOk: 'This link works for {n} more minutes',
  linkOk1: 'This link works for 1 more minute',
  /* account */
  tenure: 'In the team',
  openPay: 'Open the salary',
  /* removal */
  endAll: 'Closes every workspace and removes the account.',
  endMoves: '{n} move to other coaches.',
  endLink: 'The account goes, and the link stops working.',
  endNone: 'Removes the account.',
  outOf: 'Take out of this workspace',
  report: 'Performance report',
  outTitle: 'Only {ws} closes',
  outStays: 'The account stays, with {ws}.',
  outStaysN: 'The account stays, with {n} other workspaces.',
  outNowhere: 'The account stays in LIFTER, with no workspace.',
  outClients: '{n} here wait until you choose their next coach.',
  wholeAccount: 'Remove the whole account instead',
  leaves: 'Leaves',
  stays: 'Stays',
  holdOut: 'Hold to take out',
  outBusy: 'Taking out',
  early: 'Nothing changed. Hold until it fills.',
  armed: 'Nothing changes until you press again.',
  restTwice: 'Nothing changed. Press twice.',
  useTwice: 'Press twice instead',
  useHold: 'Hold instead',
  holding: 'Keep holding',
  again: 'Press again',
  holdHelp: 'Press and hold until it fills. Letting go early changes nothing.',
  holdHelpTwice: 'Press it twice. The first press changes nothing.',
  outTwice: 'Take out',
  goneTwice: 'Remove',
  closeTwice: 'Close access',
  /* roles */
  roles: 'What each role can do',
  isRole: '{name}',
  canN: 'can do {n} of {m}',
  nOf: '{n} of {m}',
  allOf: 'All {m}',
  fixed: 'The role is chosen when the account is made, and stays.',
  gCoach: 'Coaching',
  gClients: 'New clients',
  gMoney: 'Money and subscriptions',
  gSpace: 'Access and look',
  onlyYou: 'Only you: prices, refunds, deleting clients and staff accounts.',
  sOwner: 'Runs the workspace: team, clients and money.',
  sCoach: 'Coaches clients: plans, check-ins and progress.',
  sSales: 'Brings clients in: links and payments.',
  /* points */
  points: 'Points',
  soFar: 'so far in {m}',
  inMonth: 'in {m}',
  why: 'What made them',
  less: 'Close',
  closedOn: 'Closed {d}',
  openMonth: 'Still open',
  notClosed: 'Not closed yet',
  pResults: 'Transformations and what clients said',
  pBack: 'Given back after you looked into it',
  pCoverBack: 'Cover reward given back after a check',
  byYou: 'By you, {d}',
  belongs: 'belongs to {m}',
  movedTo: 'Moved to {name}',
  movedFrom: 'Came from {name}',
  empty: 'No points yet',
  emptyCoach:
    'Points come with a new client’s first plans, and with covering a colleague’s check-in.',
  emptySales: 'The first one comes when a client from their link is approved.',
  emptyMonth: 'Nothing was counted in {m}.',
  emptyNow: 'Nothing counted in {m} yet.',
  payIn: '{m}’s {n} add {amount} to {s}’s salary',
  payPaid: '{m}’s {n} added {amount} to {s}’s salary, paid',
  payZero: '{m} ended at zero or below, so it adds nothing to {s}’s salary',
  payWait: '{m} still has to be closed in {ws} before its {n} can be paid',
  payNo: 'A point had no value in {m}',
  give: 'Add or take off',
  add: 'Add',
  take: 'Take off',
  reason: 'Why?',
  reasonHint: 'A few words. It stays with the points.',
  needReason: 'Write a reason first',
  needPoints: 'Choose more than 0',
  amount: 'How many points',
  where: 'In which workspace',
  addN: 'Add {n}',
  takeN: 'Take off {n}',
  late: '{m} is closed, so this counts in {now} and stays marked as {m}’s.',
  savedAdd: '{n} added for {name}',
  savedTake: '{n} taken off {name}',
  look2: 'Look into it',
  lookWhy: 'What looks wrong?',
  review: 'You’re looking into this',
  giveBack: 'Give back {n}',
  stands: 'It stands',
  takeMore: 'Take off more',
  wasBack: 'You gave it back',
  wasBackIn: 'You gave it back. It counts in {m}',
  wasStands: 'You looked: it stands',
  wasMore: 'You took off more',
  reviewOn: 'Marked. Decide when you’re ready.',
  gaveBack: '{n} back for {name}',
  leftIt: 'It stands. Nothing changed.',
  move: 'Move',
  moveTo: 'Whose client was it?',
  moveNone: 'No other coach works there',
  moved: 'The point moved to {name}',
  fix: 'Write {m}’s results',
  fixTitle: '{m}’s results',
  changes: 'Transformations',
  good: 'Happy clients',
  bad: 'Unhappy clients',
  eachIs: '{n} each',
  savedResults: '{m}’s results are saved',
  save: 'Save',
  how: 'How points work',
  hStart:
    'A new client’s first nutrition plan (+0.5) and first workout plan (+0.5), each to the coach who delivers it.',
  hCover: 'Another coach’s waiting check-in, covered.',
  hSale: 'A client from their link is approved. Once per client.',
  hPlan: 'Those first plans came after the deadline.',
  hCheck: 'A check-in passed the coach’s 24 hours, or its review was refused.',
  hRefund: 'That first purchase was refunded.',
  hResults: 'What you write each month about results and feedback.',
  hHand: 'What you add or take off, always with a reason.',
  hNever: 'Saving a plan, changing it or renewing never earns a point.',
  moreDays: 'Show {n} more',
  strikes: '{n} late in the last 90 days. LIFTER asks you to look at 3.',
  square: '1 square is {n} points',
  soon90: 'Late first plans',
  /* what can go wrong */
  stale:
    'Somebody changed this a moment ago. The page shows the newest now, so look again.',
  noSeat: '{ws} has no free seat for this role',
  noSeats: 'One of these workspaces has no free seat for this role',
  wsClosed: 'This workspace is suspended or archived',
  alreadyGone: 'They have already left the team',
  tooSoon: 'A link went out less than a minute ago',
  tooMany: 'Five links went out in the last hour. Try again later.',
  halfMade:
    '{name}’s account is made, but the salary and the email are missing. Send the link here, and set the salary in payroll.',
  closedNow: 'This can’t be changed any more',
  alreadyPaid:
    'Those points are in a salary that is paid, so their value stays',
  otherCurrency: 'The salary of that month is in another currency',
  unsure:
    'No answer came back. The page shows how things stand now, so look before you try again.',
  lookFailed: 'The new look wasn’t saved',
  removedSoon:
    '{name} was removed. Their clients move to other coaches within a minute.',
  pointsFailed: 'The points couldn’t be read',
  reading: 'Reading the points',
  linkNever: 'The email with the link never went out',
  noLink: 'No link yet',
  /* value of a point */
  valueSet: 'Give points a value',
  valueEach: '{amount} a point',
  valueTitle: 'What is one point worth?',
  valueFrom: 'From the points of',
  valueHelp:
    'They go with the salary of the month after, once the month is closed. Points below zero never take anything off.',
  valueHelpSame:
    'They go with the same month’s salary, once the month is closed. Points below zero never take anything off.',
  payRuns: '{m} is still running. It goes with {m}’s salary.',
  payNone: '{m}’s points are in no salary yet.',
  valueStays: 'Months that are paid keep the value they had.',
  valueSave: 'Save value',
  valueNone: 'No value',
  valueNeed: 'Write an amount',
  valueSaved: 'A point of {name} is worth {amount} now',
  valueOff: '{name}’s points no longer add to the salary',
  byName: 'By {name}, {d}',
  planMoved: 'A late first plan was counted for someone else',
  lateNow: 'This counts in {now}.',
};
const ar: typeof en = {
  look: 'غيّر الشكل',
  lookTitle: 'شكل {name} يبقى إزاي؟',
  lookNew: 'الشكل يبقى إزاي؟',
  lookSaved: 'شكل {name} الجديد اتحفظ',
  saveLook: 'احفظ الشكل',
  done: 'تمام',
  shuffle: 'فاجئني',
  pick: 'اختار شخصية',
  more: 'وريني غيرهم',
  own: 'اعمل شكل بنفسك',
  none: 'من غير',
  kept: 'تقدر تغيّرها في أي وقت.',
  head: 'الشعر',
  face: 'الوش',
  body: 'اللبس',
  beard: 'الدقن',
  glasses: 'النضارة',
  ground: 'الخلفية',
  colours: 'الألوان',
  skin: 'البشرة',
  hair: 'الشعر',
  wear: 'اللبس',
  nth: '{what} {n}',
  at: '{ws} +{n}',
  joined: 'أول دخول لـ {name} دلوقتي',
  former: '{n} خرجوا من الفريق',
  start: 'في الفريق من',
  was: 'كان الشغل في {ws} لحد {d}.',
  account: 'الحساب',
  title: 'ضيف حد للفريق',
  newest: 'ظاهر أحدث {n}',
  minLeft: 'فاضل {n} دقيقة',
  team: 'الفريق',
  hasClients: '{n} هنا',
  nameShort: 'اكتب حرفين أو أكتر',
  nameLeft: 'فاضل {n} حرف',
  nameHint: 'Enter بيحفظ، وEsc بيرجّعه',
  here: 'آخر دخول {ago}',
  roleOf: '{role}. شوف صلاحيات الدور ده',
  madeOn: 'الحساب اتعمل',
  linkSent: 'اللينك اتبعت',
  linkSentN: 'اللينك اتبعت {n} مرات',
  firstIn: 'أول دخول',
  waitingFor: 'مستنيين {name}',
  linkGone: 'اللينك ده وقف {ago}',
  linkOk: 'اللينك ده شغّال {n} دقيقة كمان',
  linkOk1: 'اللينك ده شغّال دقيقة واحدة كمان',
  tenure: 'في الفريق',
  openPay: 'افتح المرتب',
  endAll: 'بيقفل كل المساحات ويشيل الحساب.',
  endMoves: '{n} هيروحوا لمدربين تانيين.',
  endLink: 'الحساب بيتشال، واللينك بيقف.',
  endNone: 'بيشيل الحساب.',
  outOf: 'شيل من المساحة دي',
  report: 'تقرير الأداء',
  outTitle: 'هيتقفل {ws} بس',
  outStays: 'الحساب بيفضل، ومعاه {ws}.',
  outStaysN: 'الحساب بيفضل، ومعاه {n} مساحات تانية.',
  outNowhere: 'الحساب بيفضل في LIFTER، من غير أي مساحة.',
  outClients: '{n} هنا هيستنوا لحد ما تختار لهم مدرب.',
  wholeAccount: 'شيل الحساب كله بدل كده',
  leaves: 'هيتقفل',
  stays: 'هيفضل',
  holdOut: 'دوس مطوّل عشان تشيل',
  outBusy: 'بيتشال',
  early: 'مافيش حاجة اتغيّرت. خليك ضاغط لحد ما الزرار يتملي.',
  armed: 'مافيش حاجة هتتغيّر غير لما تضغط تاني.',
  restTwice: 'مافيش حاجة اتغيّرت. اضغط مرتين.',
  useTwice: 'خليها ضغطتين',
  useHold: 'ارجع للضغط المطوّل',
  holding: 'كمّل ضغط',
  again: 'اضغط تاني',
  holdHelp:
    'اضغط وخليك ضاغط لحد ما الزرار يتملي. لو سبته بدري مافيش حاجة بتتغيّر.',
  holdHelpTwice: 'اضغط مرتين. أول ضغطة مش بتغيّر حاجة.',
  outTwice: 'شيل من المساحة',
  goneTwice: 'شيل الحساب',
  closeTwice: 'اقفل الدخول',
  roles: 'كل دور يقدر يعمل إيه',
  isRole: '{name}',
  canN: 'يقدر يعمل {n} من {m}',
  nOf: '{n} من {m}',
  allOf: 'الـ{m} كلهم',
  fixed: 'الدور بيتحدد وقت عمل الحساب ومابيتغيّرش.',
  gCoach: 'التدريب',
  gClients: 'العملاء الجداد',
  gMoney: 'الفلوس والاشتراكات',
  gSpace: 'الدخول والشكل',
  onlyYou: 'ليك إنت بس: الأسعار والاسترجاع وحذف العملاء وحسابات الفريق.',
  sOwner: 'بيدير المساحة: الفريق والعملاء والفلوس.',
  sCoach: 'بيدرّب العملاء: الخطط والمتابعة والتقدّم.',
  sSales: 'بيجيب عملاء: اللينكات والمدفوعات.',
  points: 'النقط',
  soFar: 'لحد دلوقتي في {m}',
  inMonth: 'في {m}',
  why: 'جت منين',
  less: 'اقفل',
  closedOn: 'اتقفل {d}',
  openMonth: 'لسه مفتوح',
  notClosed: 'لسه ما اتقفلش',
  pResults: 'التحوّلات وآراء العملاء',
  pBack: 'رجعت بعد ما بصّيت عليها',
  pCoverBack: 'مكافأة التغطية رجعت بعد المراجعة',
  byYou: 'منك، {d}',
  belongs: 'تخص {m}',
  movedTo: 'اتنقلت لـ {name}',
  movedFrom: 'جت من {name}',
  empty: 'لسه مفيش نقط',
  emptyCoach: 'النقط بتيجي من أول خطط لعميل جديد، ومن تغطية متابعة زميل.',
  emptySales: 'أول نقطة بتيجي لما عميل من اللينك يتقبل.',
  emptyMonth: 'مفيش حاجة اتحسبت في {m}.',
  emptyNow: 'لسه مفيش حاجة اتحسبت في {m}.',
  payIn: '{n} من {m} بتزوّد {amount} على مرتب {s}',
  payPaid: '{n} من {m} زوّدت {amount} على مرتب {s}، واتدفع',
  payZero: '{m} خلص على صفر أو أقل، فمش بيزوّد حاجة على مرتب {s}',
  payWait: '{m} لازم يتقفل في {ws} الأول عشان الـ{n} تتحسب',
  payNo: 'النقطة مكانش ليها قيمة في {m}',
  give: 'زوّد أو اخصم',
  add: 'زوّد',
  take: 'اخصم',
  reason: 'ليه؟',
  reasonHint: 'كلمتين بس، وهيفضلوا مع النقط.',
  needReason: 'اكتب السبب الأول',
  needPoints: 'اختار أكتر من صفر',
  amount: 'كام نقطة',
  where: 'في أنهي مساحة',
  addN: 'زوّد {n}',
  takeN: 'اخصم {n}',
  late: '{m} مقفول، فده هيتحسب في {now} ويفضل مكتوب إنه يخص {m}.',
  savedAdd: '{n} زيادة لـ {name}',
  savedTake: '{n} خصم من {name}',
  look2: 'راجعها',
  lookWhy: 'إيه اللي مش مظبوط؟',
  review: 'إنت بتراجع دي',
  giveBack: 'رجّع {n}',
  stands: 'سيبها',
  takeMore: 'اخصم أكتر',
  wasBack: 'رجّعتها',
  wasBackIn: 'رجّعتها، واتحسبت في {m}',
  wasStands: 'راجعتها وسبتها',
  wasMore: 'خصمت أكتر',
  reviewOn: 'اتعلّمت. قرّر وقت ما تحب.',
  gaveBack: '{n} رجعت لـ {name}',
  leftIt: 'سبتها زي ما هي. مافيش حاجة اتغيّرت.',
  move: 'انقلها',
  moveTo: 'العميل ده كان مع مين؟',
  moveNone: 'مفيش مدرب تاني هناك',
  moved: 'النقطة راحت لـ {name}',
  fix: 'اكتب نتايج {m}',
  fixTitle: 'نتايج {m}',
  changes: 'التحوّلات',
  good: 'عملاء مبسوطين',
  bad: 'عملاء مش مبسوطين',
  eachIs: '{n} لكل واحد',
  savedResults: 'نتايج {m} اتحفظت',
  save: 'احفظ',
  how: 'النقط بتتحسب إزاي',
  hStart:
    'أول خطة تغذية (+0.5) وأول خطة تمرين (+0.5) لعميل جديد، كل واحدة للمدرب اللي بيسلّمها.',
  hCover: 'تغطية متابعة مستنية عند مدرب تاني.',
  hSale: 'عميل من اللينك اتقبل. مرة واحدة لكل عميل.',
  hPlan: 'أول خطتين وصلوا بعد المعاد.',
  hCheck: 'متابعة عدّت الـ 24 ساعة بتاعة المدرب، أو مراجعتها اترفضت.',
  hRefund: 'أول شراء رجع.',
  hResults: 'اللي بتكتبه كل شهر عن النتايج وآراء العملاء.',
  hHand: 'اللي بتزوّده أو تخصمه، ودايمًا معاه سبب.',
  hNever: 'حفظ خطة أو تعديلها أو التجديد عمره ما بيجيب نقطة.',
  moreDays: 'وريني {n} كمان',
  strikes: '{n} متأخرة في آخر 90 يوم. LIFTER بيطلب تبص عليها عند 3.',
  square: 'المربع بـ {n} نقط',
  soon90: 'خطط أولى متأخرة',
  stale: 'حد غيّر ده من شوية. الصفحة دلوقتي بآخر نسخة، فبص تاني.',
  noSeat: 'مفيش مكان فاضي للدور ده في {ws}',
  noSeats: 'واحدة من المساحات دي مفيهاش مكان فاضي للدور ده',
  wsClosed: 'المساحة دي موقوفة أو متأرشفة',
  alreadyGone: 'الحساب ده خرج من الفريق خلاص',
  tooSoon: 'فيه لينك اتبعت من أقل من دقيقة',
  tooMany: 'اتبعت 5 لينكات في آخر ساعة. جرّب بعدين.',
  halfMade:
    'حساب {name} اتعمل، بس المرتب والإيميل ناقصين. ابعت اللينك من هنا، وحدد المرتب من المرتبات.',
  closedNow: 'ده مابقاش ينفع يتغيّر',
  alreadyPaid: 'النقط دي في مرتب اتدفع، فقيمتها ثابتة',
  otherCurrency: 'مرتب الشهر ده بعملة تانية',
  unsure: 'مفيش رد وصل. الصفحة فيها الوضع دلوقتي، فبص قبل ما تجرّب تاني.',
  lookFailed: 'الشكل الجديد ما اتحفظش',
  removedSoon:
    '{name} خرج من الفريق. العملاء هيروحوا لمدربين تانيين خلال دقيقة.',
  pointsFailed: 'معرفناش نقرا النقط',
  reading: 'بنقرا النقط',
  linkNever: 'إيميل اللينك ما اتبعتش أصلًا',
  noLink: 'لسه مفيش لينك',
  valueSet: 'حدد قيمة للنقطة',
  valueEach: '{amount} للنقطة',
  valueTitle: 'النقطة الواحدة بكام؟',
  valueFrom: 'من نقط شهر',
  valueHelp:
    'بتتضاف لمرتب الشهر اللي بعده، بعد ما الشهر يتقفل. ولو النقط تحت الصفر، مفيش حاجة بتتخصم.',
  valueHelpSame:
    'بتتضاف لمرتب نفس الشهر، بعد ما الشهر يتقفل. ولو النقط تحت الصفر، مفيش حاجة بتتخصم.',
  payRuns: 'شهر {m} لسه شغال. نقطه مع مرتب {m}.',
  payNone: 'نقط {m} لسه مش في أي مرتب.',
  valueStays: 'الشهور اللي اتدفعت بتفضل بقيمتها.',
  valueSave: 'احفظ القيمة',
  valueNone: 'من غير قيمة',
  valueNeed: 'اكتب المبلغ',
  valueSaved: 'نقطة {name} بقت بـ {amount}',
  valueOff: 'نقط {name} مابقتش بتزوّد المرتب',
  byName: 'من {name}، {d}',
  planMoved: 'خطة أولى متأخرة اتحسبت لحد تاني',
  lateNow: 'ده بيتحسب في {now}.',
};
export type More = typeof en;
export const moreFor = (l: Locale): More => (l === 'ar' ? ar : en);
export const roleSays = (m: More, r: Role) =>
  ({ owner: m.sOwner, coach: m.sCoach, sales: m.sSales })[r];

const WHY: Record<DisputeWhy, [string, string]> = {
  follow_up_not_recorded: ['The answer wasn’t recorded', 'الرد ما اتسجلش'],
  recorded_time_incorrect: ['The time is wrong', 'الوقت مش مظبوط'],
  client_unreachable: ['The client couldn’t be reached', 'العميل ماكانش بيرد'],
  wrong_trainer_attributed: [
    'It was another coach’s client',
    'العميل مع مدرب تاني',
  ],
  system_or_technical_issue: ['Something broke in LIFTER', 'مشكلة في LIFTER'],
};
export const whyText = (w: DisputeWhy, l: Locale) => WHY[w][l === 'ar' ? 1 : 0];

const tag = (l: Locale) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const monthName = (m: string, l: Locale, short = false) =>
  new Intl.DateTimeFormat(tag(l), {
    month: short && l === 'en' ? 'short' : 'long',
    timeZone: 'UTC',
  }).format(new Date(`${m}-15T00:00:00Z`));
/** Points are whole hundredths. The minus is a real minus, and the number never turns around inside Arabic. */
export const bare = (c: number, sign = false) =>
  `${c < 0 ? '−' : sign && c > 0 ? '+' : ''}${(Math.abs(c) / 100).toLocaleString('en', { maximumFractionDigits: 2 })}`;
export const signed = (c: number) => `\u2066${bare(c, true)}\u2069`;
export function pts(c: number, l: Locale) {
  const n = Math.abs(c) / 100,
    s = `\u2066${bare(c)}\u2069`;
  if (l === 'en') return `${s} ${n === 1 ? 'point' : 'points'}`;
  return n === 1 && c > 0
    ? 'نقطة واحدة'
    : n === 2 && c > 0
      ? 'نقطتين'
      : Number.isInteger(n) && n >= 3 && n <= 10
        ? `${s} نقط`
        : `${s} نقطة`;
}
/** How long somebody has been in the team, in the two largest units. */
export function tenure(iso: string, now: number, l: Locale) {
  const a = new Date(iso),
    b = new Date(now),
    n = Math.max(
      0,
      (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
        b.getUTCMonth() -
        a.getUTCMonth() -
        (b.getUTCDate() < a.getUTCDate() ? 1 : 0),
    ),
    y = Math.floor(n / 12),
    m = n % 12,
    d = Math.max(0, Math.floor((now - a.getTime()) / 86_400_000));
  if (l === 'en')
    return n
      ? [
          y ? `${y} year${y > 1 ? 's' : ''}` : '',
          m ? `${m} month${m > 1 ? 's' : ''}` : '',
        ]
          .filter(Boolean)
          .join(', ')
      : d
        ? `${d} day${d > 1 ? 's' : ''}`
        : 'Since today';
  const say = (
    k: number,
    [one, two, few, many]: [string, string, string, string],
  ) =>
    k === 1 ? one : k === 2 ? two : k <= 10 ? `${k} ${few}` : `${k} ${many}`;
  return n
    ? [
        y ? say(y, ['سنة', 'سنتين', 'سنين', 'سنة']) : '',
        m ? say(m, ['شهر', 'شهرين', 'شهور', 'شهر']) : '',
      ]
        .filter(Boolean)
        .join(' و')
    : d
      ? say(d, ['يوم', 'يومين', 'أيام', 'يوم'])
      : 'من النهارده';
}

/** Sentences that count something. Arabic counts one, two, a few and many differently. */
export function tell(
  kind:
    | 'start'
    | 'planNutrition'
    | 'planWorkout'
    | 'cover'
    | 'coverBack'
    | 'heldCover'
    | 'sale'
    | 'plan'
    | 'check'
    | 'refund'
    | 'change'
    | 'good'
    | 'bad',
  n: number,
  l: Locale,
  of = n,
): string {
  if (l === 'en')
    return {
      start: `${n} new client${n === 1 ? '' : 's'} started`,
      planNutrition: `${n} first nutrition plan${n === 1 ? '' : 's'}`,
      planWorkout: `${n} first workout plan${n === 1 ? '' : 's'}`,
      cover: `${n} check-in${n === 1 ? '' : 's'} covered for a colleague`,
      coverBack: `${n} cover reward${n === 1 ? '' : 's'} taken back`,
      heldCover: `${n} covered check-in${n === 1 ? '' : 's'} waiting for your check`,
      sale: `${n} new client${n === 1 ? '' : 's'} approved`,
      plan: `${n} of ${of} first plan${of === 1 ? '' : 's'} came late`,
      check: `${n} of ${of} check-in${of === 1 ? '' : 's'} late or refused`,
      refund: `${n} first purchase${n === 1 ? '' : 's'} refunded`,
      change: `${n} transformation${n === 1 ? '' : 's'}`,
      good: `${n} happy`,
      bad: `${n} unhappy`,
    }[kind];
  const few = (k: number) => k % 100 >= 3 && k % 100 <= 10;
  const client =
    n === 1
      ? 'عميل جديد'
      : n === 2
        ? 'عميلين جداد'
        : few(n)
          ? `${n} عملاء جداد`
          : `${n} عميل جديد`;
  return {
    start: `${client} ${n === 1 ? 'بدأ' : 'بدأوا'}`,
    planNutrition:
      n === 1
        ? 'أول خطة تغذية لعميل واحد'
        : n === 2
          ? 'أول خطة تغذية لعميلين'
          : few(n)
            ? `أول خطة تغذية لـ ${n} عملاء`
            : `أول خطة تغذية لـ ${n} عميل`,
    planWorkout:
      n === 1
        ? 'أول خطة تمرين لعميل واحد'
        : n === 2
          ? 'أول خطة تمرين لعميلين'
          : few(n)
            ? `أول خطة تمرين لـ ${n} عملاء`
            : `أول خطة تمرين لـ ${n} عميل`,
    cover:
      n === 1
        ? 'متابعة واحدة اتغطّت لزميل'
        : n === 2
          ? 'متابعتين اتغطّوا لزميل'
          : few(n)
            ? `${n} متابعات اتغطّت لزميل`
            : `${n} متابعة اتغطّت لزميل`,
    coverBack:
      n === 1
        ? 'مكافأة تغطية واحدة اتسحبت'
        : n === 2
          ? 'مكافأتين تغطية اتسحبوا'
          : few(n)
            ? `${n} مكافآت تغطية اتسحبت`
            : `${n} مكافأة تغطية اتسحبت`,
    heldCover:
      n === 1
        ? 'متابعة تغطية واحدة مستنية مراجعتك'
        : n === 2
          ? 'متابعتين تغطية مستنيين مراجعتك'
          : few(n)
            ? `${n} متابعات تغطية مستنية مراجعتك`
            : `${n} متابعة تغطية مستنية مراجعتك`,
    sale: `${client} ${n === 1 ? 'اتقبل' : 'اتقبلوا'}`,
    plan: `${n} من ${of} ${few(of) ? 'خطط أولى' : 'خطة أولى'} وصلت متأخر`,
    check: `${n} من ${of} ${few(of) ? 'متابعات' : 'متابعة'} اتأخرت أو اترفضت`,
    refund:
      n === 1
        ? 'أول شراء رجع مرة'
        : n === 2
          ? 'أول شراء رجع مرتين'
          : `أول شراء رجع ${n} مرات`,
    change:
      n === 1
        ? 'تحوّل واحد'
        : n === 2
          ? 'تحوّلين'
          : few(n)
            ? `${n} تحوّلات`
            : `${n} تحوّل`,
    good: n === 1 ? 'واحد مبسوط' : `${n} مبسوطين`,
    bad: n === 1 ? 'واحد مش مبسوط' : `${n} مش مبسوطين`,
  }[kind];
}
