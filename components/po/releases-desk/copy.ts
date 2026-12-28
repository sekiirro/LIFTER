/* Words of the Releases page. Arabic is written first as Egyptian speech, with Western digits. Whole clauses, so both
   languages agree whatever is chosen. */
import type {
  BlockType,
  Portal,
  Release,
  TemplateId,
} from '../../../lib/platform-owner/releases';
import { inOrder, type Lang } from '../../../lib/releases/model';

const en = {
  title: 'Releases',
  lead: 'Write it once, see it in all four apps, then let it go.',
  writing: 'Drafts',
  st_left: 'Draft, not finished',
  st_sent: 'Sent {t}',
  st_ready: 'Look it over and publish',
  tag_failed: 'Did not go out',
  tag_unsure: 'Not sure it went out',
  f_trainer: 'trainers',
  f_owner: 'workspace owners',
  f_sales: 'sales',
  f_client: 'clients',
  writingLead: 'Only you can see these.',
  coming: 'Scheduled',
  comingLead: 'They go out by themselves.',
  gone: 'Published',
  goneLead: 'Newest first. What went out keeps its words.',
  downTitle: 'Taken down',
  downLead: 'Nobody sees these any more.',
  onStage: 'Shown above',
  seeAbove: 'Show it in the apps above',
  langDone: 'Written',
  langLeft: '{n} left',
  english: 'English',
  arabic: 'Arabic',
  everyoneF: 'Everyone',
  filterBy: 'Only what reached',
  noneFor: 'Nothing went out to {who} yet.',
  notFor: '{who} don’t get this one.',
  notForMore: 'You are only looking. Nothing changes until you say so.',
  include: 'Send it to them too',
  takeOut: 'Leave them out',
  included: '{who} get it too now.',
  leftOut: '{who} don’t get it any more.',
  allKeys: 'Keyboard shortcuts',
  thisPage: 'On this page',
  k_new: 'New update',
  k_find: 'Find an update',
  k_apps: 'Look at one of the four apps',
  k_lang: 'The message in the other language',
  k_gap: 'Next thing that is missing',
  k_try: 'Try it the way they do',
  k_part: 'Previous or next part',
  k_save: 'Save now',
  k_back: 'Close, or go back',
  k_none: 'Publishing has no shortcut on purpose.',
  savedNow: 'Saved. It also saves by itself while you write.',
  allWritten: 'Both languages are written.',
  dropHere: 'Let go to place it',
  draw: 'Draw a box around what changed',
  drawBody:
    'That part rises out of the picture, large enough to read. Arrow keys move the box, with Shift they change its size.',
  drawAgain: 'Draw again',
  drawOff: 'Show the whole picture instead',
  drawNone: 'Nothing is marked yet',
  isOut: 'It’s with them',
  newOne: 'New update',
  takenDown: 'Taken down',
  find: 'Find an update',
  nothingFound: 'No update has “{q}” in it.',
  clear: 'Clear the search',
  showAll: 'Show all {n}',
  showTaken: 'Taken down ({n})',
  hideTaken: 'Hide what was taken down',
  noneSent: 'Nothing went out yet.',
  noneWaiting: 'Nothing is waiting. Start one when something changes.',
  empty: 'Nothing has gone out yet',
  emptyBody:
    'Write what changed once. Here you see how it opens for trainers, owners, sales and clients.',
  failed: 'The updates did not load',
  failedBody: 'Check your connection. Nothing you wrote is lost.',
  again: 'Try again',
  loading: 'Loading updates',
  untitled: 'No title yet',
  carryOn: 'Continue writing',
  look: 'Open',
  retryOpen: 'See what happened',
  more: 'More',
  copy: 'Make a copy',
  copied: 'A copy is in your drafts.',
  takeDown: 'Take down',
  putBack: 'Put back in drafts',
  change: 'Change it',
  remove: 'Delete',
  removed: 'Deleted.',
  undo: 'Undo',
  ready: 'Ready to publish',
  didNotGo: 'Did not go out, {t}',
  notSure: 'Not sure it went out, {t}',
  ofThem: '{done} of {views}',
  toTheEnd: 'who opened it read it to the end.',
  andMore1: 'and 1 more',
  andMoreN: 'and {n} more',
  example: 'Example',
  goesOut: 'Goes out {t}',
  results: '{views} opened it, {done} read it to the end',
  noResults: 'Nobody has opened it yet',
  resultsTour: '{tour} took the tour',
  resultsStop: 'most who stopped did so on part {n}',
  viewAs: 'View as',
  getsAuto: 'Opens by itself',
  getsQuiet: 'In What’s New',
  notTheirs: 'Doesn’t get it',
  back: 'All updates',
  summaryPh: 'One line for the What’s New list',
  titlePh: 'Title for the What’s New list',
  version: 'Version',
  versionNone: 'Add a version',
  versionHint: 'Numbers only, like 2.6 or 2.6.1. The next free one is {v}.',
  versionUse: 'Use {v}',
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Not saved. Kept in this window.',
  saveAgain: 'Save again',
  publish: 'Publish',
  nextGap1: '1 missing',
  nextGapN: '{n} missing',
  write: 'Write',
  read: 'Read',
  pair: 'Side by side',
  mode: 'How to look at it',
  language: 'Language',
  device: 'Screen',
  computer: 'Computer',
  phone: 'Phone',
  dark: 'Dark',
  light: 'Light',
  inOther: { en: 'In English', ar: 'In Arabic' },
  otherPh: 'Write it here too',
  isMissing: 'Missing',
  same: 'Everyone reads the same words',
  own: 'Only {who} read this',
  sameWords: 'The same words',
  ownWords: 'Different words',
  addBelow: 'Add below',
  up: 'Move up',
  down: 'Move down',
  twin: 'Copy',
  del: 'Remove',
  settings: 'Settings',
  partN: 'Part {n}',
  addPart: 'Add a part',
  partMore: 'This part',
  partCopy: 'Copy this part',
  partLeft: 'Move earlier',
  partRight: 'Move later',
  partDel: 'Remove this part',
  partGone: 'Part removed.',
  blockGone: 'Removed.',
  changeWho: 'Choose who gets it',
  who: 'Who gets it',
  where: 'Where',
  allWs: 'All workspaces',
  someWs: 'Only some',
  words: 'Words',
  oneSet: 'The same for everyone',
  ownSet: 'Different for each app',
  ownNote: 'Each app starts with the words you have now.',
  oneNote: 'The words for {who} are used for everyone. The others are removed.',
  how: 'How it reaches them',
  quiet: 'Only in What’s New',
  quietBody: 'A number shows on their menu. They read it when they want.',
  auto: 'Opens by itself',
  autoBody: 'It opens over whatever they are doing.',
  place: 'Where on the screen',
  modal: 'In the middle',
  sheet: 'From the bottom',
  spotlight: 'In the corner',
  after: 'If they close it',
  once: 'It doesn’t come back',
  until: 'It comes back until they finish it',
  done: 'Done',
  before: 'Before it goes out',
  stop1: 'One thing is missing',
  stopN: '{n} things are missing',
  go: 'Fix',
  fixFirst: 'Go to what’s missing',
  hole: 'Not written in {l} yet',
  ownFor: 'Write different words for {who}',
  ownDone: 'Each app has its own words now.',
  notSureNote:
    'We couldn’t check whether this went out, so it can’t be changed or sent until we know.',
  firstOther:
    '“{title}” opens first for anyone who hasn’t finished it. This one opens the next time they come.',
  now: 'Now',
  later: 'On a date',
  at: 'Date and time, Cairo',
  ack: 'Yes, open it by itself over what they are doing',
  ackNeeded:
    'Confirm that it may open by itself, or change it to wait in What’s New.',
  sendNow: 'Publish to {who}',
  sendLater: 'Schedule for {who}',
  cancel: 'Not now',
  sending: 'Publishing…',
  checking: 'The connection dropped. Checking whether it went out…',
  asking: 'Checking whether it went out…',
  noGo: 'It did not go out',
  noGoBody:
    'The connection dropped before it arrived. Nobody saw it, and everything you wrote is here.',
  noGoSafe: 'Trying again can’t send it twice.',
  still: 'We still don’t know',
  stillBody:
    'There is no connection, so we can’t check. Your words are kept. Don’t start a new one: check again when you are back online.',
  check: 'Check again',
  wasOut: 'It did go out',
  wasOutBody:
    'The connection dropped right after it arrived. Everyone gets it once.',
  out: 'It’s out',
  outBody: '{who} have it now.',
  planned: 'It’s planned',
  plannedBody: 'Goes out {t}. Until then you can change it.',
  takenV: '{v} is already used by “{title}”',
  takenBody: 'Every update that went out has its own number.',
  close: 'Close',
  takeTitle: 'Take “{title}” down?',
  takeBody:
    'It disappears from What’s New for everyone, also for those who read it. Publishing it again won’t reopen it for people who closed it.',
  delTitle: 'Delete “{title}”?',
  delBody: 'This can’t be undone.',
  keep: 'Keep it',
  changeTitle: 'Change it before it goes out?',
  changeBody:
    'It goes back to your drafts and no longer goes out by itself. Its time, {t}, is offered again when you publish.',
  picture: 'Picture',
  choose: 'Choose a picture',
  fromComputer: 'From this computer',
  tooBig: 'Choose a picture under 2 MB (PNG, JPEG, WebP or GIF).',
  alt: 'What the picture shows, for people who can’t see it',
  beforePic: 'Before',
  afterPic: 'After',
  startAt: 'Where the handle starts',
  videoAt: 'Address of the video (https)',
  press: 'When pressed',
  mainBtn: 'Main button',
  secondBtn: 'Second button',
  addSecond: 'Add a second button',
  dropSecond: 'Remove the second button',
  a_next: 'Goes to the next part',
  a_close: 'Closes it',
  a_open: 'Opens a page',
  a_tour: 'Starts a tour',
  whichPage: 'Which page',
  whichTour: 'Which tour',
  noTour: 'There is no tour for {who} yet.',
  opensPage: 'In their app this opens {page}.',
  startsTour: 'In their app this starts the tour “{tour}”.',
  addPoint: 'Add a point',
  dropPoint: 'Remove this point',
  mark: 'Mark',
  pickStart: 'How do you want to start?',
  ph_heading: 'What changed, in a few words',
  ph_text: 'Why it helps them, in a sentence or two',
  ph_primary: 'Button',
  ph_point: 'One thing that is better',
  ph_more: 'A few more words, if needed',
  broughtBack: 'Words that had not been saved are back.',
  alreadyOut:
    'It went out a moment ago, so it can’t go back to your drafts. You can take it down.',
  signedOut:
    'You are signed out. Sign in again in another tab; your words stay here.',
  noAnswer: 'No answer came. Look at how it stands before you try again.',
  changedMeanwhile:
    'It was changed in another window. This is how it stands now.',
  putBackDone: 'It’s back in your drafts.',
  takenDone: 'Taken down. Nobody sees it any more.',
  c_elsewhere: 'These words were changed in another window',
  c_elsewhereBody: 'What you write here isn’t saved until you choose.',
  c_not_draft: 'It already went out from another window',
  c_not_draftBody: 'Your last changes are not in it.',
  c_gone: 'It was deleted in another window',
  c_goneBody: 'Your words are still here.',
  c_see: 'Show the newer version',
  c_seeOut: 'Show what went out',
  c_copy: 'Keep mine as a copy',
  uploading: 'Adding the picture…',
  picFailed: 'The picture was not added. Check your connection and try again.',
  off1: '{names} switched updates off. Its clients won’t get this one, even if it must be read.',
  offN: '{off} of {total} workspaces switched updates off: {names}. Their clients won’t get this one, even if it must be read.',
  offAll:
    'Every workspace you chose switched updates off, so nobody would get this',
  offWait: 'Checking which workspaces switched updates off…',
  offFail: 'We couldn’t check which workspaces switched updates off.',
  others: 'and {n} more',
  without: 'Publish without {who}',
  sameTime: 'The time it had: {t}',
  timeGone: 'The time it had has passed.',
  blockedNow:
    'Something it needs changed since you opened this. Here is what is missing now.',
  wsFind: 'Find a workspace',
  wsNone: 'No workspace has that name.',
  wsFail: 'The workspaces did not load.',
  wsMore: 'Type a name to see the others.',
  h_title: 'What happened to it',
  h_published: 'Published {t}',
  h_scheduled: 'Scheduled for {t}',
  h_draft: 'Back to a draft {t}',
  h_archived: 'Taken down {t}',
} as const;
type Words = {
  [K in keyof typeof en]: (typeof en)[K] extends string
    ? string
    : { en: string; ar: string };
};
export type DeskCopy = Words;

