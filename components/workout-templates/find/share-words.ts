/* What is said about sending a workout template to other workspaces. Egyptian Arabic was written first. */
import type { LeftKind } from '../../../lib/workout-templates/sharing';
import type { Locale } from './program';

const ar = {
  send: 'ابعته لمساحات عمل',
  what: 'كل مساحة هتاخد نسخة بتاعتها. اللي يغيّروه يفضل عندهم، ولو غيّرت القالب ده بعدين النسخ اللي اتبعتت مش هتتغيّر.',
  title: 'الاسم اللي هيشوفوه',
  titleWhy:
    'اسم القالب فيه كلمة ممكن تكون اسم حد أو خاصة بالمساحة دي، فمش هيتبعت. اكتب اسم ينفع للكل.',
  titleBad:
    'الاسم ده فاضي، أو فيه اسم حد من المساحة دي أو اسمها أو رقم أو إيميل. اكتب غيره.',
  stays: (n: number) => (n === 1 ? 'حاجة واحدة هتفضل هنا' : `هيفضل هنا: ${n}`),
  staysNone: 'مفيش كلام خاص بالمساحة دي فيه.',
  staysWhy: 'التمارين والمجموعات والعدّات والأوزان والراحة بتروح زي ما هي.',
  staysMore: (n: number) => `وكمان ${n}.`,
  kinds: {
    plan: 'ملاحظة القالب',
    title: 'اسم اليوم',
    day: 'ملاحظة اليوم',
    note: 'ملاحظة التمرين',
    about: 'وصف التمرين',
    name: 'الاسم اللي عندكم، وهيروح باسم المكتبة',
    version: 'نسخة المساحة من التمرين، وهيروح زي المكتبة',
  } satisfies Record<LeftKind, string>,
  day: (n: number) => `يوم ${n}`,
  cant: 'مش هينفع يتبعت كده',
  own: (s: string) =>
    `فيه تمارين بتاعة المساحة دي بس: ${s}. بدّلها بتمارين من المكتبة وابعت تاني.`,
  gone: (s: string) => `فيه تمارين خرجت من المكتبة: ${s}. بدّلها وابعت تاني.`,
  stop: {
    no_days: 'لسه من غير أيام تمرين.',
    empty_day: 'فيه يوم تمرين من غير تمارين. كمّله أو خليه راحة.',
  },
  edit: 'افتح القالب',
  who: 'لمين؟',
  some: 'أختارهم بنفسي',
  someWhy: 'أي مساحة ينفع تاخده، حتى لو خدت قوالب قبل كده',
  first: 'أول توزيع بس',
  firstWhy: (n: number) =>
    n
      ? `المساحات اللي عمرها ما اتبعتلها قالب تمرين: ${n}`
      : 'كل المساحات اتبعتلها قالب تمرين قبل كده',
  firstOnce:
    'المساحات دي بس، ومرة واحدة. اللي هتتعمل بعد كده مش هيوصلها حاجة لوحدها.',
  list: 'مساحات العمل',
  all: (n: number) => `كل اللي ينفع ياخدوه: ${n}`,
  source: 'اتكتب هنا',
  has: 'عندها نسخة، وهتفضل زي ما هي',
  hasChanged: 'عندها نسخة وعدّلت فيها، وهتفضل زي ما هي',
  hasArchived: 'عندها نسخة في الأرشيف',
  closed: 'مقفولة دلوقتي',
  impact: (n: number, skip: number) =>
    `هيتعمل ${n === 1 ? 'نسخة واحدة' : `نسخ: ${n}`}.${skip ? ` عندهم نسخة ومش هتتغير: ${skip}.` : ''}`,
  pick: 'اختار مساحات العمل',
  go: (n: number) => (n === 1 ? 'ابعت نسخة واحدة' : `ابعت النسخ: ${n}`),
  going: 'بتتبعت…',
  sent: (n: number) =>
    n === 0
      ? 'ماتبعتش حاجة'
      : n === 1
        ? 'اتبعتت نسخة واحدة'
        : `النسخ اتبعتت: ${n}`,
  left: (n: number) =>
    n === 1
      ? 'فيه مساحة خدت نسخة أو اتقفلت في الوقت ده، فماتبعتلهاش حاجة.'
      : `فيه مساحات خدت نسخة أو اتقفلت في الوقت ده (${n})، فماتبعتلهاش حاجة.`,
  nobody: 'كل مساحات العمل عندها نسخة خلاص.',
  alone: 'لسه مفيش مساحة عمل تانية.',
  done: 'تمام',
  everything: 'كل اللي بعتّه',
  retry: 'جرّب تاني',
  loading: 'بنجيب مساحات العمل',
  lost: 'مساحات العمل ماظهرتش. مفيش حاجة اتغيّرت.',
  goneAway: 'القالب ده مابقاش موجود هنا.',
  why: {
    stale: 'حد حفظ نسخة أحدث في الوقت ده. راجعها وابعت تاني.',
    places: 'مساحات العمل اتغيّرت في الوقت ده. دي القايمة دلوقتي: راجعها.',
    denied: 'صاحب المنصة بس اللي يقدر يبعت قوالب.',
    archived: 'القالب ده اتمسح.',
    failed: 'السيرفر ماردّش. ابعت تاني: محدش هياخده مرتين.',
  },
  // the page
  page: 'قوالب التمارين المشتركة',
  shared: 'اللي اتبعت لمساحات',
  intro:
    'القوالب اللي بعتّها لمساحات عمل تانية. الأصل بيتعدّل مكان ما اتكتب، وكل نسخة بتاعة المساحة اللي عندها.',
  from: (w: string) => `من ${w}`,
  called: (s: string) => `اسمه هناك: ${s}`,
  days: (n: number) => (n === 1 ? 'يوم تمرين واحد' : `أيام التمرين: ${n}`),
  copies: (n: number) =>
    n === 1 ? 'مساحة عمل واحدة عندها نسخة' : `مساحات عمل عندها نسخة: ${n}`,
  sends: 'اتبعت إمتى',
  sendLine: (n: number, by: string | null, first: boolean) =>
    `${n === 1 ? 'نسخة واحدة' : `نسخ: ${n}`}${first ? '، أول توزيع' : ''}${by ? `، بعتها \u2068${by}\u2069` : ''}`,
  newer: 'اتعدّل بعد آخر مرة اتبعت. التعديل بيوصل للنسخ الجديدة بس.',
  inArchive: 'الأصل اتمسح، والنسخ لسه عند أصحابها.',
  open: 'افتح الأصل',
  more: 'ابعته لمساحات تانية',
  empty: 'لسه مابعتّش حاجة',
  emptyHow: 'اختار «ابعته لمساحات عمل» من قايمة أي قالب.',
  back: 'ارجع للقوالب',
  failed: 'القايمة ماظهرتش',
  changed: 'اتعدّلت',
  archived: 'في الأرشيف',
};
const en: typeof ar = {
  send: 'Send to workspaces',
  what: 'Each one gets a copy of its own. What they change stays with them, and changing this template later doesn’t touch copies you already sent.',
  title: 'The name they will see',
  titleWhy:
    'Its own name has a word in it that could be a person’s or this workspace’s, so it isn’t sent. Write one that fits everybody.',
  titleBad:
    'This is empty, or has a person of this workspace, its name, a number or an email in it. Write another one.',
  stays: (n) => (n === 1 ? '1 thing stays here' : `${n} things stay here`),
  staysNone: 'Nothing in it was written for this workspace only.',
  staysWhy:
    'The exercises, sets, reps, loads and rests go along exactly as they are.',
  staysMore: (n) => `And ${n} more.`,
  kinds: {
    plan: 'Note of the template',
    title: 'Name of the day',
    day: 'Note of the day',
    note: 'Note of the exercise',
    about: 'Description of the exercise',
    name: 'Your name for it. It goes under the library’s',
    version: 'Your version of it. It goes as the library has it',
  },
  day: (n) => `Day ${n}`,
  cant: 'It can’t be sent like this',
  own: (s) =>
    `Only this workspace has these exercises: ${s}. Put ones from the library in their place, then send it.`,
  gone: (s) =>
    `These exercises left the library: ${s}. Replace them, then send it.`,
  stop: {
    no_days: 'It has no training days yet.',
    empty_day:
      'A training day has no exercises. Finish it, or make it a rest day.',
  },
  edit: 'Open the template',
  who: 'Who gets it?',
  some: 'I choose them',
  someWhy: 'Any that can get it, also if they got templates before',
  first: 'First distribution only',
  firstWhy: (n) =>
    n === 1
      ? '1 workspace that was never sent a workout template'
      : n
        ? `${n} workspaces that were never sent a workout template`
        : 'Every workspace was sent a workout template before',
  firstOnce:
    'These ones only, and once. A workspace made later gets nothing by itself.',
  list: 'Workspaces',
  all: (n) =>
    n === 1 ? 'The one that can get it' : `All ${n} that can get it`,
  source: 'Written here',
  has: 'Has a copy, which stays as it is',
  hasChanged: 'Has a copy and changed it, which stays as it is',
  hasArchived: 'Has a copy, in its archive',
  closed: 'Closed for now',
  impact: (n, skip) =>
    `${n === 1 ? '1 new copy' : `${n} new copies`}.${skip ? ` ${skip === 1 ? '1 workspace has one already and keeps it' : `${skip} workspaces have one already and keep it`}.` : ''}`,
  pick: 'Choose workspaces',
  go: (n) => (n === 1 ? 'Send 1 copy' : `Send ${n} copies`),
  going: 'Sending…',
  sent: (n) =>
    n === 0 ? 'Nothing was sent' : n === 1 ? '1 copy sent' : `${n} copies sent`,
  left: (n) =>
    n === 1
      ? 'One workspace got a copy or closed meanwhile, so nothing was sent there.'
      : `${n} workspaces got a copy or closed meanwhile, so nothing was sent there.`,
  nobody: 'Every workspace has a copy already.',
  alone: 'There is no other workspace yet.',
  done: 'Done',
  everything: 'Everything you sent',
  retry: 'Try again',
  loading: 'Loading workspaces',
  lost: 'The workspaces didn’t load. Nothing changed.',
  goneAway: 'This template isn’t here any more.',
  why: {
    stale:
      'Somebody saved a newer version meanwhile. Check it, then send again.',
    places: 'The workspaces changed meanwhile. This is the list now: check it.',
    denied: 'Only the platform owner can send templates.',
    archived: 'This template was deleted.',
    failed: 'The server didn’t answer. Send again: nobody gets it twice.',
  },
  page: 'Shared workout templates',
  shared: 'Sent to workspaces',
  intro:
    'Templates you sent to other workspaces. The original is changed where it was written, and every copy belongs to its workspace.',
  from: (w) => `From ${w}`,
  called: (s) => `Called ${s} there`,
  days: (n) => (n === 1 ? '1 training day' : `${n} training days`),
  copies: (n) =>
    n === 1 ? '1 workspace has a copy' : `${n} workspaces have a copy`,
  sends: 'When it was sent',
  sendLine: (n, by, first) =>
    `${n === 1 ? '1 copy' : `${n} copies`}${first ? ', first distribution' : ''}${by ? `, by \u2068${by}\u2069` : ''}`,
  newer: 'Changed since it was last sent. Only new copies get the change.',
  inArchive: 'The original was deleted. The copies stay with their workspaces.',
  open: 'Open the original',
  more: 'Send to more',
  empty: 'Nothing was sent yet',
  emptyHow: 'Choose “Send to workspaces” in the menu of a template.',
  back: 'Back to the templates',
  failed: 'The list didn’t load',
  changed: 'changed',
  archived: 'archived',
};
export type ShareWords = typeof ar;
export const shareWords = (l: Locale): ShareWords => (l === 'ar' ? ar : en);
