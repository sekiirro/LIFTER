/* Words of the windows and of the week. Egyptian Arabic was written first. */
import { count, days as daysText } from '../../workout-lab/words';
import type { Delta, Locale } from './program';

const ar = {
  day: (n: number) => `يوم ${n}`,
  noDays: 'لسه من غير أيام',
  remove: 'امسح القالب',
  delta: (d: Delta) =>
    d.kind === 'same'
      ? 'نفسه'
      : d.kind === 'sets'
        ? `${count(Math.abs(d.by), 'ar', ['مجموعة', 'مجموعتين', 'مجموعات', 'مجموعة'], ['', ''])} ${d.by > 0 ? 'زيادة' : 'أقل'}`
        : d.kind === 'exercises'
          ? count(
              d.n,
              'ar',
              [
                'تمرين واحد مختلف',
                'تمرينين مختلفين',
                'تمارين مختلفة',
                'تمرين مختلف',
              ],
              ['', ''],
            )
          : d.kind === 'numbers'
            ? 'تفاصيل مختلفة'
            : d.kind === 'moved'
              ? `منقول من يوم ${d.from + 1}${d.n > 0 ? `، ${count(d.n, 'ar', ['تمرين واحد مختلف', 'تمرينين مختلفين', 'تمارين مختلفة', 'تمرين مختلف'], ['', ''])}` : d.n ? '، بتفاصيل مختلفة' : ''}`
              : d.kind === 'rest'
                ? 'راحة بدل تمرين'
                : 'تمرين بدل راحة',
  isNew: 'هنا بس',
  was: 'بدل',
  out: 'مش هنا:',
  goneSay: (s: string) => `${s} خرج من المكتبة. بدّله في القالب قبل ما تبعته.`,
  cue: 'الملاحظة أو البديل مختلف',
  name: 'اسم القالب',
  nameSay: 'بيتحفظ كنسخة جديدة من نفس القالب.',
  nameNeeded: 'اكتب اسم للقالب.',
  save: 'احفظ',
  saving: 'بيتحفظ…',
  cancel: 'إلغاء',
  close: 'اقفل',
  copyOf: (s: string) => `${s} (نسخة)`,
  copied: 'النسخة اتعملت، والقالب الأصلي زي ما هو',
  renamed: 'الاسم اتحفظ',
  removed: 'القالب اتمسح',
  failedCopy: 'النسخة ما اتعملتش. القالب زي ما هو.',
  failedName: 'الاسم ما اتحفظش. اللي كتبته لسه هنا.',
  failedRemove: 'القالب ما اتمسحش. جرّب تاني.',
  again: 'جرّب تاني',
  removeTitle: (s: string) => `تمسح “${s}”؟`,
  removeSay: 'مش هينفع يرجع. الخطط اللي اتعملت منه هتفضل عند العملاء زي ما هي.',
  keep: 'سيبه',
  firstTitle: 'اكتب أسبوع التمرين مرة واحدة',
  firstSay:
    'احفظه كقالب، وابعت منه نسخة لأي عميل. تقدر تبدأ من خطة عميل، أو تلزق برنامج من واتساب.',
  failTitle: 'القوالب ما اتحملتش',
  failSay: 'مفيش حاجة ضاعت. جرّب تاني.',
  who: 'لمين؟',
  whoFind: 'دوّر بالاسم أو كود العميل',
  whoFail: 'العملاء ما اتحملوش.',
  morePeople: 'عملاء أكتر',
  unnamed: 'خطة من غير اسم',
  stale: 'حد حفظ نسخة أحدث، وهي قدامك دلوقتي. جرّب تاني.',
  unread: (n: number) =>
    n === 1 ? 'قالب واحد مقدرناش نفتحه' : `${n} قوالب مقدرناش نفتحهم`,
  whoNone: 'مفيش عميل بالاسم أو الكود ده.',
  theTemplate: 'القالب',
  stays: (v: number) => `النسخة ${v}. هيفضل زي ما هو.`,
  theDraft: 'مسودة جديدة',
  draftName: 'اسم الخطة',
  private: 'المدربين بس اللي شايفينها، لحد ما تنشرها.',
  later: 'لو عدّلت القالب بعد كده، المسودة دي مش هتتغير.',
  nowOn: (s: string) => `الخطة الشغالة: ${s}. هتفضل شغالة.`,
  nowNone: 'مفيش خطة تمرين شغالة دلوقتي.',
  others: (s: string) => `مسودات تانية: ${s}`,
  coach: (s: string | null) => (s ? `المدرب: ${s}` : 'لسه من غير مدرب'),
  same: 'فيه خطة بنفس الاسم عند العميل. غيّر الاسم عشان متتلخبطش بينهم.',
  willBlock: (s: string) =>
    `لسه من غير تمارين: ${s}. مش هتقدر تنشر الخطة قبل ما تكتبهم.`,
  create: 'اعمل المسودة',
  creating: 'بتتعمل…',
  createFail: 'المسودة ما اتعملتش، ومفيش حاجة اتغيرت عند العميل.',
  doneTitle: 'المسودة جاهزة',
  doneSay: (n: string, p: string) => `“${p}” بقت عند ${n}. القالب زي ما هو.`,
  openDraft: 'افتح المسودة',
  another: 'عميل تاني',
  change: 'غيّر العميل',
  days: (n: number) => daysText(n, 'ar'),
};
type Words = typeof ar;
const en: Words = {
  day: (n) => `Day ${n}`,
  noDays: 'No days yet',
  remove: 'Delete template',
  delta: (d) =>
    d.kind === 'same'
      ? 'Same'
      : d.kind === 'sets'
        ? `${d.by > 0 ? '+' : '−'}${Math.abs(d.by)} ${Math.abs(d.by) === 1 ? 'set' : 'sets'}`
        : d.kind === 'exercises'
          ? `${d.n} ${d.n === 1 ? 'exercise differs' : 'exercises differ'}`
          : d.kind === 'numbers'
            ? 'Details differ'
            : d.kind === 'moved'
              ? `Moved from day ${d.from + 1}${d.n > 0 ? `, ${d.n} ${d.n === 1 ? 'exercise differs' : 'exercises differ'}` : d.n ? ', details differ' : ''}`
              : d.kind === 'rest'
                ? 'Rest instead'
                : 'Training instead',
  isNew: 'Only here',
  was: 'Instead of',
  out: 'Left out:',
  goneSay: (s) =>
    `${s} left the library. Replace it in the template before assigning.`,
  cue: 'Cue or substitute differs',
  name: 'Template name',
  nameSay: 'Saved as a new version of this template.',
  nameNeeded: 'Give the template a name.',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  close: 'Close',
  copyOf: (s) => `${s} (copy)`,
  copied: 'Copy created. The original did not change',
  renamed: 'Name saved',
  removed: 'Template deleted',
  failedCopy: 'The copy was not created. The template is unchanged.',
  failedName: 'The name was not saved. What you typed is still here.',
  failedRemove: 'The template was not deleted. Try again.',
  again: 'Try again',
  removeTitle: (s) => `Delete “${s}”?`,
  removeSay:
    'It cannot be restored. Plans already made from it stay with their clients.',
  keep: 'Keep it',
  firstTitle: 'Write the training week once',
  firstSay:
    'Save it as a template and give any client a copy. You can start from a client’s plan, or paste a program from WhatsApp.',
  failTitle: 'The templates did not load',
  failSay: 'Nothing is lost. Try again.',
  who: 'Who is it for?',
  whoFind: 'Name or client code',
  whoFail: 'The clients did not load.',
  morePeople: 'More clients',
  unnamed: 'Unnamed plan',
  stale: 'Someone saved a newer version. It is here now, try again.',
  unread: (n) =>
    n === 1
      ? '1 template could not be opened'
      : `${n} templates could not be opened`,
  whoNone: 'No client has this name or code.',
  theTemplate: 'Template',
  stays: (v) => `Version ${v}. Stays as it is.`,
  theDraft: 'New draft',
  draftName: 'Plan name',
  private: 'Only coaches see it until you publish.',
  later: 'Later changes to the template never reach this draft.',
  nowOn: (s) => `Training on ${s} now. That plan keeps running.`,
  nowNone: 'No workout plan is running now.',
  others: (s) => `Other drafts: ${s}`,
  coach: (s) => (s ? `Coach: ${s}` : 'No coach yet'),
  same: 'This client already has a plan with this name. Change it so they are easy to tell apart.',
  willBlock: (s) =>
    `No exercises yet: ${s}. Write them before you publish the plan.`,
  create: 'Create draft',
  creating: 'Creating…',
  createFail: 'The draft was not created. Nothing changed for the client.',
  doneTitle: 'The draft is ready',
  doneSay: (n, p) => `${n} now has “${p}”. The template did not change.`,
  openDraft: 'Open the draft',
  another: 'Another client',
  change: 'Change client',
  days: (n) => daysText(n, 'en'),
};
export const wordsOf = (l: Locale): Words => (l === 'ar' ? ar : en);
export type { Words };

export function whenText(iso: string, now: number, l: Locale): string {
  const n = Math.floor((now - Date.parse(iso)) / 864e5);
  if (!Number.isFinite(n)) return '';
  const locale = l === 'ar' ? 'ar-EG-u-nu-latn' : 'en';
  if (n < 14)
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
      -Math.max(0, n),
      'day',
    );
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Cairo',
    ...(d.getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: 'numeric' }),
  }).format(d);
}
