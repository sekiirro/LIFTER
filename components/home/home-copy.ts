import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import { s91HomeAr } from '../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../lib/i18n/messages/s91-home.en';

export type HomeCopy = {
  /** Existing approved catalogue (wo.*, s89.kpi.*, s90.dash.*). */
  t: Messages;
  /** P03 strings. */
  s: Record<keyof typeof s91HomeEn, string>;
};

export function homeCopy(locale: Locale, t: Messages): HomeCopy {
  return { t, s: locale === 'ar' ? s91HomeAr : s91HomeEn };
}
