/* What is said about sending a template to other workspaces. */
import { num, type Locale } from './copy';

const en = {
  send: 'Send to workspaces',
  title: 'Send to workspaces',
  what: 'Each one gets a copy of its own. What they change stays with them, and changing this template later doesn’t touch copies you already sent.',
  all: (n: number) =>
    n === 1 ? 'The one that can get it' : `All ${num(n)} that can get it`,
  list: 'Workspaces',
  source: 'Written here',
  has: 'Has a copy',
  hasChanged: 'Has a copy, and changed it',
  hasArchived: 'Has a copy, in its archive',
  closed: 'Closed for now',
  foods: (n: number) =>
    n === 1 ? 'Can’t use one of its foods' : `Can’t use ${num(n)} of its foods`,
  pick: 'Choose workspaces',
  go: (n: number) => (n === 1 ? 'Send 1 copy' : `Send ${num(n)} copies`),
  going: 'Sending…',
  sent: (n: number) => (n === 1 ? '1 copy sent' : `${num(n)} copies sent`),
  left: (n: number) =>
    n === 1
      ? 'One workspace got a copy or closed meanwhile, so nothing was sent there.'
      : `${num(n)} workspaces got a copy or closed meanwhile, so nothing was sent there.`,
  nobody: 'Every workspace has a copy already.',
  alone: 'There is no other workspace yet.',
  done: 'Done',
  everything: 'Everything you sent',
  retry: 'Try again',
  loading: 'Loading workspaces',
  lost: 'The workspaces didn’t load. Nothing changed.',
  gone: 'This template isn’t here any more.',
  why: {
    stale:
      'Somebody saved a newer version meanwhile. This is it now: check, then send again.',
    denied: 'Only the platform owner can send templates.',
    private:
      'It names this workspace, or has a phone number or an email in it. Take that out, then send it.',
    archived: 'This template is in the archive. Restore it first.',
    failed: 'The server didn’t answer. Send again: nobody gets it twice.',
  },
  // the page
  page: 'Shared nutrition templates',
  shared: 'Sent to workspaces',
  intro:
    'Templates you sent to other workspaces. The original is changed where it was written, and every copy belongs to its workspace.',
  from: (w: string) => `From ${w}`,
  copies: (n: number) =>
    n === 1 ? '1 workspace has a copy' : `${num(n)} workspaces have a copy`,
  newer: 'Changed since it was last sent. Only new copies get the change.',
  inArchive: 'The original is in the archive.',
  open: 'Open the original',
  more: 'Send to more',
  empty: 'Nothing was sent yet',
  emptyHow: 'Choose “Send to workspaces” in the menu of a template.',
  back: 'Back to the templates',
  failed: 'The list didn’t load',
  changed: 'changed',
  archived: 'archived',
  days: (n: number) => (n === 1 ? '1 day' : `${num(n)} days`),
  kcal: 'kcal',
};
const ar: typeof en = {
  send: 'ابعته لمساحات عمل',
  title: 'ابعته لمساحات عمل',
  what: 'كل مساحة هتاخد نسخة بتاعتها. اللي يغيّروه يفضل عندهم، ولو غيّرت القالب ده بعدين النسخ اللي اتبعتت مش هتتغيّر.',
  all: (n) =>
    n === 1 ? 'الوحيدة اللي ينفع تاخده' : `كل اللي ينفع ياخدوه: ${num(n)}`,
  list: 'مساحات العمل',
  source: 'اتكتب هنا',
  has: 'عندها نسخة',
  hasChanged: 'عندها نسخة وعدّلت فيها',
  hasArchived: 'عندها نسخة في الأرشيف',
  closed: 'مقفولة دلوقتي',
  foods: (n) =>
    n === 1 ? 'فيه أكلة مش متاحة عندها' : `فيه أكلات مش متاحة عندها: ${num(n)}`,
  pick: 'اختار مساحات العمل',
  go: (n) => (n === 1 ? 'ابعت نسخة واحدة' : `ابعت النسخ: ${num(n)}`),
  going: 'بتتبعت…',
  sent: (n) => (n === 1 ? 'اتبعتت نسخة واحدة' : `النسخ اتبعتت: ${num(n)}`),
  left: (n) =>
    n === 1
      ? 'فيه مساحة خدت نسخة أو اتقفلت في الوقت ده، فماتبعتلهاش حاجة.'
      : `فيه مساحات خدت نسخة أو اتقفلت في الوقت ده (${num(n)})، فماتبعتلهاش حاجة.`,
  nobody: 'كل مساحات العمل عندها نسخة خلاص.',
  alone: 'لسه مفيش مساحة عمل تانية.',
  done: 'تمام',
  everything: 'كل اللي بعتّه',
  retry: 'جرّب تاني',
  loading: 'بنجيب مساحات العمل',
  lost: 'مساحات العمل ماظهرتش. مفيش حاجة اتغيّرت.',
  gone: 'القالب ده مابقاش موجود هنا.',
  why: {
    stale: 'حد حفظ نسخة أحدث في الوقت ده. هي دي دلوقتي: راجعها وابعت تاني.',
    denied: 'صاحب المنصة بس اللي يقدر يبعت قوالب.',
    private:
      'فيه اسم مساحة العمل دي أو رقم تليفون أو إيميل. شيله الأول وبعدين ابعته.',
    archived: 'القالب ده في الأرشيف. رجّعه الأول.',
    failed: 'السيرفر ماردّش. ابعت تاني: محدش هياخده مرتين.',
  },
  page: 'قوالب التغذية المشتركة',
  shared: 'اللي اتبعت لمساحات',
  intro:
    'القوالب اللي بعتّها لمساحات عمل تانية. الأصل بيتعدّل مكان ما اتكتب، وكل نسخة بتاعة المساحة اللي عندها.',
  from: (w) => `من ${w}`,
  copies: (n) =>
    n === 1 ? 'مساحة عمل واحدة عندها نسخة' : `مساحات عمل عندها نسخة: ${num(n)}`,
  newer: 'اتعدّل بعد آخر مرة اتبعت. التعديل بيوصل للنسخ الجديدة بس.',
  inArchive: 'الأصل في الأرشيف.',
  open: 'افتح الأصل',
  more: 'ابعته لمساحات تانية',
  empty: 'لسه مابعتّش حاجة',
  emptyHow: 'اختار «ابعته لمساحات عمل» من قايمة أي قالب.',
  back: 'ارجع للقوالب',
  failed: 'القايمة ماظهرتش',
  changed: 'اتعدّلت',
  archived: 'في الأرشيف',
  days: (n) => (n === 1 ? 'يوم واحد' : `${num(n)} أيام`),
  kcal: 'سعرة',
};
export const shareWords = (locale: Locale) => (locale === 'ar' ? ar : en);
