import type { Locale } from '../design/preferences';
import { formatMinorUnits } from '../packages/money';

/** Exact minor-unit money text; Western digits always (BIZ-02). Falls back to the raw integer for unknown currencies. */
export function moneyText(
  amountMinor: string,
  currency: string,
  locale: Locale,
): string {
  try {
    // formatMinorUnits only accepts positive prices; zero is rendered from one major unit (1.00 -> 0.00).
    if (amountMinor === '0') {
      const one = formatMinorUnits('100', currency, locale, true);
      const zero = one.replace(/1([.,]00)/, '0$1');
      if (zero !== one) return zero;
    }
    return formatMinorUnits(amountMinor, currency, locale, true);
  } catch {
    return `${amountMinor} ${currency}`;
  }
}

export function fillText(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values[key] ?? ''),
  );
}

/** Short day label (day + month) for chart axes; the input is an ISO calendar date. */
export function dayShort(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${iso}T12:00:00.000Z`));
}
