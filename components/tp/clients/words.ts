/** What a coach's Clients list says about whose client somebody is. No colleague is ever named. */
import { clientsTrainerViewCopy } from '../../../lib/client-directory/table-trainer-copy';
import type { OwnWords } from '../../clients-table/port';

export function ownWords(locale: 'ar' | 'en'): OwnWords {
  const ar = locale === 'ar';
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  return {
    ...clientsTrainerViewCopy(locale),
    sign: t('Your client', 'عميلك'),
    another: t('Another coach', 'مدرب تاني'),
    nobody: t('No coach', 'من غير مدرب'),
    count: (many) => t(`You coach ${many}`, `معاك ${many}`),
    hint: t('Name, phone or Telegram', 'اسم أو موبايل أو تيليجرام'),
    none: {
      title: t(
        'You have no clients in this gym yet',
        'لسه مفيش عملاء معاك في الجيم ده',
      ),
      body: t(
        'You can still open anyone in the gym.',
        'تقدر تفتح ملف أي عميل في الجيم.',
      ),
      all: t('Show all clients', 'اعرض كل العملاء'),
    },
  };
}
export const emptyGym = (locale: 'ar' | 'en') =>
  locale === 'ar'
    ? 'أول ما الجيم يضيف عملاء هتلاقيهم هنا.'
    : 'They appear here once the gym adds them.';