const ar: Words = {
  title: 'التحديثات',
  lead: 'اكتبه مرة، وشوفه في الأربع تطبيقات، وبعدين ابعته.',
  writing: 'المسودات',
  st_left: 'مسودة لسه ما خلصتش',
  st_sent: 'اتبعت {t}',
  st_ready: 'راجعه وانشره',
  tag_failed: 'ما اتبعتش',
  tag_unsure: 'مش أكيد اتبعت',
  f_trainer: 'المدربين',
  f_owner: 'أصحاب المساحات',
  f_sales: 'السيلز',
  f_client: 'العملاء',
  writingLead: 'محدش شايفها غيرك.',
  coming: 'المتحدد معادها',
  comingLead: 'هتتنشر لوحدها.',
  gone: 'اللي اتنشر',
  goneLead: 'الأحدث الأول. اللي اتبعت كلامه بيفضل زي ما هو.',
  downTitle: 'اتشالت',
  downLead: 'محدش بقى شايفها.',
  onStage: 'معروض فوق',
  seeAbove: 'اعرضه في التطبيقات فوق',
  langDone: 'مكتوب',
  langLeft: 'فاضل {n}',
  english: 'إنجليزي',
  arabic: 'عربي',
  everyoneF: 'الكل',
  filterBy: 'اللي وصل لـ',
  noneFor: 'لسه مفيش حاجة وصلت لـ{who}.',
  notFor: 'ده مش رايح لـ{who}.',
  notForMore: 'أنت بتتفرج بس. مفيش حاجة بتتغيّر غير لما تقول.',
  include: 'ابعته ليهم كمان',
  takeOut: 'شيلهم',
  included: '{who} هيوصلهم كمان.',
  leftOut: '{who} مش هيوصلهم خلاص.',
  allKeys: 'اختصارات الكيبورد',
  thisPage: 'في الصفحة دي',
  k_new: 'تحديث جديد',
  k_find: 'دوّر على تحديث',
  k_apps: 'اتفرج على تطبيق من الأربعة',
  k_lang: 'الرسالة باللغة التانية',
  k_gap: 'الحاجة الناقصة اللي بعدها',
  k_try: 'جرّبه زي ما هيوصلهم',
  k_part: 'الجزء اللي قبله أو اللي بعده',
  k_save: 'احفظ دلوقتي',
  k_back: 'اقفل، أو ارجع',
  k_none: 'النشر مالوش اختصار، وده مقصود.',
  savedNow: 'اتحفظ. وهو كمان بيتحفظ لوحده وأنت بتكتب.',
  allWritten: 'اللغتين مكتوبين.',
  dropHere: 'سيبها عشان تتحط هنا',
  draw: 'ارسم مربع حوالين اللي اتغيّر',
  drawBody:
    'الجزء ده هيطلع من الصورة كبير ومقروء. الأسهم بتحرّك المربع، ومع Shift بتغيّر حجمه.',
  drawAgain: 'ارسم من جديد',
  drawOff: 'اعرض الصورة كلها بدل كده',
  drawNone: 'لسه محدّدتش حاجة',
  isOut: 'وصلهم',
  newOne: 'تحديث جديد',
  takenDown: 'اتشال',
  find: 'دوّر على تحديث',
  nothingFound: 'مفيش تحديث فيه «{q}».',
  clear: 'امسح البحث',
  showAll: 'اعرض الـ {n} كلهم',
  showTaken: 'اللي اتشال ({n})',
  hideTaken: 'اخفي اللي اتشال',
  noneSent: 'لسه مفيش حاجة اتبعتت.',
  noneWaiting: 'مفيش حاجة مستنية. ابدأ واحد لما حاجة تتغيّر.',
  empty: 'لسه مفيش تحديثات',
  emptyBody:
    'اكتب اللي اتغيّر مرة واحدة، وشوف هنا هيفتح إزاي عند المدربين وأصحاب المساحات والسيلز والعملاء.',
  failed: 'التحديثات ما فتحتش',
  failedBody: 'راجع الإنترنت. مفيش حاجة كتبتها ضاعت.',
  again: 'جرّب تاني',
  loading: 'التحديثات بتفتح',
  untitled: 'لسه من غير عنوان',
  carryOn: 'كمّل كتابة',
  look: 'افتحه',
  retryOpen: 'شوف حصل إيه',
  more: 'المزيد',
  copy: 'اعمل نسخة',
  copied: 'النسخة بقت في المسودات.',
  takeDown: 'شيله من عند الناس',
  putBack: 'رجّعه للمسودات',
  change: 'عدّل فيه',
  remove: 'امسحه',
  removed: 'اتمسح.',
  undo: 'رجّعه',
  ready: 'جاهز للنشر',
  didNotGo: 'ما اتبعتش، {t}',
  notSure: 'مش أكيد اتبعت، {t}',
  ofThem: '{done} من {views}',
  toTheEnd: 'فتحوه وقروه للآخر.',
  andMore1: 'وحاجة كمان',
  andMoreN: 'و{n} حاجات كمان',
  example: 'مثال',
  goesOut: 'هيتبعت {t}',
  results: '{views} فتحوه، و{done} قروه للآخر',
  noResults: 'لسه محدش فتحه',
  resultsTour: '{tour} خدوا الجولة',
  resultsStop: 'أغلب اللي وقفوا، وقفوا عند جزء {n}',
  viewAs: 'شوف بعين',
  getsAuto: 'بيفتح لوحده',
  getsQuiet: 'في «التحديثات»',
  notTheirs: 'مش واصله',
  back: 'كل التحديثات',
  summaryPh: 'سطر واحد يظهر في قايمة التحديثات',
  titlePh: 'العنوان في قايمة التحديثات',
  version: 'الإصدار',
  versionNone: 'حط رقم إصدار',
  versionHint: 'أرقام بس، زي 2.6 أو 2.6.1. الرقم الفاضي اللي بعده {v}.',
  versionUse: 'خليه {v}',
  saved: 'محفوظ',
  saving: 'بيتحفظ…',
  unsaved: 'ما اتحفظش. الكلام لسه في الشاشة دي.',
  saveAgain: 'احفظ تاني',
  publish: 'انشر',
  nextGap1: 'ناقص حاجة',
  nextGapN: 'ناقص {n}',
  write: 'اكتب',
  read: 'اقرا',
  pair: 'جنب بعض',
  mode: 'طريقة العرض',
  language: 'اللغة',
  device: 'الشاشة',
  computer: 'كمبيوتر',
  phone: 'موبايل',
  dark: 'غامق',
  light: 'فاتح',
  inOther: { en: 'بالإنجليزي', ar: 'بالعربي' },
  otherPh: 'اكتبه هنا كمان',
  isMissing: 'ناقص',
  same: 'الكل بيقرا نفس الكلام',
  own: '{who} بس اللي بيقروا ده',
  sameWords: 'نفس الكلام',
  ownWords: 'كلام مختلف',
  addBelow: 'زوّد تحته',
  up: 'لفوق',
  down: 'لتحت',
  twin: 'انسخه',
  del: 'شيله',
  settings: 'الإعدادات',
  partN: 'جزء {n}',
  addPart: 'زوّد جزء',
  partMore: 'الجزء ده',
  partCopy: 'انسخ الجزء',
  partLeft: 'قدّمه',
  partRight: 'أخّره',
  partDel: 'شيل الجزء',
  partGone: 'الجزء اتشال.',
  blockGone: 'اتشال.',
  changeWho: 'اختار هيوصل لمين',
  who: 'هيوصل لمين',
  where: 'فين',
  allWs: 'كل المساحات',
  someWs: 'مساحات معيّنة',
  words: 'الكلام',
  oneSet: 'واحد للكل',
  ownSet: 'مختلف لكل تطبيق',
  ownNote: 'كل تطبيق هيبدأ بالكلام اللي مكتوب دلوقتي.',
  oneNote: 'كلام {who} هيبقى للكل، والباقي هيتشال.',
  how: 'هيوصلهم إزاي',
  quiet: 'في «التحديثات» بس',
  quietBody: 'هيظهر رقم في القايمة عندهم، ويقروه وقت ما يحبوا.',
  auto: 'يفتح لوحده',
  autoBody: 'بيفتح فوق أي حاجة بيعملوها.',
  place: 'فين على الشاشة',
  modal: 'في النص',
  sheet: 'من تحت',
  spotlight: 'في الركن',
  after: 'لو قفلوه',
  once: 'ما يرجعش تاني',
  until: 'يرجع لحد ما يخلّصوه',
  done: 'تمام',
  before: 'قبل ما يتبعت',
  stop1: 'ناقص حاجة واحدة',
  stopN: 'ناقص {n} حاجات',
  go: 'صلّحها',
  fixFirst: 'روح للي ناقص',
  hole: 'لسه ما اتكتبش {l}',
  ownFor: 'اكتب كلام مختلف لـ{who}',
  ownDone: 'كل تطبيق بقى ليه كلامه.',
  notSureNote:
    'ما قدرناش نتأكد ده اتبعت ولا لأ، فمش هينفع يتعدّل أو يتبعت لحد ما نعرف.',
  firstOther:
    '«{title}» هيفتح الأول للي لسه ما خلّصهوش. وده هيفتح المرة اللي بعدها.',
  now: 'دلوقتي',
  later: 'في معاد',
  at: 'اليوم والساعة، بتوقيت القاهرة',
  ack: 'أيوه، يفتح لوحده فوق اللي بيعملوه',
  ackNeeded: 'وافق إنه يفتح لوحده، أو خليه يستنى في «التحديثات».',
  sendNow: 'انشره {who}',
  sendLater: 'حدّد المعاد {who}',
  cancel: 'مش دلوقتي',
  sending: 'بيتنشر…',
  checking: 'النت قطع. بنتأكد اتبعت ولا لأ…',
  asking: 'بنتأكد اتبعت ولا لأ…',
  noGo: 'ما اتبعتش',
  noGoBody: 'النت قطع قبل ما يوصل. محدش شافه، وكل اللي كتبته موجود هنا.',
  noGoSafe: 'لو جرّبت تاني، مش ممكن يتبعت مرتين.',
  still: 'لسه مش عارفين',
  stillBody:
    'مفيش نت، فمش قادرين نتأكد. كلامك محفوظ. ما تبدأش واحد جديد، واتأكد تاني لما النت يرجع.',
  check: 'اتأكد تاني',
  wasOut: 'اتبعت فعلًا',
  wasOutBody: 'النت قطع بعد ما وصل على طول. كل واحد هيوصله مرة واحدة.',
  out: 'اتبعت',
  outBody: 'وصل {who} دلوقتي.',
  planned: 'المعاد اتحدد',
  plannedBody: 'هيتبعت {t}. لحد وقتها تقدر تعدّل فيه.',
  takenV: 'رقم {v} مستخدم في «{title}»',
  takenBody: 'كل تحديث اتبعت ليه رقمه لوحده.',
  close: 'اقفل',
  takeTitle: 'تشيل «{title}» من عند الناس؟',
  takeBody:
    'هيختفي من «التحديثات» عند الكل، حتى اللي قروه. ولو نشرته تاني، مش هيفتح للي قفلوه قبل كده.',
  delTitle: 'تمسح «{title}»؟',
  delBody: 'مش هينفع ترجّعه.',
  keep: 'سيبه',
  changeTitle: 'تعدّل فيه قبل ما يتبعت؟',
  changeBody:
    'هيرجع للمسودات، ومش هيتبعت لوحده خلاص. ومعاده، {t}، هيتعرض عليك تاني وأنت بتنشره.',
  picture: 'الصورة',
  choose: 'اختار صورة',
  fromComputer: 'من الكمبيوتر',
  tooBig: 'اختار صورة أقل من 2 ميجا (PNG أو JPEG أو WebP أو GIF).',
  alt: 'الصورة فيها إيه، للي مش هيشوفها',
  beforePic: 'قبل',
  afterPic: 'بعد',
  startAt: 'المقبض يبدأ منين',
  videoAt: 'عنوان الفيديو (https)',
  press: 'لما يدوسوا عليه',
  mainBtn: 'الزرار الأساسي',
  secondBtn: 'الزرار التاني',
  addSecond: 'زوّد زرار تاني',
  dropSecond: 'شيل الزرار التاني',
  a_next: 'يروح للجزء اللي بعده',
  a_close: 'يقفله',
  a_open: 'يفتح صفحة',
  a_tour: 'يبدأ جولة',
  whichPage: 'أنهي صفحة',
  whichTour: 'أنهي جولة',
  noTour: 'لسه مفيش جولة لـ{who}.',
  opensPage: 'في تطبيقهم ده بيفتح {page}.',
  startsTour: 'في تطبيقهم ده بيبدأ جولة «{tour}».',
  addPoint: 'زوّد نقطة',
  dropPoint: 'شيل النقطة',
  mark: 'العلامة',
  pickStart: 'عايز تبدأ إزاي؟',
  ph_heading: 'إيه اللي اتغيّر، في كام كلمة',
  ph_text: 'هيفيدهم في إيه، في جملة أو اتنين',
  ph_primary: 'الزرار',
  ph_point: 'حاجة بقت أحسن',
  ph_more: 'كلمتين زيادة، لو محتاج',
  broughtBack: 'الكلام اللي ما كانش اتحفظ رجع.',
  alreadyOut:
    'اتبعت من لحظة، فمش هينفع يرجع للمسودات. تقدر تشيله من عند الناس.',
  signedOut: 'أنت خرجت من حسابك. سجّل دخولك في تاب تاني، وكلامك هيفضل هنا.',
  noAnswer: 'ما جاش رد. بص على وضعه دلوقتي قبل ما تجرّب تاني.',
  changedMeanwhile: 'اتغيّر من شاشة تانية. ده وضعه دلوقتي.',
  putBackDone: 'رجع للمسودات.',
  takenDone: 'اتشال. محدش بقى شايفه.',
  c_elsewhere: 'الكلام ده اتغيّر من شاشة تانية',
  c_elsewhereBody: 'اللي بتكتبه هنا مش هيتحفظ لحد ما تختار.',
  c_not_draft: 'ده اتبعت خلاص من شاشة تانية',
  c_not_draftBody: 'آخر تعديلاتك مش فيه.',
  c_gone: 'ده اتمسح من شاشة تانية',
  c_goneBody: 'كلامك لسه موجود هنا.',
  c_see: 'اعرض النسخة الأحدث',
  c_seeOut: 'اعرض اللي اتبعت',
  c_copy: 'خلّي كلامي في نسخة',
  uploading: 'الصورة بتتحط…',
  picFailed: 'الصورة ما اتحطتش. راجع الإنترنت وجرّب تاني.',
  off1: '{names} قافلة التحديثات. عملاءها مش هيوصلهم ده، حتى لو لازم يتقري.',
  offN: '{off} من {total} مساحات قافلين التحديثات: {names}. عملاءهم مش هيوصلهم ده، حتى لو لازم يتقري.',
  offAll: 'كل المساحات اللي اخترتها قافلة التحديثات، فمحدش هيوصله ده',
  offWait: 'بنشوف أنهي مساحات قافلة التحديثات…',
  offFail: 'ما قدرناش نعرف أنهي مساحات قافلة التحديثات.',
  others: 'و{n} كمان',
  without: 'انشره من غير {who}',
  sameTime: 'المعاد اللي كان ليه: {t}',
  timeGone: 'المعاد اللي كان ليه عدّى.',
  blockedNow: 'حاجة محتاجها اتغيّرت من ساعة ما فتحته. ده اللي ناقص دلوقتي.',
  wsFind: 'دوّر على مساحة',
  wsNone: 'مفيش مساحة بالاسم ده.',
  wsFail: 'المساحات ما فتحتش.',
  wsMore: 'اكتب اسم عشان تشوف الباقي.',
  h_title: 'حصل له إيه',
  h_published: 'اتنشر {t}',
  h_scheduled: 'اتحدد معاده {t}',
  h_draft: 'رجع مسودة {t}',
  h_archived: 'اتشال {t}',
};
export const deskCopy = (l: Lang): DeskCopy => (l === 'ar' ? ar : en);

