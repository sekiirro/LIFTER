import type { Locale } from '../../lib/design/preferences';

export const numberTag = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

export const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, value),
    template,
  );

export const formatCount = (value: number | null, locale: Locale) =>
  value === null ? '—' : value.toLocaleString(numberTag(locale));
