/** What a coach's and Sales' first page says while it loads. */
import type { s91HomeEn } from './s91-home.en';

export const s91HomeAr = {
  loadingHome: 'بنحمّل الرئيسية',
} as const satisfies Record<keyof typeof s91HomeEn, string>;