export const APP: Record<Portal, Record<Lang, string>> = {
  trainer: { en: 'Trainers', ar: 'المدربين' },
  workspace_owner: { en: 'Workspace owners', ar: 'أصحاب المساحات' },
  sales: { en: 'Sales', ar: 'السيلز' },
  client: { en: 'Clients', ar: 'العملاء' },
};
const FOR: Record<Portal, string> = {
  trainer: 'للمدربين',
  workspace_owner: 'لأصحاب المساحات',
  sales: 'للسيلز',
  client: 'للعملاء',
};
const mid = (s: string) =>
  s === 'Workspace owners'
    ? 'workspace owners'
    : s === 'Sales'
      ? 'sales'
      : s.toLowerCase();

/** "trainers and clients"; with `to`, in Arabic, "للمدربين والعملاء". */
export function people(
  portals: readonly Portal[],
  l: Lang,
  to = false,
): string {
  const list = inOrder(portals);
  if (l === 'ar') {
    if (list.length === 4) return to ? 'للكل' : 'الكل';
    return list
      .map((p, i) => (i === 0 ? (to ? FOR[p] : APP[p].ar) : `و${APP[p].ar}`))
      .join(' ');
  }
  if (list.length === 4) return 'everyone';
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    list.map((p) => mid(APP[p].en)),
  );
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function whoClause(r: Release, l: Lang): string {
  const a = r.audience;
  const names =
    a.scope === 'workspaces'
      ? a.workspaceIds.map((id) => a.labels[id] ?? id)
      : [];
  if (r.portals.length === 0)
    return l === 'ar' ? 'لسه مش رايح لحد.' : 'For nobody yet.';
  if (l === 'ar') {
    const where =
      a.scope === 'all'
        ? 'كل المساحات'
        : names.length === 0
          ? 'مساحات لسه ما اخترتهاش'
          : names.length === 1
            ? `\u2068${names[0]}\u2069`
            : names.length === 2
              ? 'مساحتين'
              : `${names.length} مساحات`;
    return `${people(r.portals, 'ar', true)}، في ${where}.`;
  }
  const where =
    a.scope === 'all'
      ? 'all workspaces'
      : names.length === 0
        ? 'workspaces you haven’t chosen yet'
        : names.length === 1
          ? `\u2068${names[0]}\u2069`
          : `${names.length} workspaces`;
  return `For ${people(r.portals, 'en')}, in ${where}.`;
}
export function howClause(r: Release, l: Lang): string {
  if (r.delivery === 'history')
    return l === 'ar'
      ? 'هيستنى في «التحديثات»، ومش هيفتح لوحده.'
      : 'Waits in What’s New. It doesn’t open by itself.';
  if (l === 'ar') {
    const place = {
      modal: 'في نص الشاشة',
      sheet: 'من تحت',
      spotlight: 'في الركن',
    }[r.presentation];
    return `هيفتح لوحده ${place}، ${r.dismissal === 'once' ? 'مرة واحدة' : 'لحد ما يخلّصوه'}.`;
  }
  const place = {
    modal: 'in the middle of the screen',
    sheet: 'from the bottom',
    spotlight: 'in the corner',
  }[r.presentation];
  return `Opens by itself ${place}, ${r.dismissal === 'once' ? 'once' : 'until they finish it'}.`;
}

