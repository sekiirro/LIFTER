import { parsePrice } from './validation';
import { formatNumber, numberingLocale } from '../i18n/format';
type Locale = 'ar' | 'en';
// Runtime metadata is descriptive formatting, never an allowed-currency policy.
export function currencyExponent(currency: string): number | null {
  if (!Intl.supportedValuesOf('currency').includes(currency)) return null;
  return (
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? null
  );
}
function localDigits(value: string, locale: Locale): string {
  const digits = Array.from({ length: 10 }, (_, n) => formatNumber(n, locale));
  return value.replace(/[0-9]/g, (n) => digits[Number(n)]!);
}
export function formatMinorUnits(
  priceMinor: string | bigint,
  currency: string,
  locale: Locale,
  westernDigits = false,
): string {
  const exact = parsePrice(priceMinor);
  if (exact === null || !/^[A-Z]{3}$/.test(currency))
    throw new RangeError('invalid_input');
  const amount = BigInt(exact);
  const places = currencyExponent(currency);
  const decimalLocale =
    westernDigits && locale === 'ar' ? 'ar-u-nu-latn' : locale;
  if (places === null) {
    const text = `${new Intl.NumberFormat(decimalLocale).format(amount)} ${locale === 'ar' ? 'وحدات صغرى' : 'minor units'} ${currency}`;
    return locale === 'ar' ? `\u2068${text}\u2069` : text;
  }
  const scale = 10n ** BigInt(places);
  const integer = new Intl.NumberFormat(
    westernDigits ? decimalLocale : numberingLocale(locale),
    {
      maximumFractionDigits: 0,
    },
  ).format(amount / scale);
  const separator =
    new Intl.NumberFormat(decimalLocale)
      .formatToParts(1.1)
      .find((p) => p.type === 'decimal')?.value ?? '.';
  const digits = String(amount % scale).padStart(places, '0');
  const fraction = places
    ? separator + (westernDigits ? digits : localDigits(digits, locale))
    : '';
  const text = `${integer}${fraction} ${currency}`;
  return locale === 'ar' ? `\u2068${text}\u2069` : text;
}
export function formatSignedMinorUnits(
  amountMinor: string | bigint,
  currency: string,
  locale: Locale,
  westernDigits = false,
): string {
  const raw =
    typeof amountMinor === 'bigint'
      ? amountMinor.toString()
      : amountMinor.trim();
  if (!/^-?[0-9]+$/.test(raw) || !/^[A-Z]{3}$/.test(currency))
    throw new RangeError('invalid_input');
  const signed = BigInt(raw);
  const negative = signed < 0n;
  const amount = negative ? -signed : signed;
  const sign = negative ? '-' : '';
  const places = currencyExponent(currency);
  const decimalLocale =
    westernDigits && locale === 'ar' ? 'ar-u-nu-latn' : locale;
  if (places === null) {
    const text = `${sign}${new Intl.NumberFormat(decimalLocale).format(amount)} ${locale === 'ar' ? 'وحدات صغرى' : 'minor units'} ${currency}`;
    return locale === 'ar' ? `\u2068${text}\u2069` : text;
  }
  const scale = 10n ** BigInt(places);
  const integer = new Intl.NumberFormat(
    westernDigits ? decimalLocale : numberingLocale(locale),
    {
      maximumFractionDigits: 0,
    },
  ).format(amount / scale);
  const separator =
    new Intl.NumberFormat(decimalLocale)
      .formatToParts(1.1)
      .find((p) => p.type === 'decimal')?.value ?? '.';
  const digits = String(amount % scale).padStart(places, '0');
  const fraction = places
    ? separator + (westernDigits ? digits : localDigits(digits, locale))
    : '';
  const text = `${sign}${integer}${fraction} ${currency}`;
  return locale === 'ar' ? `\u2068${text}\u2069` : text;
}

export function formatCommission(rate: number, locale: Locale): string {
  if (!Number.isInteger(rate) || rate < 0 || rate > 10000)
    throw new RangeError('invalid_input');
  const text = `${Math.floor(rate / 100)}.${String(rate % 100).padStart(2, '0')}%`;
  return locale === 'ar' ? `\u2068${localDigits(text, locale)}\u2069` : text;
}
