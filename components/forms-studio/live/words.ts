/** What the page says when the server answers. */
import {
  clientsCount,
  count,
  type Lang,
} from '../../../lib/forms-studio/dates';

const two = (ar: string, en: string) => ({ ar, en });
export const SAY = {
  noPublish: two(
    'ما اتنشرتش. جرّب تاني',
    'It was not published. Please try again',
  ),
  noSave: two(
    'آخر تعديل لسه ما اتحفظش، فالنشر مستني',
    'Your last change is not saved yet, so publishing is waiting',
  ),
  noSending: two(
    'الإرسال ما اتغيرش. جرّب تاني',
    'Sending was not changed. Please try again',
  ),
  noArchive: two(
    'ما اتأرشفتش. جرّب تاني',
    'It was not archived. Please try again',
  ),
  noRestore: two(
    'ما رجعتش. جرّب تاني',
    'It was not brought back. Please try again',
  ),
  noSend: two('ما اتبعتتش. جرّب تاني', 'It was not sent. Please try again'),
  others: two(
    'حد من الفريق عدّل الاستمارة دي دلوقتي، ودي نسخته',
    'Someone on your team just changed this form. This is their version',
  ),
  gone: two(
    'حد شال الاستمارة دي من مكان تاني. شغلك محفوظ هنا في نسخة جديدة',
    'Someone removed this form from another place. Your work is kept here in a new copy',
  ),
  ownersOnly: two(
    'صاحب الورك سبيس بس اللي يختار أول استمارة',
    'Only the workspace owner chooses the first form',
  ),
  publishFirst: two('انشرها الأول', 'Publish it first'),
  needsRatings: two(
    'محتاجة سؤالين الالتزام: التمرين والأكل، من 0 لـ 10',
    'It needs both commitment questions, training and food, 0 to 10',
  ),
  noDelete: two(
    'ما اتمسحتش. جرّب تاني',
    'It was not deleted. Please try again',
  ),
  inUse: two(
    'الاستمارة دي بقت مستخدمة، فمش هتتمسح',
    'This form is in use now, so it stays',
  ),
  wasWeekly: two(
    'كانت المتابعة الأسبوعية وردودها محفوظة. اعمل نسخة لأي ميعاد تاني',
    'It was the weekly check-in and its replies are kept. Make a copy for other timing',
  ),
  usedOtherwise: two(
    'بتتبعت بطريقة تانية. اعمل نسخة منها واستخدمها',
    'It already goes out another way. Make a copy and use that',
  ),
};
export function sentTo(n: number, open: number, lang: Lang): string {
  const ar = lang === 'ar';
  const still = open
    ? ar
      ? `${n ? '. ' : ''}${count(open, lang, ['', ''], ['واحد لسه', 'اتنين لسه', 'لسه', 'لسه'])} قدامهم نسخة ما جاوبوهاش`
      : `${n ? '. ' : ''}${open} still ${open === 1 ? 'has' : 'have'} one to answer`
    : '';
  if (!n && !open)
    return ar
      ? 'مفيش عميل نشط يستلمها دلوقتي'
      : 'No active client to send it to';
  return `${n ? (ar ? `اتبعتت لـ ${clientsCount(n, lang)}` : `Sent to ${clientsCount(n, lang)}`) : ''}${still}`;
}