export const BLOCK: Record<BlockType, Record<Lang, string>> = {
  heading: { en: 'Heading', ar: 'عنوان' },
  text: { en: 'Text', ar: 'كلام' },
  image: { en: 'Picture', ar: 'صورة' },
  compare: { en: 'Before and after', ar: 'قبل وبعد' },
  video: { en: 'Video', ar: 'فيديو' },
  highlights: { en: 'Points', ar: 'نقط' },
  divider: { en: 'Line', ar: 'خط' },
  buttons: { en: 'Buttons', ar: 'زراير' },
};
export const STARTS: {
  id: TemplateId;
  en: [string, string];
  ar: [string, string];
}[] = [
  {
    id: 'simple',
    en: ['A small change', 'A heading, a sentence and a button'],
    ar: ['تغيير صغير', 'عنوان وجملة وزرار'],
  },
  {
    id: 'feature',
    en: ['Something new', 'With a few points'],
    ar: ['حاجة جديدة', 'ومعاها كام نقطة'],
  },
  {
    id: 'compare',
    en: ['Before and after', 'Two pictures with a handle'],
    ar: ['قبل وبعد', 'صورتين بينهم مقبض'],
  },
  {
    id: 'redesign',
    en: ['A new look', 'Three parts, ending with a tour'],
    ar: ['شكل جديد', '3 أجزاء، وآخرهم جولة'],
  },
  {
    id: 'interactive',
    en: ['Show them around', 'Starts a tour'],
    ar: ['لفّ بيهم', 'بيبدأ جولة'],
  },
  {
    id: 'important',
    en: ['Must be read', 'Opens by itself until they finish it'],
    ar: ['لازم يتقري', 'بيفتح لوحده لحد ما يخلّصوه'],
  },
  { id: 'blank', en: ['An empty one', ''], ar: ['واحد فاضي', ''] },
];

const zone = 'Africa/Cairo';
export function whenText(iso: string, l: Lang, now = new Date()): string {
  const d = new Date(iso);
  const loc = l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const day = (x: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(x);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  const gap = Math.round(
    (Date.parse(day(d)) - Date.parse(day(now))) / 86_400_000,
  );
  if (Math.abs(gap) <= 1) {
    const w = new Intl.RelativeTimeFormat(l === 'ar' ? 'ar-EG' : 'en-GB', {
      numeric: 'auto',
    }).format(gap, 'day');
    return `${l === 'ar' ? { '-1': 'امبارح', '0': 'النهارده', '1': 'بكرة' }[String(gap)] : w}, ${time}`.replace(
      ',',
      l === 'ar' ? '،' : ',',
    );
  }
  const date = new Intl.DateTimeFormat(loc, {
    timeZone: zone,
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() && Math.abs(gap) > 300
      ? { year: 'numeric' as const }
      : {}),
  }).format(d);
  return gap > 0
    ? l === 'ar'
      ? `${date}، ${time}`
      : `${date}, ${time}`
    : date;
}
/** "for" joins the word after it in Arabic: للسيلز, لأصحاب. */
const joined = (s: string) =>
  s.replace(/لـ\s?ال/g, 'لل').replace(/لـ\s?أ/g, 'لأ');
export const fill = (s: string, v: Record<string, string | number>) =>
  joined(s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? '')));
/** Arabic counts: 3 to 10 takes the plural it is written in, more takes the singular. */
export const count = (n: number, one: string, many: string, l: Lang) =>
  n === 1
    ? one
    : l === 'ar' && n > 10
      ? fill(many, { n }).replace('حاجات', 'حاجة')
      : l === 'ar' && n === 2
        ? fill(many, { n }).replace('2 حاجات', 'حاجتين')
        : fill(many, { n });
